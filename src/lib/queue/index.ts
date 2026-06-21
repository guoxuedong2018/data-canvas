/**
 * 工作流队列单例选择器。
 *
 * - 设置了 REDIS_URL → BullMQ 后端；初始化失败则回退内存队列（保证可用性）。
 * - 未设置 → 内存队列。
 *
 * 单例挂在 globalThis，保证 API 路由（入队侧）与 instrumentation（消费侧）
 * 在同一进程内拿到同一个队列实例 —— 内存后端尤其依赖此点。
 */
import { USE_REDIS, JOB_ATTEMPTS } from './config';
import { createMemoryQueue } from './memoryQueue';
import type { WorkflowQueue } from './types';

const g = globalThis as unknown as { __workflowQueue?: Promise<WorkflowQueue> };

export function getWorkflowQueue(): Promise<WorkflowQueue> {
  if (!g.__workflowQueue) {
    g.__workflowQueue = (async () => {
      if (USE_REDIS) {
        try {
          const { createBullMQQueue } = await import('./bullmqQueue');
          const q = await createBullMQQueue(JOB_ATTEMPTS);
          console.log('[workflow-queue] 使用 BullMQ 后端（已配置 REDIS_URL）');
          return q;
        } catch (err) {
          console.error(
            '[workflow-queue] BullMQ 初始化失败，回退内存队列：',
            err,
          );
        }
      }
      console.log('[workflow-queue] 使用内存队列后端（未配置 REDIS_URL）');
      return createMemoryQueue(JOB_ATTEMPTS);
    })();
  }
  return g.__workflowQueue;
}

export type {
  WorkflowQueue,
  QueueJobData,
  JobProcessor,
  JobContext,
  EnqueueOptions,
} from './types';
