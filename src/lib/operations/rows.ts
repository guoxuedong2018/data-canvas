import { cellLockedFor } from '@/lib/contracts/permissions';
import type { NewRow } from '@/lib/contracts/rows';
import prisma from '@/lib/prisma';
import { invalidateProjectCache } from '@/lib/projectCache';
import type { Prisma } from '@prisma/client';
import { authorize } from './authorize';
import type { OperationContext } from './context';
import { OperationError, foreignReference, invalid } from './errors';
import { recordHistory } from './history';
import { lockProject } from './projectLock';
import { publish } from './publish';
import { toDataRow, toFieldDefinition } from './records';
import { serializeCellValue } from './values';

type Tx = Prisma.TransactionClient;

/**
 * The order of the first of `count` new rows. After `afterRowId` (a row of this project),
 * the rows below move down when there is no room; otherwise at the end.
 */
async function insertionOrder(tx: Tx, projectId: string, afterRowId: string | null, count: number): Promise<number> {
  const after = afterRowId
    ? await tx.row.findFirst({ where: { id: afterRowId, projectId }, select: { order: true } })
    : null;
  if (!after) {
    const last = await tx.row.findFirst({ where: { projectId }, orderBy: { order: 'desc' }, select: { order: true } });
    return (last?.order ?? -1) + 1;
  }
  const next = await tx.row.findFirst({
    where: { projectId, order: { gt: after.order } },
    orderBy: { order: 'asc' },
    select: { order: true },
  });
  if (next && next.order <= after.order + count) {
    await tx.row.updateMany({
      where: { projectId, order: { gt: after.order } },
      data: { order: { increment: count } },
    });
  }
  return after.order + 1;
}

export interface InsertRowsResult {
  /** Created rows, in request order. */
  rowIds: string[];
  /** Requested ids that already existed in the project. */
  skipped: string[];
}

/**
 * Inserts rows with their initial cell values (version 1). A requested id that already
 * exists in the project is skipped, so a repeated request is harmless; one that exists
 * in another project is refused. Cells of fields that no longer exist are dropped.
 */
export async function insertRows(
  ctx: OperationContext,
  input: { rows: NewRow[]; afterRowId?: string | null },
): Promise<InsertRowsResult> {
  await authorize(ctx, 'row.insert');

  const requested = input.rows.flatMap((r) => (r.id ? [r.id] : []));
  if (new Set(requested).size !== requested.length) throw invalid('Duplicate row ids');
  const existing = requested.length
    ? await prisma.row.findMany({ where: { id: { in: requested } }, select: { id: true, projectId: true } })
    : [];
  const foreignRows = existing.filter((r) => r.projectId !== ctx.projectId);
  if (foreignRows.length > 0) throw foreignReference(foreignRows.map((r) => r.id));
  const skipped = new Set(existing.map((r) => r.id));
  const fresh = input.rows.filter((r) => !r.id || !skipped.has(r.id));
  if (fresh.length === 0) return { rowIds: [], skipped: [...skipped] };

  const fieldIds = [...new Set(fresh.flatMap((r) => r.cells?.map((c) => c.fieldId) ?? []))];
  const fields = fieldIds.length
    ? await prisma.field.findMany({ where: { id: { in: fieldIds } }, select: { id: true, projectId: true } })
    : [];
  const foreignFields = fields.filter((f) => f.projectId !== ctx.projectId);
  if (foreignFields.length > 0) throw foreignReference(foreignFields.map((f) => f.id));
  const fieldSet = new Set(fields.map((f) => f.id));

  const rowIds = await prisma.$transaction(
    async (tx) => {
      await lockProject(tx, ctx.projectId);
      const start = await insertionOrder(tx, ctx.projectId, input.afterRowId ?? null, fresh.length);
      // An id inserted meanwhile by a concurrent retry of the same request is skipped too
      const created = await tx.row.createManyAndReturn({
        data: fresh.map((r, i) => ({ ...(r.id ? { id: r.id } : {}), projectId: ctx.projectId, order: start + i })),
        select: { id: true, order: true },
        skipDuplicates: true,
      });
      const idAt = new Map(created.map((r) => [r.order - start, r.id]));
      const cells = fresh.flatMap((r, i) => {
        const rowId = idAt.get(i);
        if (!rowId) return [];
        return (r.cells ?? [])
          .filter((c) => fieldSet.has(c.fieldId))
          .map((c) => ({ rowId, fieldId: c.fieldId, value: serializeCellValue(c.value), version: 1 }));
      });
      if (cells.length > 0) await tx.cellData.createMany({ data: cells, skipDuplicates: true });
      return fresh.flatMap((_, i) => idAt.get(i) ?? []);
    },
    { timeout: Math.max(10_000, fresh.length * 5) },
  );

  const created = new Set(rowIds);
  for (const id of requested) if (!created.has(id)) skipped.add(id);
  if (rowIds.length > 0) {
    invalidateProjectCache(ctx.projectId);
    publish(ctx, 'rows-added', { ids: rowIds });
  }
  return { rowIds, skipped: [...skipped] };
}

/**
 * Deleting a row removes every one of its cells, so it is refused when a persistent lock
 * keeps the actor from writing any of them.
 */
async function assertRowsUnlocked(ctx: OperationContext, rowIds: string[]): Promise<void> {
  const locks = await prisma.cellLock.findMany({
    where: { projectId: ctx.projectId },
    select: { lockType: true, targetId: true, createdBy: true },
  });
  if (!locks.some((l) => l.createdBy !== ctx.actor.id)) return;
  const fields = await prisma.field.findMany({ where: { projectId: ctx.projectId }, select: { id: true } });
  const blocked = rowIds.filter((rowId) => fields.some((f) => cellLockedFor(locks, rowId, f.id, ctx.actor.id)));
  if (blocked.length > 0) throw new OperationError('locked', 'Row is locked', { rows: blocked });
}

export interface DeleteRowsResult {
  deleted: string[];
  /** Requested rows that no longer existed. */
  skipped: number;
}

/**
 * Deletes rows and records a `delete_row` history entry with the rows' values and
 * positions, from which they can be recovered. Rows of another project are refused;
 * rows that no longer exist are skipped.
 */
export async function deleteRows(ctx: OperationContext, rowIds: string[]): Promise<DeleteRowsResult> {
  await authorize(ctx, 'row.delete');
  const ids = [...new Set(rowIds)];
  const rows = await prisma.row.findMany({ where: { id: { in: ids } }, select: { id: true, projectId: true } });
  const foreign = rows.filter((r) => r.projectId !== ctx.projectId);
  if (foreign.length > 0) throw foreignReference(foreign.map((r) => r.id));
  if (rows.length === 0) return { deleted: [], skipped: ids.length };
  await assertRowsUnlocked(
    ctx,
    rows.map((r) => r.id),
  );

  const { deleted, announceHistory } = await prisma.$transaction(
    async (tx) => {
      await lockProject(tx, ctx.projectId);
      const ordered = await tx.row.findMany({
        where: { projectId: ctx.projectId },
        orderBy: { order: 'asc' },
        select: { id: true },
      });
      const indexOf = new Map(ordered.map((r, i) => [r.id, i]));
      const doomed = rows
        .map((r) => r.id)
        .filter((id) => indexOf.has(id))
        .sort((a, b) => (indexOf.get(a) ?? 0) - (indexOf.get(b) ?? 0));
      if (doomed.length === 0) return { deleted: doomed, announceHistory: () => {} };

      const cells = await tx.cellData.findMany({
        where: { rowId: { in: doomed } },
        select: { rowId: true, fieldId: true, value: true, metadata: true },
      });
      const fields = await tx.field.findMany({ where: { projectId: ctx.projectId }, orderBy: { order: 'asc' } });
      const cellsByRow = new Map<string, typeof cells>();
      for (const c of cells) cellsByRow.set(c.rowId, [...(cellsByRow.get(c.rowId) ?? []), c]);
      const rowsData = doomed.map((id) => toDataRow(id, cellsByRow.get(id) ?? []));
      const indices = doomed.map((id) => indexOf.get(id) ?? 0);

      await tx.row.deleteMany({ where: { id: { in: doomed }, projectId: ctx.projectId } });
      const announce = await recordHistory(tx, ctx, {
        actionType: 'delete_row',
        actionLabel: doomed.length === 1 ? '删除行' : `批量删除 ${doomed.length} 行`,
        snapshot: {
          type: 'affected_data',
          actionType: 'delete_row',
          affectedData:
            doomed.length === 1
              ? { rowId: doomed[0], rowData: rowsData[0], rowIndex: indices[0] }
              : { rowIds: doomed, rowsData, rowIndices: indices },
          fields: fields.map(toFieldDefinition),
        },
      });
      return { deleted: doomed, announceHistory: announce };
    },
    { timeout: Math.max(10_000, rows.length * 10) },
  );

  if (deleted.length > 0) {
    invalidateProjectCache(ctx.projectId);
    publish(ctx, 'rows-removed', { ids: deleted });
    announceHistory();
  }
  return { deleted, skipped: ids.length - deleted.length };
}
