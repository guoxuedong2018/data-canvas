/**
 * API 速率限制中间件
 * 使用 rate-limiter-flexible 实现，防止暴力攻击和滥用
 */

import { RateLimiterMemory, RateLimiterRes } from 'rate-limiter-flexible';
import { NextResponse } from 'next/server';

// ============== 速率限制配置 ==============

// 登录接口：每分钟 5 次（防暴力破解）
const loginLimiter = new RateLimiterMemory({
  points: 5,      // 最大请求数
  duration: 60,   // 时间窗口（秒）
  blockDuration: 300, // 超限后封禁 5 分钟
});

// 普通 API：每分钟 100 次
const apiLimiter = new RateLimiterMemory({
  points: 100,
  duration: 60,
});

// Python 执行：每分钟 10 次（资源密集型操作）
const executeLimiter = new RateLimiterMemory({
  points: 10,
  duration: 60,
  blockDuration: 60, // 超限后封禁 1 分钟
});

// 注册接口：每小时 10 次
const registerLimiter = new RateLimiterMemory({
  points: 10,
  duration: 3600,
});

// ============== 限制器类型 ==============
export type RateLimitType = 'login' | 'api' | 'execute' | 'register';

const limiters: Record<RateLimitType, RateLimiterMemory> = {
  login: loginLimiter,
  api: apiLimiter,
  execute: executeLimiter,
  register: registerLimiter,
};

// ============== 获取客户端标识 ==============
function getClientKey(request: Request): string {
  // 优先使用 X-Forwarded-For（代理后的真实 IP）
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) {
    // 取第一个 IP（最原始的客户端）
    return forwarded.split(',')[0].trim();
  }
  
  // 其次使用 X-Real-IP
  const realIp = request.headers.get('x-real-ip');
  if (realIp) {
    return realIp;
  }
  
  // 最后使用任意可用标识（Next.js 无法直接获取 IP）
  // 在生产环境应配置反向代理传递真实 IP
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
 * @param request - HTTP 请求对象
 * @param type - 限制类型
 * @returns 限制检查结果
 */
export async function checkRateLimit(
  request: Request,
  type: RateLimitType
): Promise<RateLimitResult> {
  const limiter = limiters[type];
  const key = getClientKey(request);
  
  try {
    const result: RateLimiterRes = await limiter.consume(key);
    return {
      success: true,
      remaining: result.remainingPoints,
      resetTime: Math.ceil(result.msBeforeNext / 1000),
    };
  } catch (rejRes) {
    // 被限制
    const res = rejRes as RateLimiterRes;
    return {
      success: false,
      remaining: 0,
      retryAfter: Math.ceil(res.msBeforeNext / 1000),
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
    }
  );
}

// ============== 便捷包装函数 ==============

/**
 * 速率限制装饰器
 * 用于 API route handler
 */
export function withRateLimit(type: RateLimitType) {
  return async function rateLimit(request: Request): Promise<NextResponse | null> {
    const result = await checkRateLimit(request, type);
    
    if (!result.success) {
      return rateLimitResponse(result.retryAfter || 60);
    }
    
    return null; // 通过限制
  };
}

/**
 * 重置特定 key 的限制（例如登录成功后）
 */
export async function resetRateLimit(request: Request, type: RateLimitType): Promise<void> {
  const limiter = limiters[type];
  const key = getClientKey(request);
  
  try {
    await limiter.delete(key);
  } catch {
    // 忽略错误
  }
}
