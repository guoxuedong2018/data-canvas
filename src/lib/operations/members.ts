import type { Member, MemberRole } from '@/lib/contracts/projects';
import prisma from '@/lib/prisma';
import { invalidateProjectCache } from '@/lib/projectCache';
import { invalidateAccess } from './access';
import { authorize } from './authorize';
import type { OperationContext } from './context';
import { OperationError, invalid, notFound } from './errors';
import { publish } from './publish';

const memberSelect = {
  userId: true,
  role: true,
  joinedAt: true,
  user: { select: { id: true, name: true, email: true, avatar: true } },
} as const;

function toMember(m: { userId: string; role: string; joinedAt: Date; user: Member['user'] }): Member {
  return { userId: m.userId, role: m.role, joinedAt: m.joinedAt.toISOString(), user: m.user };
}

/**
 * Adds members by email. Every email must belong to a registered user, otherwise nothing
 * is written. An existing member is skipped, or refused with `existing: 'refuse'`.
 */
export async function addMembers(
  ctx: OperationContext,
  members: Array<{ email: string; role: MemberRole }>,
  opts: { existing: 'skip' | 'refuse' },
): Promise<{ added: Member[]; skipped: string[] }> {
  await authorize(ctx, 'member.manage');
  const users = await prisma.user.findMany({
    where: { email: { in: members.map((m) => m.email) } },
    select: { id: true, email: true },
  });
  const idOf = new Map(users.map((u) => [u.email, u.id]));
  const unknown = members.find((m) => !idOf.has(m.email));
  if (unknown) throw new OperationError('not_found', 'User not found', { email: unknown.email });

  const result = await prisma.$transaction(async (tx) => {
    const added: Member[] = [];
    const skipped: string[] = [];
    for (const m of members) {
      const userId = idOf.get(m.email) as string;
      const where = { projectId_userId: { projectId: ctx.projectId, userId } };
      if (await tx.projectMember.findUnique({ where, select: { id: true } })) {
        if (opts.existing === 'refuse') throw invalid('User is already a member');
        skipped.push(userId);
        continue;
      }
      const created = await tx.projectMember.create({
        data: { projectId: ctx.projectId, userId, role: m.role },
        select: memberSelect,
      });
      added.push(toMember(created));
    }
    if (added.length > 0) {
      await tx.project.update({ where: { id: ctx.projectId }, data: { isCollaborative: true } });
    }
    return { added, skipped };
  });

  if (result.added.length > 0) invalidateProjectCache(ctx.projectId);
  for (const m of result.added) {
    invalidateAccess(ctx.projectId, m.userId);
    publish(ctx, 'member-added', { userId: m.userId, role: m.role });
  }
  return result;
}

/** Removes a member (not oneself); a project left with one member stops being collaborative. */
export async function removeMember(ctx: OperationContext, memberId: string): Promise<void> {
  await authorize(ctx, 'member.manage');
  if (memberId === ctx.actor.id) throw invalid('Cannot remove yourself');
  await prisma.$transaction(async (tx) => {
    const { count } = await tx.projectMember.deleteMany({ where: { projectId: ctx.projectId, userId: memberId } });
    if (count === 0) throw notFound('Member not found');
    const remaining = await tx.projectMember.count({ where: { projectId: ctx.projectId } });
    if (remaining <= 1) await tx.project.update({ where: { id: ctx.projectId }, data: { isCollaborative: false } });
  });
  invalidateProjectCache(ctx.projectId);
  invalidateAccess(ctx.projectId, memberId);
  publish(ctx, 'member-removed', { memberId });
}

/** Changes another member's role. */
export async function changeMemberRole(ctx: OperationContext, memberId: string, role: MemberRole): Promise<Member> {
  await authorize(ctx, 'member.manage');
  const where = { projectId_userId: { projectId: ctx.projectId, userId: memberId } };
  if (!(await prisma.projectMember.findUnique({ where, select: { id: true } }))) throw notFound('Member not found');
  if (memberId === ctx.actor.id) throw invalid('Cannot change your own role');
  const updated = await prisma.projectMember.update({ where, data: { role }, select: memberSelect });
  invalidateProjectCache(ctx.projectId);
  invalidateAccess(ctx.projectId, memberId);
  publish(ctx, 'member-role-changed', { memberId, role, updatedBy: ctx.actor.id });
  return toMember(updated);
}
