import type { ProjectStatus, ProjectStatusResponse, ProjectUpdateRequest } from '@/lib/contracts/projects';
import prisma from '@/lib/prisma';
import { invalidateProjectCache } from '@/lib/projectCache';
import { authorize } from './authorize';
import type { OperationContext } from './context';
import { notFound } from './errors';
import { recordHistory } from './history';
import { publish } from './publish';

/**
 * Marks the project completed or active again, with a `status_changed` history entry.
 * Setting the status it already has changes nothing.
 */
export async function setProjectStatus(ctx: OperationContext, status: ProjectStatus): Promise<ProjectStatusResponse> {
  await authorize(ctx, 'project.status');
  const current = await prisma.project.findUnique({
    where: { id: ctx.projectId },
    select: { status: true, completedAt: true, completedBy: true },
  });
  if (!current) throw notFound('Project not found');
  if (current.status === status) {
    const completed = status === 'completed';
    return {
      status,
      completedAt: completed ? (current.completedAt?.toISOString() ?? null) : null,
      completedBy: completed ? current.completedBy : null,
    };
  }

  const completedAt = status === 'completed' ? new Date() : null;
  const completedBy = status === 'completed' ? ctx.actor.id : null;
  const announceHistory = await prisma.$transaction(async (tx) => {
    await tx.project.update({ where: { id: ctx.projectId }, data: { status, completedAt, completedBy } });
    return recordHistory(tx, ctx, {
      actionType: 'status_changed',
      actionLabel: status === 'completed' ? '项目标记为已完成' : '项目重新激活',
      snapshot: {
        type: 'meta_event',
        from: current.status,
        to: status,
        completedAt: completedAt?.toISOString() ?? null,
        source: 'manual',
      },
    });
  });

  invalidateProjectCache(ctx.projectId);
  const result = { status, completedAt: completedAt?.toISOString() ?? null, completedBy };
  publish(ctx, 'project-updated', { action: 'status-changed', ...result });
  announceHistory();
  return result;
}

/** Renames the project or changes its current view. */
export async function updateProjectMeta(ctx: OperationContext, input: ProjectUpdateRequest) {
  await authorize(ctx, 'project.update');
  const before = await prisma.project.findUnique({
    where: { id: ctx.projectId },
    select: { name: true, currentView: true },
  });
  if (!before) throw notFound('Project not found');
  const updated = await prisma.project.update({
    where: { id: ctx.projectId },
    data: { ...input, updatedAt: new Date() },
    select: { id: true, name: true, currentView: true, updatedAt: true },
  });
  invalidateProjectCache(ctx.projectId);
  if (updated.name !== before.name) publish(ctx, 'project-renamed', { name: updated.name });
  if (updated.currentView !== before.currentView) {
    publish(ctx, 'current-view-changed', { currentView: updated.currentView });
  }
  return { ...updated, updatedAt: updated.updatedAt.toISOString() };
}
