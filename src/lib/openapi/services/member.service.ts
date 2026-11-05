/**
 * OpenAPI Service — 追加项目成员
 *
 * 约束（D19）：
 * - 单次 ≤ 50 人
 * - 仅追加，不降权不移除
 * - 同工号已存在 → no-op
 * - 每个工号必须已在千机建档（先登录一次）
 */
import { addMembers, apiKeyContext } from '@/lib/operations';
import { OpenApiError } from '../errors';
import { viaCore } from './core';

export async function addProjectMembers(opts: {
  projectId: string;
  callerUserId: string;
  members: Array<{ email: string; role: 'editor' | 'viewer' }>;
}) {
  const { projectId, callerUserId, members } = opts;
  if (members.length > 50) {
    throw new OpenApiError({ code: 'BATCH_TOO_LARGE' });
  }
  // The core checks the caller is an owner, resolves every email before writing and skips existing members
  const { added, skipped } = await viaCore(() =>
    addMembers(apiKeyContext(callerUserId, projectId), members, { existing: 'skip' }),
  );
  return { added: added.length, skipped: skipped.length };
}
