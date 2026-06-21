/**
 * OpenAPI Service — 幂等性处理（Stripe-style INSERT-first reservation）
 *
 * 流程：
 * 1. `checkIdempotency` 尝试 INSERT 占位记录（responseStatus=0 表示 in_progress）
 *    - 插入成功 → 返回 reservationId，调用方继续执行业务
 *    - 唯一索引冲突 → 读出已有记录：
 *        * in_progress (responseStatus=0)：抛 IDEMPOTENCY_CONFLICT(reason=in_progress) → 409
 *        * completed：校验 endpoint/hash 一致后回放
 * 2. 业务执行成功 → `recordIdempotency` UPDATE 占位记录为最终响应
 * 3. 业务执行失败/异常 → `releaseIdempotencyReservation` 删除占位，允许客户端重试
 *
 * 该模式确保 (check, execute, record) 整体原子：唯一索引在并发场景下只放一个请求进入业务。
 */
import { createHash } from 'crypto';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { OpenApiError } from '../errors';

const TTL_HOURS = 24;
const STATUS_IN_PROGRESS = 0; // HTTP 不存在 0；用作 in-progress 占位标记

export function hashRequestBody(body: unknown): string {
  const normalized = JSON.stringify(deepSortKeys(body));
  return createHash('sha256').update(normalized).digest('hex');
}

/** 递归规范化对象 key 顺序，确保同语义对象总生成相同哈希 */
function deepSortKeys(val: unknown): unknown {
  if (Array.isArray(val)) return val.map(deepSortKeys);
  if (val !== null && typeof val === 'object') {
    return Object.fromEntries(
      Object.entries(val as Record<string, unknown>)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([k, v]) => [k, deepSortKeys(v)]),
    );
  }
  return val;
}

export interface IdempotencyResult {
  hit: true;
  responseStatus: number;
  responseBody: unknown;
}

export interface IdempotencyReservation {
  hit: false;
  reservationId: string;
}

export type IdempotencyCheckResult = IdempotencyResult | IdempotencyReservation;

/**
 * 检查幂等 Key 是否命中，并在未命中时原子占位。
 * @returns IdempotencyReservation → 未命中且已占位（调用方继续执行；执行后必须带 reservationId 调 recordIdempotency 或 releaseIdempotencyReservation）
 * @returns IdempotencyResult → 命中（直接回放）
 * @throws OpenApiError(IDEMPOTENCY_CONFLICT) → 同 Key 但 endpoint/body 不同 / 同 Key 仍在处理
 */
export async function checkIdempotency(opts: {
  apiKeyId: string;
  idempotencyKey: string;
  endpoint: string;
  requestBody: unknown;
}): Promise<IdempotencyCheckResult> {
  const requestHash = hashRequestBody(opts.requestBody);
  const expiresAt = new Date(Date.now() + TTL_HOURS * 60 * 60 * 1000);

  // 1. 尝试原子占位 INSERT（唯一索引保证并发安全）
  try {
    const reservation = await prisma.idempotencyRecord.create({
      data: {
        apiKeyId: opts.apiKeyId,
        idempotencyKey: opts.idempotencyKey,
        endpoint: opts.endpoint,
        requestHash,
        responseStatus: STATUS_IN_PROGRESS,
        responseBody: {},
        expiresAt,
      },
      select: { id: true },
    });
    return { hit: false, reservationId: reservation.id }; // 拿到锁
  } catch (e) {
    if (
      !(e instanceof Prisma.PrismaClientKnownRequestError) ||
      e.code !== 'P2002'
    ) {
      throw e;
    }
    // 唯一索引冲突 → 已有记录，进入读取分支
  }

  // 2. 读取已有记录
  const existing = await prisma.idempotencyRecord.findUnique({
    where: {
      apiKeyId_idempotencyKey: {
        apiKeyId: opts.apiKeyId,
        idempotencyKey: opts.idempotencyKey,
      },
    },
  });

  // 极小概率：刚才冲突的记录被并发清理任务删除；让客户端重试
  if (!existing) {
    throw new OpenApiError({
      code: 'IDEMPOTENCY_CONFLICT',
      details: { reason: 'reservation_lost', message: '占位记录被并发删除，请重试' },
    });
  }

  // 过期记录：清理后让客户端重试（不直接复用，避免回放过期响应）
  if (existing.expiresAt < new Date()) {
    await prisma.idempotencyRecord.deleteMany({
      where: { id: existing.id, expiresAt: { lt: new Date() } },
    });
    throw new OpenApiError({
      code: 'IDEMPOTENCY_CONFLICT',
      details: { reason: 'stale_record_cleared', message: '幂等记录已过期，请重试' },
    });
  }

  // 跨端点复用 → 冲突
  if (existing.endpoint !== opts.endpoint) {
    throw new OpenApiError({
      code: 'IDEMPOTENCY_CONFLICT',
      details: {
        reason: 'endpoint_mismatch',
        firstEndpoint: existing.endpoint,
        currentEndpoint: opts.endpoint,
      },
    });
  }

  // body 不同 → 冲突
  if (existing.requestHash !== requestHash) {
    throw new OpenApiError({
      code: 'IDEMPOTENCY_CONFLICT',
      details: { reason: 'body_mismatch' },
    });
  }

  // in-progress：另一个并发请求仍在执行
  if (existing.responseStatus === STATUS_IN_PROGRESS) {
    throw new OpenApiError({
      code: 'IDEMPOTENCY_CONFLICT',
      details: {
        reason: 'in_progress',
        message: '同 Idempotency-Key 的请求正在处理，请稍后重试',
      },
    });
  }

  // completed：回放
  return {
    hit: true,
    responseStatus: existing.responseStatus,
    responseBody: existing.responseBody,
  };
}

/**
 * 业务执行成功后调用，把占位记录更新为最终响应。
 *
 * 状态机守卫（Round 9）：仅允许更新「当前请求实际创建的 reservationId，且 endpoint/body/status 仍匹配」的占位记录。
 * 禁止覆盖 completed 记录 / 不同 endpoint 或 body 的记录 / 不同事务创建的占位。
 * 更新走空时抛 OpenApiError，调用方（route）仅记日志、不释放占位，避免双写。
 */
export async function recordIdempotency(opts: {
  reservationId: string;
  apiKeyId: string;
  idempotencyKey: string;
  endpoint: string;
  requestBody: unknown;
  responseStatus: number;
  responseBody: unknown;
}): Promise<void> {
  const requestHash = hashRequestBody(opts.requestBody);
  const expiresAt = new Date(Date.now() + TTL_HOURS * 60 * 60 * 1000);

  const result = await prisma.idempotencyRecord.updateMany({
    where: {
      id: opts.reservationId,
      apiKeyId: opts.apiKeyId,
      idempotencyKey: opts.idempotencyKey,
      endpoint: opts.endpoint,
      requestHash,
      responseStatus: STATUS_IN_PROGRESS,
    },
    data: {
      responseStatus: opts.responseStatus,
      responseBody: opts.responseBody as object,
      expiresAt,
    },
  });

  if (result.count !== 1) {
    // 占位已被并发清理任务删除、被其他流程改写、或 endpoint/body 不一致（理论上 check 已拦截但多层防御）
    throw new OpenApiError({
      code: 'IDEMPOTENCY_CONFLICT',
      details: {
        reason: 'reservation_lost_or_overwritten',
        message: 'reservation 已丢失或状态被变更，未能写入最终响应',
      },
    });
  }
}

/**
 * 业务执行失败/异常时调用，删除 in-progress 占位，允许客户端用同 Key 重试。
 * 只删除当前请求自己占位的记录（responseStatus=0），不影响已完成记录。
 */
export async function releaseIdempotencyReservation(opts: {
  reservationId: string;
  apiKeyId: string;
  idempotencyKey: string;
}): Promise<void> {
  await prisma.idempotencyRecord.deleteMany({
    where: {
      id: opts.reservationId,
      apiKeyId: opts.apiKeyId,
      idempotencyKey: opts.idempotencyKey,
      responseStatus: STATUS_IN_PROGRESS,
    },
  });
}

/**
 * 清理过期幂等记录（定期维护任务调用，或在导入前顺带触发）。
 */
export async function cleanExpiredIdempotencyRecords(): Promise<number> {
  const result = await prisma.idempotencyRecord.deleteMany({
    where: { expiresAt: { lt: new Date() } },
  });
  return result.count;
}
