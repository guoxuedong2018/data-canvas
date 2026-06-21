/**
 * 工作流 worker 启动入口（由 instrumentation.ts 在 Node.js runtime 调用）。
 *
 * 注册队列处理器并开始消费。内存后端额外做一次 DB 驱动的中断恢复
 * （重启会丢失内存队列，但 WorkflowJob 行仍在 DB）；BullMQ 后端由 Redis
 * 持久化 + stalled 恢复负责，无需 DB 驱动恢复。
 */
import { getWorkflowQueue, type WorkflowQueue } from '@/lib/queue';
import { processWorkflowJob } from './jobProcessor';
import prisma from '@/lib/prisma';

let started = false;

export async function startWorkflowWorker(): Promise<void> {
  if (started) return;
  started = true;

  const queue = await getWorkflowQueue();
  queue.process(processWorkflowJob);
  console.log(`[workflow-worker] 已启动，队列后端=${queue.backend}`);

  if (queue.backend === 'memory') {
    await recoverInterruptedJobs(queue);
  }
}

async function recoverInterruptedJobs(queue: WorkflowQueue): Promise<void> {
  try {
    const interrupted = await prisma.workflowJob.findMany({
      where: { status: { in: ['pending', 'running'] } },
      select: { id: true, status: true },
    });
    if (interrupted.length === 0) return;

    // running → 进程中断遗留，先重置为 pending 再重排
    const runningIds = interrupted.filter((j) => j.status === 'running').map((j) => j.id);
    if (runningIds.length > 0) {
      await prisma.workflowJob.updateMany({
        where: { id: { in: runningIds } },
        data: { status: 'pending', lockedAt: null, lockedBy: null },
      });
    }

    for (const j of interrupted) {
      await queue.enqueue({ workflowJobId: j.id }, { jobId: j.id });
    }
    console.log(
      `[workflow-worker] 恢复 ${interrupted.length} 个中断 job（${runningIds.length} 个 running→pending）`,
    );
  } catch (err) {
    console.error('[workflow-worker] 恢复中断 job 失败:', err);
  }
}
