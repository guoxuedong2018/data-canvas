/**
 * API 速率限制中间件
 * 使用 rate-limiter-flexible 实现，防止暴力攻击和滥用。
 * 配置 REDIS_URL 时使用 RateLimiterRedis（带内存 insuranceLimiter 兜底），
 * 未配置时使用单机 RateLimiterMemory。
 */

import { NextResponse } from 'next/server';
import {
  type RateLimiterAbstract,
  RateLimiterMemory,
  RateLimiterRedis,
  type RateLimiterRes,
} from 'rate-limiter-flexible';
import { getAuthRedis, isRedisConfigured } from './redis';

// ============== 速率限制配置 ==============

export type RateLimitType = 'login' | 'api' | 'execute' | 'register';

interface BucketConfig {
  points: number;
  duration: number;
  blockDuration?: number;
}

const BUCKET_CONFIGS: Record<RateLimitType, BucketConfig> = {
  // 登录接口：每分钟 5 次（超限封禁 5 分钟）
  login: { points: 5, duration: 60, blockDuration: 300 },
  // 普通 API：每分钟 100 次
  api: { points: 100, duration: 60 },
  // Python 执行：每分钟 10 次（超限封禁 1 分钟）
  execute: { points: 10, duration: 60, blockDuration: 60 },
  // 注册/发验证码接口：每小时 10 次
  register: { points: 10, duration: 3600 },
};

const memoryLimiters: Record<RateLimitType, RateLimiterMemory> = {
  login: new RateLimiterMemory(BUCKET_CONFIGS.login),
  api: new RateLimiterMemory(BUCKET_CONFIGS.api),
  execute: new RateLimiterMemory(BUCKET_CONFIGS.execute),
  register: new RateLimiterMemory(BUCKET_CONFIGS.register),
};

const redisLimiters = new Map<RateLimitType, RateLimiterRedis>();

async function getLimiter(type: RateLimitType): Promise<RateLimiterAbstract> {
  if (!isRedisConfigured()) return memoryLimiters[type];
  const existing = redisLimiters.get(type);
  if (existing) return existing;

  const redis = await getAuthRedis();
  if (!redis) return memoryLimiters[type];

  const cfg = BUCKET_CONFIGS[type];
  const limiter = new RateLimiterRedis({
    storeClient: redis,
    keyPrefix: `dc:rl:${type}`,
    points: cfg.points,
    duration: cfg.duration,
    ...(cfg.blockDuration ? { blockDuration: cfg.blockDuration } : {}),
    insuranceLimiter: memoryLimiters[type],
    rejectIfRedisNotReady: true,
  });
  redisLimiters.set(type, limiter);
  return limiter;
}

// ============== 获取客户端标识 ==============
function getClientKey(request: Request): string {
  // 优先使用 X-Forwarded-For（代理后的真实 IP）
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) {
    return forwarded.split(',')[0].trim();
  }

  const realIp = request.headers.get('x-real-ip');
  if (realIp) {
    return realIp;
  }

  return 'unknown-client';
}

// ============== 速率限制检查 ==============
export interface RateLimitResult {
  success: boolean;
  remaining?: number;
  resetTime?: number;
  retryAfter?: number;
}

/**
 * 检查速率限制
 */
export async function checkRateLimit(request: Request, type: RateLimitType): Promise<RateLimitResult> {
  const limiter = await getLimiter(type);
  const key = getClientKey(request);

  try {
    const result: RateLimiterRes = await limiter.consume(key);
    return {
      success: true,
      remaining: result.remainingPoints,
      resetTime: Math.ceil(result.msBeforeNext / 1000),
    };
  } catch (rejRes) {
    const res = rejRes as RateLimiterRes;
    return {
      success: false,
      remaining: 0,
      retryAfter: Math.ceil((res?.msBeforeNext || 60_000) / 1000),
    };
  }
}

/**
 * 创建速率限制错误响应
 */
export function rateLimitResponse(retryAfter: number): NextResponse {
  return NextResponse.json(
    {
      error: 'Too Many Requests',
      message: `请求过于频繁，请 ${retryAfter} 秒后重试`,
      retryAfter,
    },
    {
      status: 429,
      headers: {
        'Retry-After': String(retryAfter),
        'X-RateLimit-Remaining': '0',
      },
    },
  );
}

// ============== 便捷包装函数 ==============

export function withRateLimit(type: RateLimitType) {
  return async function rateLimit(request: Request): Promise<NextResponse | null> {
    const result = await checkRateLimit(request, type);

    if (!result.success) {
      return rateLimitResponse(result.retryAfter || 60);
    }

    return null;
  };
}

/**
 * 重置特定 key 的限制（例如登录成功后）
 */
export async function resetRateLimit(request: Request, type: RateLimitType): Promise<void> {
  const limiter = await getLimiter(type);
  const key = getClientKey(request);

  try {
    await limiter.delete(key);
  } catch {
    // 忽略错误
  }
}
