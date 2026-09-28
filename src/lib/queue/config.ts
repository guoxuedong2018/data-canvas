/**
 * 工作流队列配置（环境变量驱动）。
 */

/** Redis 连接串；设置则启用 BullMQ，否则回退内存队列。 */
export const REDIS_URL = process.env.REDIS_URL || '';

/** 是否启用 Redis（BullMQ）后端。 */
export const USE_REDIS = REDIS_URL.length > 0;

/** Worker 并发上限（同时执行的 job 数）。默认 5。 */
export const WORKER_CONCURRENCY = Math.max(1, Number.parseInt(process.env.WORKER_CONCURRENCY ?? '5', 10) || 5);

/** 单个 job 最大尝试次数（1 次执行 + N-1 次重试）。默认 2。 */
export const JOB_ATTEMPTS = Math.max(1, Number.parseInt(process.env.WORKFLOW_JOB_ATTEMPTS ?? '2', 10) || 2);

/** 重试基础退避毫秒数（指数退避 base × 2^(attempt-1)）。默认 30s。 */
export const JOB_BACKOFF_MS = Math.max(0, Number.parseInt(process.env.WORKFLOW_JOB_BACKOFF_MS ?? '30000', 10) || 30000);

/**
 * 限流（仅 BullMQ 后端）：duration 毫秒内最多处理 max 个 job。
 * 用于约束对外部 AI/HTTP 接口的调用速率，避免触发上游限流。
 * WORKFLOW_RATE_MAX 未设或 <=0 时不限流。
 */
export const RATE_LIMIT_MAX = Math.max(0, Number.parseInt(process.env.WORKFLOW_RATE_MAX ?? '0', 10) || 0);
export const RATE_LIMIT_DURATION_MS = Math.max(
  1,
  Number.parseInt(process.env.WORKFLOW_RATE_DURATION_MS ?? '1000', 10) || 1000,
);

/** Job 完成/失败后在 Redis 的保留策略（避免无限堆积）。 */
export const REMOVE_ON_COMPLETE_AGE = Math.max(
  0,
  Number.parseInt(process.env.WORKFLOW_REMOVE_COMPLETE_AGE_S ?? '86400', 10) || 86400,
);
export const REMOVE_ON_FAIL_AGE = Math.max(
  0,
  Number.parseInt(process.env.WORKFLOW_REMOVE_FAIL_AGE_S ?? '604800', 10) || 604800,
);

/** BullMQ 队列名。 */
export const QUEUE_NAME = 'workflow-jobs';
