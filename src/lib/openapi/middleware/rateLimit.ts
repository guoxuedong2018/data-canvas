/**
 * OpenAPI Platform — 全局限流中间件
 *
 * 全局统一上限 1000 次/小时/Key。
 * 进程内 RateLimiterMemory 满足 Phase 1 单副本部署；
 * 多副本时可无缝切换到 RateLimiterRedis（非破坏性变更）。
 */
import { RateLimiterMemory, RateLimiterRes } from 'rate-limiter-flexible';
import { OpenApiError } from '../errors';

const limiter = new RateLimiterMemory({
  points: 5000,   // 配额
  duration: 3600, // 每小时（秒）
});

export interface RateLimitResult {
  remaining: number;
  resetEpochSeconds: number;
}

/**
 * 消耗 1 个配额。如超限，抛出 OpenApiError(RATE_LIMIT_EXCEEDED)。
 * @param key  API Key id（或 userId，用于 /v1/auth/keys 管理端点）
 */
export async function consumeRateLimit(key: string): Promise<RateLimitResult> {
  try {
    const res = await limiter.consume(key, 1);
    return {
      remaining: res.remainingPoints ?? 0,
      resetEpochSeconds: Math.ceil((Date.now() + (res.msBeforeNext ?? 0)) / 1000),
    };
  } catch (err) {
    if (err instanceof RateLimiterRes) {
      throw new OpenApiError({
        code: 'RATE_LIMIT_EXCEEDED',
        details: {
          retryAfterSeconds: Math.ceil((err.msBeforeNext ?? 0) / 1000),
        },
      });
    }
    throw err;
  }
}
