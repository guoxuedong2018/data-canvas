/**
 * OpenAPI Service — 追加项目成员
 *
 * 约束（D19）：
 * - 单次 ≤ 50 人
 * - 仅追加，不降权不移除
 * - 同工号已存在 → no-op
 * - 每个工号必须已在千机建档（先登录一次）
 */
import { prisma } from '@/lib/prisma';
import { OpenApiError } from '../errors';

export async function addProjectMembers(opts: {
  projectId: string;
  callerUserId: string;
  members: Array<{ email: string; role: 'editor' | 'viewer' }>;
}) {
  const { projectId, callerUserId, members } = opts;

  if (members.length > 50) {
    throw new OpenApiError({ code: 'BATCH_TOO_LARGE' });
  }

  // 校验调用者是 owner
  const callerMember = await prisma.projectMember.findUnique({
    where: { projectId_userId: { projectId, userId: callerUserId } },
    select: { role: true },
  });
  const callerIsOwner = callerMember?.role === 'owner';
  if (!callerIsOwner) {
    // 也检查 project.ownerId
    const project = await prisma.project.findUnique({
      where: { id: projectId },
      select: { ownerId: true },
    });
    if (project?.ownerId !== callerUserId) {
      throw new OpenApiError({ code: 'FORBIDDEN' });
    }
  }

  let added = 0;
  let skipped = 0;

  // Phase 1: 前置校验所有用户（校验失败时尚未写入任何数据）
  const resolvedMembers: Array<{ userId: string; role: 'editor' | 'viewer' }> = [];
  for (const m of members) {
    const user = await prisma.user.findUnique({
      where: { email: m.email },
      select: { id: true },
    });
    if (!user) {
      throw new OpenApiError({
        code: 'USER_NOT_FOUND',
        details: { email: m.email, hint: '该邮箱尚未注册，请该用户先注册账号' },
      });
    }
    resolvedMembers.push({ userId: user.id, role: m.role });
  }

  // Phase 2: 事务写入（原子性保证，校验全部通过后才开始写）
  await prisma.$transaction(async (tx) => {
    for (const m of resolvedMembers) {
      const existing = await tx.projectMember.findUnique({
        where: { projectId_userId: { projectId, userId: m.userId } },
        select: { role: true },
      });

      if (existing) {
        skipped++;
      } else {
        await tx.projectMember.create({
          data: { projectId, userId: m.userId, role: m.role },
        });
        added++;
      }
    }
  });

  return { added, skipped };
}
