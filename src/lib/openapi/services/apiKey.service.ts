/**
 * OpenAPI Service — API Key 管理
 *
 * 职责：生成 / hash / 校验 API Key。
 * 明文格式：qj_<64 hex chars>（总长 67 字符）
 * 存储：仅存 SHA-256 hash，明文仅在创建时一次性返回。
 */
import { createHash, randomBytes } from 'crypto';
import { prisma } from '@/lib/prisma';
import { OpenApiError } from '../errors';

const KEY_PREFIX = 'qj_';
const KEY_HEX_LENGTH = 64; // 32 random bytes → 64 hex chars
const KEY_PREFIX_RANDOM_HEX_LENGTH = 8;

export function generateApiKeyPlaintext(): string {
  const randomPart = randomBytes(KEY_HEX_LENGTH / 2).toString('hex');
  return `${KEY_PREFIX}${randomPart}`;
}

export function hashApiKey(plaintext: string): string {
  return createHash('sha256').update(plaintext).digest('hex');
}

export function getKeyPrefix(plaintext: string): string {
  return plaintext.slice(0, KEY_PREFIX.length + KEY_PREFIX_RANDOM_HEX_LENGTH);
}

export async function createApiKey(opts: {
  userId: string;
  name: string;
  expiresInDays?: number;
}) {
  // 任意已登录用户均可创建 API Key（开源版不再限制为内部员工）
  const user = await prisma.user.findUnique({
    where: { id: opts.userId },
    select: { id: true },
  });
  if (!user) {
    throw new OpenApiError({ code: 'UNAUTHORIZED' });
  }

  const plaintext = generateApiKeyPlaintext();
  const keyHash = hashApiKey(plaintext);
  const keyPrefix = getKeyPrefix(plaintext);

  const expiresAt = opts.expiresInDays
    ? new Date(Date.now() + opts.expiresInDays * 24 * 60 * 60 * 1000)
    : null;

  const apiKey = await prisma.apiKey.create({
    data: {
      keyHash,
      keyPrefix,
      name: opts.name,
      userId: opts.userId,
      expiresAt,
    },
    select: {
      id: true,
      name: true,
      keyPrefix: true,
      expiresAt: true,
      isActive: true,
      createdAt: true,
    },
  });

  return { ...apiKey, key: plaintext };
}

export async function listApiKeys(userId: string) {
  return prisma.apiKey.findMany({
    where: { userId, isActive: true },
    select: {
      id: true,
      name: true,
      keyPrefix: true,
      expiresAt: true,
      isActive: true,
      maxImportRows: true,
      createdAt: true,
    },
    orderBy: { createdAt: 'desc' },
  });
}

export async function deleteApiKey(keyId: string, userId: string) {
  const result = await prisma.apiKey.updateMany({
    where: { id: keyId, userId, isActive: true },
    data: { isActive: false },
  });

  if (result.count !== 1) {
    const existing = await prisma.apiKey.findUnique({
      where: { id: keyId },
      select: { userId: true, isActive: true },
    });

    if (!existing || !existing.isActive) {
      throw new OpenApiError({ code: 'API_KEY_NOT_FOUND' });
    }
    if (existing.userId !== userId) {
      throw new OpenApiError({ code: 'API_KEY_FORBIDDEN' });
    }

    throw new OpenApiError({ code: 'API_KEY_NOT_FOUND' });
  }

  return { id: keyId, isActive: false as const };
}
