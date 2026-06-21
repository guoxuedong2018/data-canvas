/**
 * BullMQ（Redis）队列后端。
 *
 * 设置 REDIS_URL 时启用。BullMQ 原生提供并发、重试、指数退避、延迟队列、
 * stalled job 恢复与多实例水平扩展。
 *
 * bullmq / ioredis 通过动态 import 懒加载 —— 未配置 Redis 的部署无需安装也能运行。
 */
import type { ConnectionOptions } from 'bullmq';
import {
  REDIS_URL, QUEUE_NAME, WORKER_CONCURRENCY, JOB_BACKOFF_MS,
  RATE_LIMIT_MAX, RATE_LIMIT_DURATION_MS, REMOVE_ON_COMPLETE_AGE, REMOVE_ON_FAIL_AGE,
} from './config';
import type { WorkflowQueue, QueueJobData, JobProcessor, EnqueueOptions } from './types';

export async function createBullMQQueue(maxAttempts: number): Promise<WorkflowQueue> {
  const { Queue, Worker } = await import('bullmq');
  const IORedis = (await import('ioredis')).default;

  // BullMQ 要求 maxRetriesPerRequest=null（阻塞命令长轮询）
  const connection = new IORedis(REDIS_URL, { maxRetriesPerRequest: null });
  // BullMQ 自带 ioredis 类型副本，与顶层 ioredis 名义类型不一致 → 显式收敛
  const conn = connection as unknown as ConnectionOptions;

  const queue = new Queue(QUEUE_NAME, { connection: conn });
  let worker: InstanceType<typeof Worker> | null = null;

  return {
    backend: 'bullmq',
    async enqueue(data: QueueJobData, opts?: EnqueueOptions) {
      await queue.add('run', data, {
        jobId: opts?.jobId,
        delay: opts?.delayMs,
        attempts: maxAttempts,
        backoff: { type: 'exponential', delay: JOB_BACKOFF_MS || 1 },
        removeOnComplete: { age: REMOVE_ON_COMPLETE_AGE, count: 1000 },
        removeOnFail: { age: REMOVE_ON_FAIL_AGE },
      });
    },
    process(handler: JobProcessor) {
      if (worker) return;
      worker = new Worker(
        QUEUE_NAME,
        async (job) => {
          // BullMQ job.attemptsMade = 当前处理前已完成的尝试次数 → +1 转 1 起算
          await handler(job.data as QueueJobData, {
            attemptsMade: job.attemptsMade + 1,
            maxAttempts,
          });
        },
        {
          connection: conn,
          concurrency: WORKER_CONCURRENCY,
          // 限流（可选）：约束对上游 AI/HTTP 的调用速率
          ...(RATE_LIMIT_MAX > 0
            ? { limiter: { max: RATE_LIMIT_MAX, duration: RATE_LIMIT_DURATION_MS } }
            : {}),
        },
      );
      worker.on('error', (err) => {
        console.error('[workflow-queue] BullMQ worker error:', err);
      });
    },
    async close() {
      await worker?.close();
      await queue.close();
      connection.disconnect();
    },
  };
}
