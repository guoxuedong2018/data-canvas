/**
 * 请求路径专用的轻量化 Redis 连接（用于令牌黑名单、限流与邮箱验证码）。
 *
 * 与 BullMQ 的阻塞长连接分离：这里采用快速失败参数（maxRetriesPerRequest: 1,
 * enableOfflineQueue: false），确保 Redis 不可达时不会把 HTTP 请求挂死。
 * 未配置 REDIS_URL 时不加载 ioredis，直接返回 null。
 */
import type Redis from 'ioredis';

const g = globalThis as typeof globalThis & {
  __dcAuthRedis?: Redis | null;
  __dcAuthRedisUrl?: string;
  __dcAuthRedisPromise?: Promise<Redis | null>;
};

export function isRedisConfigured(): boolean {
  return Boolean(process.env.REDIS_URL?.trim());
}

export async function getAuthRedis(): Promise<Redis | null> {
  const url = process.env.REDIS_URL?.trim();
  if (!url) return null;
  if (g.__dcAuthRedis && g.__dcAuthRedisUrl === url) return g.__dcAuthRedis;
  if (g.__dcAuthRedisPromise && g.__dcAuthRedisUrl === url) return g.__dcAuthRedisPromise;

  g.__dcAuthRedisUrl = url;
  g.__dcAuthRedisPromise = (async () => {
    try {
      const IORedis = (await import('ioredis')).default;
      const client = new IORedis(url, {
        maxRetriesPerRequest: 1,
        enableOfflineQueue: false,
        connectTimeout: 5000,
        lazyConnect: false,
      });
      client.on('error', (err) => {
        console.warn('[auth-redis] connection error:', err.message);
      });
      g.__dcAuthRedis = client;
      return client;
    } catch (error) {
      console.warn('[auth-redis] failed to initialize:', error);
      g.__dcAuthRedis = null;
      return null;
    } finally {
      g.__dcAuthRedisPromise = undefined;
    }
  })();

  return g.__dcAuthRedisPromise;
}
