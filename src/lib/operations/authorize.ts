import { type ProjectAction, type ProjectRole, roleAllows, toProjectRole } from '@/lib/contracts/permissions';
import prisma from '@/lib/prisma';
import type { OperationContext } from './context';
import { forbidden, notFound } from './errors';

/**
 * The actor's role in the project: a system administrator is an owner, then the
 * membership role, then the project's creator. `null` means no access.
 */
export async function resolveRole(userId: string, projectId: string): Promise<ProjectRole | null> {
  const [user, member, project] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId }, select: { isAdmin: true } }),
    prisma.projectMember.findUnique({ where: { projectId_userId: { projectId, userId } }, select: { role: true } }),
    prisma.project.findUnique({ where: { id: projectId }, select: { ownerId: true } }),
  ]);
  if (!project) return null;
  if (user?.isAdmin) return 'owner';
  const fromMembership = toProjectRole(member?.role);
  if (fromMembership) return fromMembership;
  return project.ownerId === userId ? 'owner' : null;
}

/** Throws unless the actor may perform the action; returns the role for further checks. */
export async function authorize(ctx: OperationContext, action: ProjectAction): Promise<ProjectRole> {
  const exists = await prisma.project.findUnique({ where: { id: ctx.projectId }, select: { id: true } });
  if (!exists) throw notFound('Project not found');
  const role = await resolveRole(ctx.actor.id, ctx.projectId);
  if (!roleAllows(role, action)) throw forbidden();
  return role as ProjectRole;
}
