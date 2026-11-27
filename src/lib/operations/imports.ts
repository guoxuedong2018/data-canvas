import { randomUUID } from 'node:crypto';
import { ContentField, ContentRow, type ImportRequest, type RestoreResponse } from '@/lib/contracts/imports';
import { cellLockedFor } from '@/lib/contracts/permissions';
import prisma from '@/lib/prisma';
import { invalidateProjectCache } from '@/lib/projectCache';
import type { Prisma } from '@prisma/client';
import { z } from 'zod';
import { authorize } from './authorize';
import {
  type CellValue,
  type ContentChanges,
  applyContent,
  assertContentIds,
  createCells,
  newFieldData,
  writeCellValues,
} from './content';
import type { OperationContext } from './context';
import { OperationError, foreignReference, invalid, notFound } from './errors';
import { updateViews } from './fields';
import { fullSnapshot, recordHistory, recordHistoryEntry } from './history';
import { lockProject } from './projectLock';
import { publish } from './publish';
import { toFieldDefinition } from './records';
import { serializeCellValue } from './values';

type Tx = Prisma.TransactionClient;

const LONG_TRANSACTION = { maxWait: 30_000, timeout: 120_000 };

export interface ImportOptions {
  /** History label; the Build view's import label by default. */
  label?: string;
  /** Also clear every view's sort and filter (API v1 replace). */
  resetViewFilters?: boolean;
}

/**
 * Replaces the project's fields and rows with an import (parsed by the client, or by the
 * API v1 service). The project as it was is kept as a `full_snapshot` history entry, from
 * which the import can be rolled back. Rows and fields whose ids the import keeps are
 * updated in place. Only owners may replace, and an owner's import overrides persistent
 * locks, so no lock is checked here (DESIGN: imports and persistent locks).
 */
export async function importProject(
  ctx: OperationContext,
  input: ImportRequest,
  opts: ImportOptions = {},
): Promise<ContentChanges & { rowCount: number; fieldCount: number; historyEntryId: string }> {
  await authorize(ctx, 'import.replace');
  await assertContentIds(ctx.projectId, input.fields, input.rows);

  const { changes, history } = await prisma.$transaction(async (tx) => {
    await lockProject(tx, ctx.projectId);
    const history = await recordHistoryEntry(tx, ctx, {
      actionType: 'batch_update',
      actionLabel: opts.label ?? `导入数据: ${input.rows.length} 行, ${input.fields.length} 列`,
      snapshot: await fullSnapshot(tx, ctx.projectId),
    });
    const changes = await applyContent(tx, ctx.projectId, input, { resetViewFilters: opts.resetViewFilters });
    return { changes, history };
  }, LONG_TRANSACTION);

  invalidateProjectCache(ctx.projectId);
  publish(ctx, 'data-imported', { rowCount: input.rows.length });
  history.announce();
  return {
    ...changes,
    rowCount: input.rows.length,
    fieldCount: input.fields.length,
    historyEntryId: history.id,
  };
}

/**
 * Refuses the import when a persistent lock keeps the actor from a cell whose value it
 * changes (a missing cell counts as empty). Cells the import leaves as they are, such as
 * the key columns of matched rows, are not checked.
 */
async function assertUpdatesUnlocked(tx: Tx, ctx: OperationContext, updates: CellValue[]): Promise<void> {
  if (updates.length === 0) return;
  const locks = await tx.cellLock.findMany({
    where: { projectId: ctx.projectId },
    select: { lockType: true, targetId: true, createdBy: true },
  });
  if (!locks.some((l) => l.createdBy !== ctx.actor.id)) return;
  const covered = updates.filter((c) => cellLockedFor(locks, c.rowId, c.fieldId, ctx.actor.id));
  if (covered.length === 0) return;
  const current = await tx.cellData.findMany({
    where: {
      rowId: { in: [...new Set(covered.map((c) => c.rowId))] },
      fieldId: { in: [...new Set(covered.map((c) => c.fieldId))] },
    },
    select: { rowId: true, fieldId: true, value: true },
  });
  const before = new Map(current.map((c) => [`${c.rowId}:${c.fieldId}`, c.value]));
  const blocked = covered.filter((c) => (before.get(`${c.rowId}:${c.fieldId}`) ?? '') !== c.value);
  if (blocked.length > 0) {
    throw new OperationError('locked', 'Cell is locked', {
      cells: blocked.map(({ rowId, fieldId }) => ({ rowId, fieldId })),
    });
  }
}

export interface MergeInput {
  mode: 'append' | 'upsert';
  /** Column names in file order; a column matches the project field of the same name. */
  columns: string[];
  /** Values by column name. */
  rows: Array<Record<string, string>>;
  /** Upsert: a row whose values in these columns equal an existing row's updates it. */
  keyColumns?: string[];
  /** Create a text field for each column the project lacks; otherwise such columns are ignored. */
  createFields: boolean;
  label: string;
}

/**
 * Appends rows, or updates the rows they match and appends the rest (upsert), in one
 * transaction. The project as it was is kept as a history entry. Updated cells whose
 * value changes get version + 1. An owner's import overrides persistent locks; anyone
 * else's is refused whole when it would change a cell someone else has locked.
 */
export async function mergeRows(
  ctx: OperationContext,
  input: MergeInput,
): Promise<{ inserted: number; updated: number; fieldsCreated: string[]; historyEntryId: string }> {
  const role = await authorize(ctx, 'import.append');
  const { projectId } = ctx;

  const { result, history } = await prisma.$transaction(async (tx) => {
    await lockProject(tx, projectId);
    const history = await recordHistoryEntry(tx, ctx, {
      actionType: 'batch_update',
      actionLabel: input.label,
      snapshot: await fullSnapshot(tx, projectId),
    });

    const existing = await tx.field.findMany({
      where: { projectId },
      orderBy: { order: 'asc' },
      select: { id: true, name: true, order: true },
    });
    const idOf = new Map(existing.map((f) => [f.name, f.id]));
    const fieldsCreated = input.createFields ? [...new Set(input.columns.filter((c) => !idOf.has(c)))] : [];
    let order = existing.reduce((max, f) => Math.max(max, f.order), -1);
    for (const name of fieldsCreated) {
      const { id } = await tx.field.create({
        data: { projectId, name, type: 'text', order: ++order },
        select: { id: true },
      });
      idOf.set(name, id);
      await updateViews(tx, projectId, id, true);
    }
    const columns = input.columns.filter((c) => idOf.has(c));
    const valuesOf = (row: Record<string, string>, rowId: string) =>
      columns.map((c) => ({ rowId, fieldId: idOf.get(c) as string, value: row[c] ?? '' }));

    const matchOf = new Map<string, string>();
    const keyIds = (input.keyColumns ?? []).map((k) => idOf.get(k)).filter((id): id is string => !!id);
    const keyOf = (values: Array<string | undefined>) => values.join('\u0000');
    if (input.mode === 'upsert' && keyIds.length > 0) {
      const cells = await tx.cellData.findMany({
        where: { fieldId: { in: keyIds }, row: { projectId } },
        select: { rowId: true, fieldId: true, value: true },
      });
      const byRow = new Map<string, Map<string, string>>();
      for (const c of cells) byRow.set(c.rowId, (byRow.get(c.rowId) ?? new Map()).set(c.fieldId, c.value));
      for (const [rowId, values] of byRow) {
        if (!keyIds.every((id) => values.has(id))) continue;
        const key = keyOf(keyIds.map((id) => values.get(id)));
        if (!matchOf.has(key)) matchOf.set(key, rowId);
      }
    }

    const updates: CellValue[] = [];
    const inserts: Array<Record<string, string>> = [];
    let updated = 0;
    for (const row of input.rows) {
      const matched =
        matchOf.size > 0 ? matchOf.get(keyOf((input.keyColumns ?? []).map((k) => row[k] ?? ''))) : undefined;
      if (matched) {
        updated++;
        updates.push(...valuesOf(row, matched));
      } else {
        inserts.push(row);
      }
    }
    if (role !== 'owner') await assertUpdatesUnlocked(tx, ctx, updates);
    await writeCellValues(tx, updates);

    const last = await tx.row.findFirst({ where: { projectId }, orderBy: { order: 'desc' }, select: { order: true } });
    const start = (last?.order ?? -1) + 1;
    const newRows = inserts.map((row, i) => ({ id: randomUUID(), projectId, order: start + i, row }));
    for (let i = 0; i < newRows.length; i += 5000) {
      await tx.row.createMany({ data: newRows.slice(i, i + 5000).map(({ row: _, ...r }) => r) });
    }
    await createCells(
      tx,
      newRows.flatMap((r) => valuesOf(r.row, r.id)),
    );
    return { result: { inserted: inserts.length, updated, fieldsCreated }, history };
  }, LONG_TRANSACTION);

  invalidateProjectCache(projectId);
  publish(ctx, 'data-imported', { rowCount: input.rows.length });
  history.announce();
  return { ...result, historyEntryId: history.id };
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
