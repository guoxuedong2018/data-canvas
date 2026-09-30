import { ContentField, ContentRow, type ImportRequest, type RestoreResponse } from '@/lib/contracts/imports';
import prisma from '@/lib/prisma';
import { invalidateProjectCache } from '@/lib/projectCache';
import type { Prisma } from '@prisma/client';
import { z } from 'zod';
import { authorize } from './authorize';
import { applyContent, assertContentIds, newFieldData } from './content';
import type { OperationContext } from './context';
import { foreignReference, invalid, notFound } from './errors';
import { updateViews } from './fields';
import { fullSnapshot, recordHistory } from './history';
import { lockProject } from './projectLock';
import { publish } from './publish';
import { toFieldDefinition } from './records';
import { serializeCellValue } from './values';

type Tx = Prisma.TransactionClient;

const LONG_TRANSACTION = { maxWait: 30_000, timeout: 120_000 };

/**
 * Replaces the project's fields and rows with an import the client parsed. The project as
 * it was is kept as a `full_snapshot` history entry, from which the import can be rolled
 * back. Rows and fields whose ids the import keeps are updated in place.
 */
export async function importProject(
  ctx: OperationContext,
  input: ImportRequest,
): Promise<{ rowCount: number; fieldCount: number }> {
  await authorize(ctx, 'import.replace');
  await assertContentIds(ctx.projectId, input.fields, input.rows);

  const announceHistory = await prisma.$transaction(async (tx) => {
    await lockProject(tx, ctx.projectId);
    const announce = await recordHistory(tx, ctx, {
      actionType: 'batch_update',
      actionLabel: `导入数据: ${input.rows.length} 行, ${input.fields.length} 列`,
      snapshot: await fullSnapshot(tx, ctx.projectId),
    });
    await applyContent(tx, ctx.projectId, input);
    return announce;
  }, LONG_TRANSACTION);

  invalidateProjectCache(ctx.projectId);
  publish(ctx, 'data-imported', { rowCount: input.rows.length });
  announceHistory();
  return { rowCount: input.rows.length, fieldCount: input.fields.length };
}

const FullSnapshot = z.object({
  fields: z.array(ContentField),
  data: z.array(ContentRow),
  _truncated: z.boolean().optional(),
});

const DeletedRows = z.union([
  z.object({ rowId: z.string(), rowData: ContentRow, rowIndex: z.number().int().optional() }),
  z.object({
    rowIds: z.array(z.string()),
    rowsData: z.array(ContentRow),
    rowIndices: z.array(z.number().int()).optional(),
  }),
]);

const DeletedField = z.object({
  field: ContentField,
  columnData: z.array(z.object({ rowId: z.string(), value: z.unknown().optional() })).optional(),
});

/** Puts deleted rows back at their positions; rows that exist again are left alone. */
async function recoverRows(tx: Tx, projectId: string, deleted: z.infer<typeof DeletedRows>): Promise<void> {
  const items =
    'rowId' in deleted
      ? [{ row: deleted.rowData, index: deleted.rowIndex }]
      : deleted.rowsData.map((row, i) => ({ row, index: deleted.rowIndices?.[i] }));
  const existing = await tx.row.findMany({
    where: { projectId },
    orderBy: { order: 'asc' },
    select: { id: true, order: true },
  });
  const present = new Set(existing.map((r) => r.id));
  const taken = new Set(
    (await tx.row.findMany({ where: { id: { in: items.map((i) => i.row.id) } }, select: { id: true } })).map(
      (r) => r.id,
    ),
  );
  const missing = items
    .filter((i) => !present.has(i.row.id) && !taken.has(i.row.id))
    .map((i, n) => ({ ...i, index: i.index ?? existing.length + n }))
    .sort((a, b) => a.index - b.index);
  if (missing.length === 0) return;

  const order = existing.map((r) => r.id);
  for (const m of missing) order.splice(Math.min(m.index, order.length), 0, m.row.id);
  const position = new Map(order.map((id, i) => [id, i]));
  const moved = existing.filter((r) => position.get(r.id) !== r.order);
  if (moved.length > 0) {
    await tx.$executeRaw`
      UPDATE "Row" AS r SET "order" = u.ord
      FROM unnest(${moved.map((m) => m.id)}::text[], ${moved.map((m) => position.get(m.id) as number)}::int[]) AS u(id, ord)
      WHERE r.id = u.id`;
  }
  await tx.row.createMany({
    data: missing.map((m) => ({ id: m.row.id, projectId, order: position.get(m.row.id) as number })),
  });
  const fieldIds = (await tx.field.findMany({ where: { projectId }, select: { id: true } })).map((f) => f.id);
  const cells = missing.flatMap(({ row }) =>
    fieldIds.flatMap((fieldId) =>
      row[fieldId] === undefined ? [] : [{ rowId: row.id, fieldId, value: serializeCellValue(row[fieldId]) }],
    ),
  );
  if (cells.length > 0) await tx.cellData.createMany({ data: cells, skipDuplicates: true });
}

/** Brings a deleted field back at the end, visible in every view, with its column's values. */
async function recoverField(tx: Tx, projectId: string, deleted: z.infer<typeof DeletedField>): Promise<void> {
  const { field } = deleted;
  const existing = await tx.field.findUnique({ where: { id: field.id }, select: { projectId: true } });
  if (existing && existing.projectId !== projectId) throw foreignReference([field.id]);
  if (!existing) {
    const last = await tx.field.findFirst({
      where: { projectId },
      orderBy: { order: 'desc' },
      select: { order: true },
    });
    await tx.field.create({ data: newFieldData(field, projectId, (last?.order ?? -1) + 1) });
    await updateViews(tx, projectId, field.id, true);
  }
  const values = (deleted.columnData ?? []).filter((c) => c.value !== undefined);
  const rows = new Set(
    (await tx.row.findMany({ where: { projectId, id: { in: values.map((c) => c.rowId) } }, select: { id: true } })).map(
      (r) => r.id,
    ),
  );
  for (const c of values.filter((v) => rows.has(v.rowId))) {
    const value = serializeCellValue(c.value);
    await tx.cellData.upsert({
      where: { rowId_fieldId: { rowId: c.rowId, fieldId: field.id } },
      update: { value, version: { increment: 1 } },
      create: { rowId: c.rowId, fieldId: field.id, value, version: 1 },
    });
  }
}

/**
 * Restores a history entry on the server: a full snapshot rolls the project back to it
 * (row by row, see `applyContent`); a deleted row or field entry brings them back. A
 * truncated snapshot is refused, since rolling back to it would delete the rows it lacks.
 */
export async function restoreHistory(ctx: OperationContext, entryId: string): Promise<RestoreResponse['kind']> {
  await authorize(ctx, 'history.restore');
  const entry = await prisma.historyEntry.findFirst({
    where: { id: entryId, projectId: ctx.projectId },
    select: { actionLabel: true, snapshot: true },
  });
  if (!entry) throw notFound('History entry not found');
  const snapshot = (entry.snapshot ?? {}) as { type?: string; actionType?: string; affectedData?: unknown };
  const type = snapshot.type ?? 'full_snapshot';

  let apply: (tx: Tx) => Promise<void>;
  let kind: RestoreResponse['kind'];
  if (type === 'full_snapshot') {
    const parsed = FullSnapshot.safeParse(snapshot);
    if (!parsed.success) throw invalid('此快照格式不完整，无法回滚');
    if (parsed.data._truncated) throw invalid('此快照已被截断，回滚会删除快照之外的行，不能回滚');
    await assertContentIds(ctx.projectId, parsed.data.fields, parsed.data.data);
    kind = 'rollback';
    apply = async (tx) => {
      await applyContent(tx, ctx.projectId, { fields: parsed.data.fields, rows: parsed.data.data });
    };
  } else if (type === 'affected_data' && snapshot.actionType === 'delete_row') {
    const parsed = DeletedRows.safeParse(snapshot.affectedData);
    if (!parsed.success) throw invalid('此快照不支持找回（数据格式不完整）');
    kind = 'recover';
    apply = (tx) => recoverRows(tx, ctx.projectId, parsed.data);
  } else if (type === 'affected_data' && snapshot.actionType === 'delete_field') {
    const parsed = DeletedField.safeParse(snapshot.affectedData);
    if (!parsed.success) throw invalid('此快照不支持找回（数据格式不完整）');
    kind = 'recover';
    apply = (tx) => recoverField(tx, ctx.projectId, parsed.data);
  } else {
    throw invalid('此记录仅供查看，不包含可恢复的数据');
  }

  const announceHistory = await prisma.$transaction(async (tx) => {
    await lockProject(tx, ctx.projectId);
    const fields = await tx.field.findMany({ where: { projectId: ctx.projectId }, orderBy: { order: 'asc' } });
    const announce = await recordHistory(tx, ctx, {
      actionType: 'batch_update',
      actionLabel: `${kind === 'rollback' ? '回滚' : '找回'}至: ${entry.actionLabel}`,
      snapshot: { type: 'fields_only', fields: fields.map(toFieldDefinition) },
    });
    await apply(tx);
    return announce;
  }, LONG_TRANSACTION);

  invalidateProjectCache(ctx.projectId);
  publish(ctx, 'data-imported', { restoredFrom: entryId });
  announceHistory();
  return kind;
}
