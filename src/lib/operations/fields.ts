import { getDefaultComponentType, normalizeFieldType } from '@/entities/field-types';
import type { FieldAddRequest, FieldUpdateRequest } from '@/lib/contracts/fields';
import { cellLockedFor } from '@/lib/contracts/permissions';
import prisma from '@/lib/prisma';
import { invalidateProjectCache } from '@/lib/projectCache';
import type { Prisma } from '@prisma/client';
import { authorize } from './authorize';
import type { OperationContext } from './context';
import { OperationError, foreignReference, notFound } from './errors';
import { recordHistory } from './history';
import { lockProject } from './projectLock';
import { publish } from './publish';
import { toFieldDefinition } from './records';

type Tx = Prisma.TransactionClient;

type FieldProperties = Omit<FieldUpdateRequest, 'fieldId'>;

/** The columns a set of field properties writes; properties left out stay as they are. */
export function fieldData(p: FieldProperties): Prisma.FieldUpdateManyMutationInput {
  const data: Prisma.FieldUpdateManyMutationInput = {};
  if (p.name !== undefined) data.name = p.name;
  if (p.type !== undefined) data.type = p.type;
  if (p.componentType !== undefined) data.componentType = p.componentType;
  if (p.width !== undefined) data.width = p.width;
  if (p.config !== undefined) data.config = (p.config ?? null) as Prisma.InputJsonValue;
  if (p.isPinned !== undefined) data.isPinned = p.isPinned;
  if (p.layout?.x !== undefined) data.layoutX = p.layout.x;
  if (p.layout?.y !== undefined) data.layoutY = p.layout.y;
  if (p.layout?.w !== undefined) data.layoutW = p.layout.w;
  if (p.layout?.h !== undefined) data.layoutH = p.layout.h;
  return data;
}

/** Adds or removes the field in every view's visible fields. */
export async function updateViews(tx: Tx, projectId: string, fieldId: string, visible: boolean): Promise<void> {
  const views = await tx.view.findMany({ where: { projectId }, select: { id: true, visibleFields: true } });
  for (const view of views) {
    const ids = (view.visibleFields ?? []) as string[];
    if (ids.includes(fieldId) === visible) continue;
    const next = visible ? [...ids, fieldId] : ids.filter((id) => id !== fieldId);
    await tx.view.update({ where: { id: view.id }, data: { visibleFields: next } });
  }
}

/** A field of this project; one of another project is refused. */
async function projectField(ctx: OperationContext, fieldId: string) {
  const field = await prisma.field.findUnique({ where: { id: fieldId } });
  if (!field) throw notFound('Field not found');
  if (field.projectId !== ctx.projectId) throw foreignReference([fieldId]);
  return field;
}

/**
 * Adds a field at the end, visible in every view, with an empty cell (version 1) in every
 * row. A requested id that already exists in the project is skipped (a repeated request).
 */
export async function addField(
  ctx: OperationContext,
  input: FieldAddRequest,
): Promise<{ fieldId: string; skipped: boolean }> {
  await authorize(ctx, 'field.add');
  if (input.fieldId) {
    const existing = await prisma.field.findUnique({ where: { id: input.fieldId }, select: { projectId: true } });
    if (existing && existing.projectId !== ctx.projectId) throw foreignReference([input.fieldId]);
    if (existing) return { fieldId: input.fieldId, skipped: true };
  }

  const fieldId = await prisma.$transaction(
    async (tx) => {
      await lockProject(tx, ctx.projectId);
      const last = await tx.field.findFirst({
        where: { projectId: ctx.projectId },
        orderBy: { order: 'desc' },
        select: { order: true },
      });
      const normalizedType = normalizeFieldType(input.type);
      const { id } = await tx.field.create({
        data: {
          ...(input.fieldId ? { id: input.fieldId } : {}),
          project: { connect: { id: ctx.projectId } },
          name: input.name,
          type: normalizedType,
          componentType: input.componentType ?? getDefaultComponentType(normalizedType),
          width: input.width || 200,
          config: (input.config ?? undefined) as Prisma.InputJsonValue | undefined,
          layoutX: input.layout?.x ?? 0,
          layoutY: input.layout?.y ?? 0,
          layoutW: input.layout?.w ?? 4,
          layoutH: input.layout?.h ?? 4,
          isPinned: input.isPinned ?? false,
          order: (last?.order ?? -1) + 1,
        },
        select: { id: true },
      });
      await updateViews(tx, ctx.projectId, id, true);
      const rows = await tx.row.findMany({ where: { projectId: ctx.projectId }, select: { id: true } });
      if (rows.length > 0) {
        await tx.cellData.createMany({
          data: rows.map((r) => ({ rowId: r.id, fieldId: id, value: '', version: 1 })),
          skipDuplicates: true,
        });
      }
      return id;
    },
    { timeout: 30_000 },
  );

  invalidateProjectCache(ctx.projectId);
  publish(ctx, 'fields-added', { ids: [fieldId] });
  return { fieldId, skipped: false };
}

/** Changes a field's name, type, width, configuration, layout or pin. */
export async function updateField(ctx: OperationContext, input: FieldUpdateRequest): Promise<void> {
  await authorize(ctx, 'field.update');
  const { fieldId, ...properties } = input;
  await projectField(ctx, fieldId);
  const { count } = await prisma.field.updateMany({
    where: { id: fieldId, projectId: ctx.projectId },
    data: fieldData(properties),
  });
  if (count === 0) throw notFound('Field not found');
  await prisma.project.update({ where: { id: ctx.projectId }, data: { updatedAt: new Date() } });
  invalidateProjectCache(ctx.projectId);
  publish(ctx, 'field-updated', { fieldId });
}

/**
 * Deletes a field with its cells and records a `delete_field` history entry with the
 * column's values, from which it can be recovered. Deleting a column writes every one of
 * its cells, so it is refused when a persistent lock keeps the actor from any of them.
 */
export async function deleteField(ctx: OperationContext, fieldId: string): Promise<void> {
  await authorize(ctx, 'field.delete');
  const field = await projectField(ctx, fieldId);

  const locks = await prisma.cellLock.findMany({
    where: { projectId: ctx.projectId },
    select: { lockType: true, targetId: true, createdBy: true },
  });
  if (locks.some((l) => l.createdBy !== ctx.actor.id)) {
    const rows = await prisma.row.findMany({ where: { projectId: ctx.projectId }, select: { id: true } });
    const blocked = rows.filter((r) => cellLockedFor(locks, r.id, fieldId, ctx.actor.id));
    if (blocked.length > 0) {
      throw new OperationError('locked', 'Field is locked', {
        cells: blocked.map((r) => ({ rowId: r.id, fieldId })),
      });
    }
  }

  const announceHistory = await prisma.$transaction(
    async (tx) => {
      await lockProject(tx, ctx.projectId);
      const rows = await tx.row.findMany({
        where: { projectId: ctx.projectId },
        orderBy: { order: 'asc' },
        select: { id: true, cells: { where: { fieldId }, select: { value: true } } },
      });
      const columnData = rows.map((r) => (r.cells[0] ? { rowId: r.id, value: r.cells[0].value } : { rowId: r.id }));
      // Cells go with the field (onDelete: Cascade)
      const { count } = await tx.field.deleteMany({ where: { id: fieldId, projectId: ctx.projectId } });
      if (count === 0) throw notFound('Field not found');
      await updateViews(tx, ctx.projectId, fieldId, false);
      const fields = await tx.field.findMany({ where: { projectId: ctx.projectId }, orderBy: { order: 'asc' } });
      return recordHistory(tx, ctx, {
        actionType: 'delete_field',
        actionLabel: `删除字段: ${field.name}`,
        snapshot: {
          type: 'affected_data',
          actionType: 'delete_field',
          affectedData: { field: toFieldDefinition(field), columnData },
          fields: fields.map(toFieldDefinition),
        },
      });
    },
    { timeout: 30_000 },
  );

  invalidateProjectCache(ctx.projectId);
  publish(ctx, 'fields-removed', { ids: [fieldId] });
  announceHistory();
}

/**
 * Puts the listed fields first, in the given order; fields the list leaves out keep their
 * relative order after them. Fields of another project are refused; missing ones skipped.
 */
export async function reorderFields(ctx: OperationContext, fieldIds: string[]): Promise<string[]> {
  await authorize(ctx, 'field.reorder');
  const foreign = await prisma.field.findMany({
    where: { id: { in: fieldIds }, NOT: { projectId: ctx.projectId } },
    select: { id: true },
  });
  if (foreign.length > 0) throw foreignReference(foreign.map((f) => f.id));

  const order = await prisma.$transaction(async (tx) => {
    await lockProject(tx, ctx.projectId);
    const fields = await tx.field.findMany({
      where: { projectId: ctx.projectId },
      orderBy: { order: 'asc' },
      select: { id: true, order: true },
    });
    const known = new Set(fields.map((f) => f.id));
    const listed = [...new Set(fieldIds)].filter((id) => known.has(id));
    const listedSet = new Set(listed);
    const next = [...listed, ...fields.map((f) => f.id).filter((id) => !listedSet.has(id))];
    const current = new Map(fields.map((f) => [f.id, f.order]));
    for (const [i, id] of next.entries()) {
      if (current.get(id) !== i) await tx.field.update({ where: { id }, data: { order: i } });
    }
    return next;
  });

  invalidateProjectCache(ctx.projectId);
  publish(ctx, 'fields-reordered', { fieldIds: order });
  return order;
}
