/**
 * 工作流异步队列 — 后端无关的统一接口。
 *
 * 两种实现：
 * - BullMQ（设置了 REDIS_URL）：生产级，跨进程/多实例，自带并发/重试/退避/延迟/stalled 恢复。
 * - 内存队列（未设置 REDIS_URL）：单进程，零外部依赖，本地开发即开即用。
 *
 * 调度（并发上限 / 重试 / 指数退避 / 延迟）由队列负责，
 * 处理器（processor）只负责"执行一次 job"，失败抛错由队列决定是否重排。
 */

/** 入队载荷 —— 只携带 WorkflowJob 主键，执行上下文从 DB 读取（DB 是事实源）。 */
export interface QueueJobData {
  workflowJobId: string;
}

/** 处理器执行时的上下文，用于处理器判断"是否最后一次尝试"。 */
export interface JobContext {
  /** 当前是第几次尝试（1 起算）。 */
  attemptsMade: number;
  /** 最大尝试次数。attemptsMade === maxAttempts 即为最后一次。 */
  maxAttempts: number;
}

/**
 * job 处理器。
 * - 成功：正常 resolve。
 * - 失败：抛错。队列据 ctx 决定是否按退避重排；
 *   处理器应仅在 ctx.attemptsMade === ctx.maxAttempts（最后一次）时落库终态。
 */
export type JobProcessor = (data: QueueJobData, ctx: JobContext) => Promise<void>;

export interface EnqueueOptions {
  /** 延迟入队毫秒数（默认 0）。 */
  delayMs?: number;
  /** 自定义 jobId，用于去重 / 幂等（BullMQ 生效；内存队列忽略）。 */
  jobId?: string;
}

export interface WorkflowQueue {
  readonly backend: 'bullmq' | 'memory';
  /** 入队一个 job。 */
  enqueue(data: QueueJobData, opts?: EnqueueOptions): Promise<void>;
  /** 注册处理器并开始消费（幂等：重复调用只生效一次）。 */
  process(handler: JobProcessor): void;
  /** 优雅停机。 */
  close(): Promise<void>;
}
