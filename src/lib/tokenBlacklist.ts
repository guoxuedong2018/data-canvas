/**
 * JWT 令牌吊销黑名单（支持单机内存与多实例 Redis 共享）。
 *
 * - 只存储令牌 SHA-256 摘要前 32 位，不在内存或 Redis 中保存明文凭据。
 * - 本地维护一份按过期时间清理的 Map 副本，使 verifyToken 保持同步 O(1) 查询。
 * - 配置 REDIS_URL 时，写入经 Lua 原子更新 ZSET `dc:auth:{revoked}` 与版本键
 *   `dc:auth:{revoked}:ver`，各实例每 2 秒检查一次版本标记同步增量。
 */
import { createHash, randomUUID } from 'node:crypto';
import { getAuthRedis, isRedisConfigured } from './redis';

const REVOKED_KEY = 'dc:auth:{revoked}';
const VERSION_KEY = 'dc:auth:{revoked}:ver';
const SYNC_INTERVAL_MS = 2_000;
const CLEANUP_INTERVAL_MS = 10 * 60 * 1000;

const REVOKE_LUA = `
redis.call('ZADD', KEYS[1], tonumber(ARGV[1]), ARGV[2])
redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', tonumber(ARGV[3]))
local top = redis.call('ZREVRANGE', KEYS[1], 0, 0, 'WITHSCORES')
local maxExp = tonumber(ARGV[1])
if top[2] and tonumber(top[2]) > maxExp then maxExp = tonumber(top[2]) end
local ttl = math.max(1, maxExp - tonumber(ARGV[3]) + 60)
redis.call('EXPIRE', KEYS[1], ttl)
redis.call('SET', KEYS[2], ARGV[4], 'EX', ttl)
return 1
`;

interface BlacklistState {
  entries: Map<string, number>; // tokenHash -> exp (unix seconds)
  pendingWrites: Map<string, number>;
  lastVersion: string | null;
  pollingStarted: boolean;
  cleanupStarted: boolean;
}

const g = globalThis as typeof globalThis & { __dcTokenBlacklist?: BlacklistState };

function state(): BlacklistState {
  if (!g.__dcTokenBlacklist) {
    g.__dcTokenBlacklist = {
      entries: new Map(),
      pendingWrites: new Map(),
      lastVersion: null,
      pollingStarted: false,
      cleanupStarted: false,
    };
  }
  return g.__dcTokenBlacklist;
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex').slice(0, 32);
}

function nowSeconds(): number {
  return Math.floor(Date.now() / 1000);
}

function pruneExpired(s: BlacklistState): void {
  const now = nowSeconds();
  for (const [hash, exp] of s.entries) {
    if (exp <= now) s.entries.delete(hash);
  }
  for (const [hash, exp] of s.pendingWrites) {
    if (exp <= now) s.pendingWrites.delete(hash);
  }
}

function ensureCleanupTimer(): void {
  const s = state();
  if (s.cleanupStarted || typeof setInterval === 'undefined') return;
  s.cleanupStarted = true;
  const timer = setInterval(() => pruneExpired(state()), CLEANUP_INTERVAL_MS);
  timer.unref?.();
}

async function writeToRedis(hash: string, expSeconds: number): Promise<boolean> {
  const redis = await getAuthRedis();
  if (!redis) return false;
  try {
    const ver = randomUUID();
    await redis.eval(REVOKE_LUA, 2, REVOKED_KEY, VERSION_KEY, String(expSeconds), hash, String(nowSeconds()), ver);
    state().lastVersion = ver;
    return true;
  } catch (error) {
    console.warn('[token-blacklist] Redis write failed, queued for retry:', error);
    return false;
  }
}

async function syncOnce(): Promise<void> {
  if (!isRedisConfigured()) return;
  const redis = await getAuthRedis();
  if (!redis) return;
  const s = state();

  // 先补写此前失败的本地吊销记录
  for (const [hash, exp] of [...s.pendingWrites]) {
    if (exp <= nowSeconds()) {
      s.pendingWrites.delete(hash);
      continue;
    }
    if (await writeToRedis(hash, exp)) {
      s.pendingWrites.delete(hash);
    }
  }

  try {
    const remoteVer = await redis.get(VERSION_KEY);
    if (!remoteVer || remoteVer === s.lastVersion) return;
    const raw = await redis.zrangebyscore(REVOKED_KEY, nowSeconds(), '+inf', 'WITHSCORES');
    for (let i = 0; i + 1 < raw.length; i += 2) {
      const hash = raw[i];
      const exp = Number(raw[i + 1]);
      if (hash && Number.isFinite(exp) && exp > nowSeconds()) {
        s.entries.set(hash, exp);
      }
    }
    pruneExpired(s);
    s.lastVersion = remoteVer;
  } catch (error) {
    console.warn('[token-blacklist] Redis sync failed:', error);
  }
}

function ensurePolling(): void {
  const s = state();
  if (s.pollingStarted || !isRedisConfigured() || typeof setInterval === 'undefined') return;
  s.pollingStarted = true;
  const timer = setInterval(() => {
    void syncOnce();
  }, SYNC_INTERVAL_MS);
  timer.unref?.();
}

/** 启动时拉取 Redis 中的存量吊销记录（最多等待 5 秒，超时不阻塞启动）。 */
export async function initTokenBlacklist(): Promise<void> {
  ensureCleanupTimer();
  if (!isRedisConfigured()) return;
  ensurePolling();
  await Promise.race([syncOnce(), new Promise<void>((resolve) => setTimeout(resolve, 5000))]);
}

/** 同步检查令牌是否已吊销。 */
export function isTokenRevoked(token: string): boolean {
  const s = state();
  const hash = hashToken(token);
  const exp = s.entries.get(hash);
  if (exp === undefined) return false;
  if (exp <= nowSeconds()) {
    s.entries.delete(hash);
    return false;
  }
  return true;
}

/**
 * 吊销已经过签名校验的合法令牌。
 * 本地副本同步生效，Redis 写入异步完成（失败进入补写队列）。
 */
export async function revokeValidatedToken(token: string, expSeconds: number): Promise<void> {
  ensureCleanupTimer();
  if (!Number.isFinite(expSeconds) || expSeconds <= nowSeconds()) return;
  const s = state();
  const hash = hashToken(token);
  s.entries.set(hash, expSeconds);

  if (!isRedisConfigured()) return;
  ensurePolling();
  const ok = await writeToRedis(hash, expSeconds);
  if (!ok) {
    s.pendingWrites.set(hash, expSeconds);
  }
}

export function __resetTokenBlacklistForTest(): void {
  const s = state();
  s.entries.clear();
  s.pendingWrites.clear();
  s.lastVersion = null;
}
