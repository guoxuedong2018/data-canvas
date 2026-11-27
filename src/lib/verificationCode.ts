/**
 * Verification code management module.
 *
 * Uses cryptographically secure randomInt. Supports in-memory storage for single-instance
 * deployments and atomic Lua-backed Redis storage when REDIS_URL is configured.
 */
import { createHash, randomInt } from 'node:crypto';
import { getAuthRedis, isRedisConfigured } from './redis';

interface CodeEntry {
  code: string;
  expiresAt: number;
  attempts: number;
  createdAt: number;
}

export class VerificationStoreUnavailableError extends Error {
  constructor(message = '验证码服务暂时不可用，请稍后重试') {
    super(message);
    this.name = 'VerificationStoreUnavailableError';
  }
}

const g = globalThis as typeof globalThis & {
  __dcVcodeStore?: Map<string, CodeEntry>;
  __dcVcodeCleanup?: boolean;
};

function memoryStore(): Map<string, CodeEntry> {
  if (!g.__dcVcodeStore) g.__dcVcodeStore = new Map();
  if (!g.__dcVcodeCleanup && typeof setInterval !== 'undefined') {
    g.__dcVcodeCleanup = true;
    const timer = setInterval(
      () => {
        const now = Date.now();
        for (const [email, entry] of memoryStore().entries()) {
          if (now > entry.expiresAt) memoryStore().delete(email);
        }
      },
      10 * 60 * 1000,
    );
    timer.unref?.();
  }
  return g.__dcVcodeStore;
}

const CODE_EXPIRY_MS = 5 * 60 * 1000; // 5 minutes
const CODE_EXPIRY_SEC = 300;
const CODE_COOLDOWN_MS = 60 * 1000; // 60 seconds
const MAX_ATTEMPTS = 5;

const CREATE_LUA = `
local createdAt = tonumber(redis.call('HGET', KEYS[1], 'createdAt'))
local now = tonumber(ARGV[1])
local cooldown = tonumber(ARGV[2])
if createdAt and (now - createdAt) < cooldown then
  return {0, math.ceil((cooldown - (now - createdAt)) / 1000)}
end
redis.call('HSET', KEYS[1], 'code', ARGV[3], 'attempts', '0', 'createdAt', ARGV[1])
redis.call('EXPIRE', KEYS[1], tonumber(ARGV[4]))
return {1, 60}
`;

const VERIFY_LUA = `
if redis.call('EXISTS', KEYS[1]) == 0 then
  return {'missing'}
end
local attempts = tonumber(redis.call('HGET', KEYS[1], 'attempts') or '0')
local maxAttempts = tonumber(ARGV[2])
if attempts >= maxAttempts then
  redis.call('DEL', KEYS[1])
  return {'exceeded'}
end
local stored = redis.call('HGET', KEYS[1], 'code')
if stored ~= ARGV[1] then
  attempts = redis.call('HINCRBY', KEYS[1], 'attempts', 1)
  return {'mismatch', tostring(maxAttempts - attempts)}
end
redis.call('DEL', KEYS[1])
return {'ok'}
`;

function normalizeEmail(email: string): string {
  return email.toLowerCase().trim();
}

function redisKey(email: string): string {
  const hash = createHash('sha256').update(normalizeEmail(email)).digest('hex').slice(0, 32);
  return `dc:auth:vcode:${hash}`;
}

function generateCode(): string {
  return String(randomInt(100000, 1000000));
}

/**
 * Create a verification code for the given email.
 */
export async function createVerificationCode(
  email: string,
): Promise<{ code: string; cooldown: number } | { error: string; retryAfter: number }> {
  const normalizedEmail = normalizeEmail(email);
  const now = Date.now();
  const code = generateCode();

  if (isRedisConfigured()) {
    const redis = await getAuthRedis();
    if (!redis) throw new VerificationStoreUnavailableError();
    try {
      const res = (await redis.eval(
        CREATE_LUA,
        1,
        redisKey(normalizedEmail),
        String(now),
        String(CODE_COOLDOWN_MS),
        code,
        String(CODE_EXPIRY_SEC),
      )) as [number, number];
      if (res[0] === 0) {
        return { error: '发送过于频繁，请稍后重试', retryAfter: Number(res[1]) || 60 };
      }
      return { code, cooldown: 60 };
    } catch {
      throw new VerificationStoreUnavailableError();
    }
  }

  const store = memoryStore();
  const existing = store.get(normalizedEmail);
  if (existing && now - existing.createdAt < CODE_COOLDOWN_MS) {
    const retryAfter = Math.ceil((CODE_COOLDOWN_MS - (now - existing.createdAt)) / 1000);
    return { error: '发送过于频繁，请稍后重试', retryAfter };
  }

  store.set(normalizedEmail, {
    code,
    expiresAt: now + CODE_EXPIRY_MS,
    attempts: 0,
    createdAt: now,
  });

  return { code, cooldown: 60 };
}

/**
 * Verify a code for the given email.
 * @returns true if valid, otherwise an error message string.
 */
export async function verifyCode(email: string, code: string): Promise<true | string> {
  const normalizedEmail = normalizeEmail(email);
  const trimmed = code.trim();

  if (isRedisConfigured()) {
    const redis = await getAuthRedis();
    if (!redis) throw new VerificationStoreUnavailableError();
    try {
      const res = (await redis.eval(VERIFY_LUA, 1, redisKey(normalizedEmail), trimmed, String(MAX_ATTEMPTS))) as [
        string,
        string?,
      ];
      if (res[0] === 'ok') return true;
      if (res[0] === 'missing') return '验证码不存在或已过期，请重新获取';
      if (res[0] === 'exceeded') return '验证码错误次数过多，请重新获取';
      return `验证码错误，还可尝试 ${res[1] ?? '0'} 次`;
    } catch {
      throw new VerificationStoreUnavailableError();
    }
  }

  const store = memoryStore();
  const entry = store.get(normalizedEmail);
  if (!entry) {
    return '验证码不存在或已过期，请重新获取';
  }
  if (Date.now() > entry.expiresAt) {
    store.delete(normalizedEmail);
    return '验证码已过期，请重新获取';
  }
  if (entry.attempts >= MAX_ATTEMPTS) {
    store.delete(normalizedEmail);
    return '验证码错误次数过多，请重新获取';
  }
  if (entry.code !== trimmed) {
    entry.attempts++;
    return `验证码错误，还可尝试 ${MAX_ATTEMPTS - entry.attempts} 次`;
  }

  store.delete(normalizedEmail);
  return true;
}

/**
 * Delete the verification code for the given email.
 */
export async function deleteCode(email: string): Promise<void> {
  const normalizedEmail = normalizeEmail(email);
  if (isRedisConfigured()) {
    const redis = await getAuthRedis();
    if (!redis) throw new VerificationStoreUnavailableError();
    try {
      await redis.del(redisKey(normalizedEmail));
      return;
    } catch {
      throw new VerificationStoreUnavailableError();
    }
  }
  memoryStore().delete(normalizedEmail);
}
