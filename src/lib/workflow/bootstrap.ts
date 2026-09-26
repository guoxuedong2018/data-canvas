import prisma from '@/lib/prisma';
/**
 * 工作流 worker 启动入口（由 instrumentation.ts 在 Node.js runtime 调用）。
 *
 * - 注册队列处理器并开始消费。
 * - 启动时做 DB→队列对账：把 DB 里仍 pending 的 job 重新入队
 *   （BullMQ 用 jobId 去重，已在 Redis 的不会重复；内存后端重启会丢，必须重排）。
 *   内存后端额外把中断的 running 重置为 pending；BullMQ 的 running 交给其 stalled 机制恢复。
 * - 注册 SIGTERM/SIGINT 优雅停机：drain worker + 关闭连接。
 */
import { type WorkflowQueue, getWorkflowQueue } from '@/lib/queue';
import { processWorkflowJob } from './jobProcessor';

let started = false;

export async function startWorkflowWorker(): Promise<void> {
  if (started) return;
  started = true;

  const queue = await getWorkflowQueue();
  queue.process(processWorkflowJob);
  console.log(`[workflow-worker] 已启动，队列后端=${queue.backend}`);

  await reconcileJobs(queue);
  registerGracefulShutdown(queue);
}

/**
 * DB→队列对账，避免 job 丢失：
 * - pending：两种后端都重新入队（jobId 去重保证 BullMQ 不重复，内存后端重启需重排）。
 * - running：仅内存后端重置为 pending 重排（进程中断遗留）；
 *   BullMQ 的 running 由其 stalled-job 机制自动重新投递，不在此干预（避免多实例双跑）。
 */
async function reconcileJobs(queue: WorkflowQueue): Promise<void> {
  try {
    if (queue.backend === 'memory') {
      const interrupted = await prisma.workflowJob.findMany({
        where: { status: { in: ['pending', 'running'] } },
        select: { id: true, status: true },
      });
      if (interrupted.length === 0) return;
      const runningIds = interrupted.filter((j) => j.status === 'running').map((j) => j.id);
      if (runningIds.length > 0) {
        await prisma.workflowJob.updateMany({
          where: { id: { in: runningIds } },
          data: { status: 'pending', lockedAt: null, lockedBy: null },
        });
      }
      for (const j of interrupted) await queue.enqueue({ workflowJobId: j.id }, { jobId: j.id });
      console.log(
        `[workflow-worker] 内存后端恢复 ${interrupted.length} 个中断 job（${runningIds.length} 个 running→pending）`,
      );
      return;
    }

    // BullMQ：只补 pending（jobId 去重，已在 Redis 的会被忽略；Redis 被清空/job 早于 Redis 引入时兜底）
    const pending = await prisma.workflowJob.findMany({
      where: { status: 'pending' },
      select: { id: true },
    });
    if (pending.length === 0) return;
    for (const j of pending) await queue.enqueue({ workflowJobId: j.id }, { jobId: j.id });
    console.log(`[workflow-worker] BullMQ 后端对账 ${pending.length} 个 pending job（jobId 去重）`);
  } catch (err) {
    console.error('[workflow-worker] 启动对账失败:', err);
  }
}

let shutdownHooked = false;
function registerGracefulShutdown(queue: WorkflowQueue): void {
  if (shutdownHooked) return;
  shutdownHooked = true;
  const shutdown = (signal: string) => {
    console.log(`[workflow-worker] 收到 ${signal}，优雅停机…`);
    // drain 运行中的 job + 关闭连接（BullMQ worker.close 会等待在跑的 job 完成）
    queue.close().catch((e) => console.error('[workflow-worker] 关闭队列出错:', e));
  };
  process.once('SIGTERM', () => shutdown('SIGTERM'));
  process.once('SIGINT', () => shutdown('SIGINT'));
}
