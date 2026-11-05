import prisma from '@/lib/prisma';
import { invalidateProjectCache } from '@/lib/projectCache';
import { authorize } from './authorize';
import type { OperationContext } from './context';
import { foreignReference, notFound } from './errors';
import { publish } from './publish';

/** Sets which fields a view shows. Fields of another project are refused. */
export async function updateViewFields(ctx: OperationContext, viewId: string, visibleFields: string[]) {
  await authorize(ctx, 'view.update');
  const view = await prisma.view.findUnique({ where: { id: viewId } });
  if (!view) throw notFound('View not found');
  if (view.projectId !== ctx.projectId) throw foreignReference([viewId]);
  const foreign = await prisma.field.findMany({
    where: { id: { in: visibleFields }, NOT: { projectId: ctx.projectId } },
    select: { id: true },
  });
  if (foreign.length > 0) throw foreignReference(foreign.map((f) => f.id));

  const updated = await prisma.view.update({ where: { id: viewId }, data: { visibleFields } });
  invalidateProjectCache(ctx.projectId);
  const before = (view.visibleFields ?? []) as string[];
  publish(ctx, 'view-updated', {
    viewId,
    added: visibleFields.filter((id) => !before.includes(id)),
    removed: before.filter((id) => !visibleFields.includes(id)),
  });
  return updated;
}
