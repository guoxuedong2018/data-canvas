import { type ProjectAction, type ProjectRole, roleAllows, toProjectRole } from '@/lib/contracts/permissions';
import prisma from '@/lib/prisma';
import type { OperationContext } from './context';
import { forbidden, notFound } from './errors';

async function lookUpRole(userId: string, projectId: string) {
  const [user, member, project] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId }, select: { isAdmin: true } }),
    prisma.projectMember.findUnique({ where: { projectId_userId: { projectId, userId } }, select: { role: true } }),
    prisma.project.findUnique({ where: { id: projectId }, select: { ownerId: true } }),
  ]);
  if (!project) return { exists: false, role: null };
  if (user?.isAdmin) return { exists: true, role: 'owner' as const };
  const role = toProjectRole(member?.role) ?? (project.ownerId === userId ? 'owner' : null);
  return { exists: true, role };
}

/**
 * The actor's role in the project: a system administrator is an owner, then the
 * membership role, then the project's creator. `null` means no access.
 */
export async function resolveRole(userId: string, projectId: string): Promise<ProjectRole | null> {
  return (await lookUpRole(userId, projectId)).role;
}

/** Throws unless the actor may perform the action; returns the role for further checks. */
export async function authorize(ctx: OperationContext, action: ProjectAction): Promise<ProjectRole> {
  const { exists, role } = await lookUpRole(ctx.actor.id, ctx.projectId);
  if (!exists) throw notFound('Project not found');
  if (!roleAllows(role, action)) throw forbidden();
  return role as ProjectRole;
}
