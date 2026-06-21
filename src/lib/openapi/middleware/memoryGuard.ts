/**
 * OpenAPI — 导入内存保护
 *
 * 在大文件导入前检查进程常驻内存（rss）相对容器内存上限的占比，
 * 超过阈值时直接拒绝（503），让调用方退避重试，防止并发大文件导入导致 OOM。
 *
 * 为什么用 rss 而非 heapUsed：
 * 文件导入的内存几乎全是 off-heap 的 ArrayBuffer/Buffer（formData → arrayBuffer
 * → Buffer 的多份拷贝），不计入 V8 的 heapUsed，但全部计入 rss。OOM killer 依据
 * 的也是 rss。实测分配 600MB Buffer 后 heapUsed/limit 仍为 0.1%，而 rss 已达 431MB。
 */
import os from 'node:os';
import fs from 'node:fs';
import { OpenApiError } from '../errors';
import { getLogger } from '@/lib/log/app-logger';

const MEMORY_PRESSURE_RATIO = 0.80;
const RETRY_AFTER_SECONDS = 10;

/**
 * 解析进程可用内存上限（字节）。优先级：
 * 1. 环境变量 IMPORT_MEMORY_LIMIT_MB（显式配置，覆盖一切）
 * 2. cgroup v2 memory.max（现代容器默认，docker/k8s/SAE 均走这条）
 * 3. cgroup v1 memory.limit_in_bytes（老内核容器回退）
 * 4. os.totalmem()（裸机回退；容器内可能是宿主机内存，不准）
 *
 * 只解析一次并缓存，避免每次导入都读文件。
 */
let cachedLimitBytes: number | null = null;

function readCgroupLimit(path: string): number | null {
  try {
    const raw = fs.readFileSync(path, 'utf8').trim();
    // cgroup v2 用 "max" 表示无限制；v1 用一个极大值（接近 Int64 上限）表示无限制
    if (!raw || raw === 'max') return null;
    const bytes = Number(raw);
    if (!Number.isFinite(bytes) || bytes <= 0) return null;
    // v1 无限制时是 0x7FFFFFFFFFFFF000 量级，远超任何真实内存，视为无限制
    if (bytes > os.totalmem() * 8) return null;
    return bytes;
  } catch {
    return null;
  }
}

function resolveMemoryLimitBytes(): number {
  if (cachedLimitBytes !== null) return cachedLimitBytes;

  const envMb = Number(process.env.IMPORT_MEMORY_LIMIT_MB);
  if (Number.isFinite(envMb) && envMb > 0) {
    cachedLimitBytes = envMb * 1024 * 1024;
    return cachedLimitBytes;
  }

  const v2 = readCgroupLimit('/sys/fs/cgroup/memory.max');
  if (v2 !== null) {
    cachedLimitBytes = v2;
    return cachedLimitBytes;
  }

  const v1 = readCgroupLimit('/sys/fs/cgroup/memory/memory.limit_in_bytes');
  if (v1 !== null) {
    cachedLimitBytes = v1;
    return cachedLimitBytes;
  }

  cachedLimitBytes = os.totalmem();
  return cachedLimitBytes;
}

export function checkMemoryPressure(): void {
  const { rss } = process.memoryUsage();
  const limit = resolveMemoryLimitBytes();
  const ratio = rss / limit;

  if (ratio > MEMORY_PRESSURE_RATIO) {
    getLogger().warn('Import rejected due to memory pressure', {
      rssMb: Math.round(rss / 1048576),
      limitMb: Math.round(limit / 1048576),
      ratio: Number(ratio.toFixed(3)),
      threshold: MEMORY_PRESSURE_RATIO,
    });
    throw new OpenApiError({
      code: 'IMPORT_MEMORY_PRESSURE',
      details: { retryAfterSeconds: RETRY_AFTER_SECONDS },
    });
  }
}
