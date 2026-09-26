/**
 * 内存队列后端（无 REDIS_URL 时的回退）。
 *
 * 单进程、零依赖，适合本地开发与单实例自托管。
 * 实现并发上限 + 抛错重排（指数退避）+ 延迟入队，语义与 BullMQ 后端对齐。
 *
 * 限制：进程重启会丢失未完成的内存 job —— 但 WorkflowJob 行仍在 DB（status=pending/running），
 * 由 instrumentation 启动时的 recoverInterruptedJobs 重新入队（见执行层）。
 */
import { JOB_BACKOFF_MS, WORKER_CONCURRENCY } from './config';
import type { EnqueueOptions, JobContext, JobProcessor, QueueJobData, WorkflowQueue } from './types';

interface MemJob {
  data: QueueJobData;
  attemptsMade: number; // 已完成的尝试次数（下次执行为 attemptsMade + 1）
  runAt: number; // 最早可执行时间戳（ms）
}

export function createMemoryQueue(maxAttempts: number): WorkflowQueue {
  const ready: MemJob[] = [];
  let handler: JobProcessor | null = null;
  let active = 0;
  let pumpScheduled = false;
  let wakeTimer: ReturnType<typeof setTimeout> | null = null;
  let closed = false;

  function schedulePump() {
    if (pumpScheduled || closed) return;
    pumpScheduled = true;
    setImmediate(() => {
      pumpScheduled = false;
      pump();
    });
  }

  function pump() {
    if (closed || !handler) return;
    const now = Date.now();

    while (active < WORKER_CONCURRENCY) {
      const idx = ready.findIndex((j) => j.runAt <= now);
      if (idx === -1) break;
      const job = ready.splice(idx, 1)[0];
      active++;
      void runJob(job).finally(() => {
        active--;
        schedulePump();
      });
    }

    // 还有延迟 job 未到点：安排一次唤醒
    if (active < WORKER_CONCURRENCY) {
      const next = ready.reduce((m, j) => Math.min(m, j.runAt), Number.POSITIVE_INFINITY);
      if (next !== Number.POSITIVE_INFINITY) {
        if (wakeTimer) clearTimeout(wakeTimer);
        wakeTimer = setTimeout(
          () => {
            wakeTimer = null;
            schedulePump();
          },
          Math.max(0, next - now),
        );
      }
    }
  }

  async function runJob(job: MemJob) {
    if (!handler) return;
    const attemptsMade = job.attemptsMade + 1;
    const ctx: JobContext = { attemptsMade, maxAttempts };
    try {
      await handler(job.data, ctx);
    } catch {
      // 处理器已在最后一次尝试时落库终态；这里只负责重排
      if (attemptsMade < maxAttempts) {
        const backoff = Math.min(JOB_BACKOFF_MS * Math.pow(2, attemptsMade - 1), 5 * 60_000);
        ready.push({ data: job.data, attemptsMade, runAt: Date.now() + backoff });
        schedulePump();
      }
    }
  }

  return {
    backend: 'memory',
    async enqueue(data: QueueJobData, opts?: EnqueueOptions) {
      ready.push({
        data,
        attemptsMade: 0,
        runAt: Date.now() + Math.max(0, opts?.delayMs ?? 0),
      });
      schedulePump();
    },
    process(h: JobProcessor) {
      handler = h;
      schedulePump();
    },
    async close() {
      closed = true;
      if (wakeTimer) {
        clearTimeout(wakeTimer);
        wakeTimer = null;
      }
    },
  };
}
