import type { CellConflict, CellWrite, WrittenCell } from '@/lib/contracts/cells';
import { cellLockedFor } from '@/lib/contracts/permissions';
import prisma from '@/lib/prisma';
import { Prisma } from '@prisma/client';
import { authorize } from './authorize';
import type { OperationContext } from './context';
import { OperationError } from './errors';
import { publish } from './publish';
import { serializeCellValue } from './values';

interface CellRef {
  rowId: string;
  fieldId: string;
}

/**
 * Checks that every row and field belongs to the project. Ids that exist in another
 * project are refused; ids that no longer exist anywhere (deleted meanwhile) are
 * returned so the caller can skip them, as the write routes always have.
 */
async function scopeCells<T extends CellRef>(projectId: string, refs: T[]): Promise<{ present: T[]; skipped: number }> {
  const rowIds = [...new Set(refs.map((r) => r.rowId))];
  const fieldIds = [...new Set(refs.map((r) => r.fieldId))];
  const [rows, fields] = await Promise.all([
    prisma.row.findMany({ where: { id: { in: rowIds } }, select: { id: true, projectId: true } }),
    prisma.field.findMany({ where: { id: { in: fieldIds } }, select: { id: true, projectId: true } }),
  ]);
  const foreign = [...rows, ...fields].filter((x) => x.projectId !== projectId);
  if (foreign.length > 0) {
    throw new OperationError('foreign_reference', 'rowId or fieldId does not belong to this project', {
      ids: foreign.map((x) => x.id),
    });
  }
  const rowSet = new Set(rows.map((r) => r.id));
  const fieldSet = new Set(fields.map((f) => f.id));
  const present = refs.filter((r) => rowSet.has(r.rowId) && fieldSet.has(r.fieldId));
  return { present, skipped: refs.length - present.length };
}

/** Refuses the whole operation if a persistent lock covers any of the cells for this actor. */
async function assertUnlocked(ctx: OperationContext, refs: CellRef[]): Promise<void> {
  if (refs.length === 0) return;
  const locks = await prisma.cellLock.findMany({
    where: { projectId: ctx.projectId },
    select: { lockType: true, targetId: true, createdBy: true },
  });
  if (locks.length === 0) return;
  const blocked = refs.filter((r) => cellLockedFor(locks, r.rowId, r.fieldId, ctx.actor.id));
  if (blocked.length > 0) {
    throw new OperationError('locked', 'Cell is locked', {
      cells: blocked.map(({ rowId, fieldId }) => ({ rowId, fieldId })),
    });
  }
}

export interface WriteCellsOptions {
  /**
   * Put the written values into the event (`changes`) so open clients apply them. Writes
   * that nobody on the page typed (AI, Python, workflows) need it; edits made in the app
   * leave it off until the client drops its own echo by opId (phase C of 02).
   */
  announceValues?: boolean;
}

export interface WriteCellsResult {
  cells: WrittenCell[];
  skipped: number;
}

/**
 * Writes cell values. Every write increments the cell's version. With `expectedVersion`
 * the write happens only if the cell is still at that version (0: the cell does not exist
 * yet); otherwise the whole operation is refused with the current values. Without it the
 * write always succeeds (API v1, offline replay). All cells commit together or not at all.
 */
export async function writeCells(
  ctx: OperationContext,
  writes: CellWrite[],
  opts: WriteCellsOptions = {},
): Promise<WriteCellsResult> {
  await authorize(ctx, 'cell.write');
  try {
    return await writeScopedCells(ctx, writes, opts);
  } catch (e) {
    // A row or field deleted between the ownership check and the write: check again once
    if (!isMissingReference(e)) throw e;
    return await writeScopedCells(ctx, writes, opts);
  }
}

const isMissingReference = (e: unknown) =>
  e instanceof Prisma.PrismaClientKnownRequestError && (e.code === 'P2003' || e.code === 'P2025');

async function writeScopedCells(
  ctx: OperationContext,
  writes: CellWrite[],
  opts: WriteCellsOptions,
): Promise<WriteCellsResult> {
  const { present, skipped } = await scopeCells(ctx.projectId, writes);
  await assertUnlocked(ctx, present);
  if (present.length === 0) return { cells: [], skipped };

  const cells = await prisma.$transaction(
    async (tx) => {
      const written: WrittenCell[] = [];
      const conflicts: CellConflict[] = [];
      for (const w of present) {
        const where = { rowId_fieldId: { rowId: w.rowId, fieldId: w.fieldId } };
        const value = serializeCellValue(w.value);
        const select = { rowId: true, fieldId: true, value: true, version: true } as const;
        if (w.expectedVersion === undefined) {
          written.push(
            await tx.cellData.upsert({
              where,
              update: { value, version: { increment: 1 } },
              create: { rowId: w.rowId, fieldId: w.fieldId, value, version: 1 },
              select,
            }),
          );
          continue;
        }
        let ok = false;
        if (w.expectedVersion === 0) {
          // ON CONFLICT DO NOTHING: a unique violation would abort the whole transaction
          const { count } = await tx.cellData.createMany({
            data: [{ rowId: w.rowId, fieldId: w.fieldId, value, version: 1 }],
            skipDuplicates: true,
          });
          if (count === 1) {
            written.push(await tx.cellData.findUniqueOrThrow({ where, select }));
            ok = true;
          }
        } else {
          const { count } = await tx.cellData.updateMany({
            where: { rowId: w.rowId, fieldId: w.fieldId, version: w.expectedVersion },
            data: { value, version: { increment: 1 } },
          });
          if (count === 1) {
            written.push(await tx.cellData.findUniqueOrThrow({ where, select }));
            ok = true;
          }
        }
        if (!ok) {
          const current = await tx.cellData.findUnique({
            where,
            select: { value: true, version: true, updatedAt: true },
          });
          conflicts.push({
            rowId: w.rowId,
            fieldId: w.fieldId,
            currentValue: current?.value ?? '',
            currentVersion: current?.version ?? 0,
            updatedAt: current?.updatedAt.toISOString() ?? null,
          });
        }
      }
      if (conflicts.length > 0) {
        throw new OperationError('version_conflict', 'The cell was changed by someone else', { conflicts });
      }
      return written;
    },
    { timeout: Math.max(10_000, present.length * 20) },
  );

  prisma.project.update({ where: { id: ctx.projectId }, data: { updatedAt: new Date() } }).catch(() => {});

  const keys = cells.map(({ rowId, fieldId, version }) => ({ rowId, fieldId, version }));
  if (opts.announceValues) {
    publish(ctx, 'cells-batch-updated', { count: cells.length, updates: keys, changes: cells });
  } else if (writes.length === 1) {
    publish(ctx, 'cell-updated', keys[0] ?? {});
  } else {
    publish(ctx, 'cells-batch-updated', { count: cells.length, updates: keys.slice(0, 100) });
  }
  return { cells, skipped };
}

/**
 * Replaces a cell's metadata (Markdown highlights and the like). Same role, ownership and
 * lock rules as a value write; the version is left alone, since metadata never conflicts
 * with the value.
 */
export async function writeCellMetadata(
  ctx: OperationContext,
  input: { rowId: string; fieldId: string; metadata: Record<string, unknown> },
): Promise<{ skipped: boolean; metadata: Record<string, unknown> }> {
  await authorize(ctx, 'cell.write');
  const { present } = await scopeCells(ctx.projectId, [input]);
  if (present.length === 0) return { skipped: true, metadata: input.metadata };
  await assertUnlocked(ctx, present);
  const metadata = input.metadata as Prisma.InputJsonValue;
  await prisma.cellData.upsert({
    where: { rowId_fieldId: { rowId: input.rowId, fieldId: input.fieldId } },
    update: { metadata },
    create: { rowId: input.rowId, fieldId: input.fieldId, value: '', metadata },
  });
  publish(ctx, 'cell-metadata-updated', { rowId: input.rowId, fieldId: input.fieldId, metadata: input.metadata });
  return { skipped: false, metadata: input.metadata };
}

/** Reads a cell's metadata for a project member. */
export async function readCellMetadata(ctx: OperationContext, ref: CellRef): Promise<Record<string, unknown> | null> {
  await authorize(ctx, 'project.read');
  const { present } = await scopeCells(ctx.projectId, [ref]);
  if (present.length === 0) return null;
  const cell = await prisma.cellData.findUnique({
    where: { rowId_fieldId: { rowId: ref.rowId, fieldId: ref.fieldId } },
    select: { metadata: true },
  });
  return (cell?.metadata as Record<string, unknown> | null) ?? null;
}
