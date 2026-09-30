import type { Prisma } from '@prisma/client';
import type { OperationContext } from './context';
import { publish } from './publish';
import { toDataRow, toFieldDefinition } from './records';

/** Above this many cells a full snapshot keeps the field list and the first 1000 rows. */
const SNAPSHOT_SIZE_THRESHOLD = 100_000;
const SNAPSHOT_TRUNCATED_ROWS = 1000;
/** History keeps the latest entries per project. */
const HISTORY_LIMIT = 100;

type Tx = Prisma.TransactionClient;

interface FullSnapshot {
  fields?: unknown[];
  data?: unknown[];
  [key: string]: unknown;
}

function limitSnapshot(snapshot: FullSnapshot): FullSnapshot {
  const fieldsCount = snapshot.fields?.length ?? 0;
  const rowsCount = snapshot.data?.length ?? 0;
  if (fieldsCount * rowsCount <= SNAPSHOT_SIZE_THRESHOLD) return snapshot;
  return {
    ...snapshot,
    data: snapshot.data?.slice(0, SNAPSHOT_TRUNCATED_ROWS) ?? [],
    _truncated: true,
    _originalRowCount: rowsCount,
  };
}

/**
 * Records a history entry inside the operation's transaction, with the snapshot the
 * server itself built, and trims the project's history to the latest entries. `announce`
 * publishes `history-updated`; call it after the transaction commits.
 */
export async function recordHistoryEntry(
  tx: Tx,
  ctx: OperationContext,
  entry: { actionType: string; actionLabel: string; snapshot: FullSnapshot },
): Promise<{ id: string; announce: () => void }> {
  const { id } = await tx.historyEntry.create({
    data: {
      projectId: ctx.projectId,
      userId: ctx.actor.id,
      actionType: entry.actionType,
      actionLabel: entry.actionLabel,
      snapshot: limitSnapshot(entry.snapshot) as Prisma.InputJsonValue,
    },
    select: { id: true },
  });
  const stale = await tx.historyEntry.findMany({
    where: { projectId: ctx.projectId },
    orderBy: { timestamp: 'desc' },
    skip: HISTORY_LIMIT,
    select: { id: true },
  });
  if (stale.length > 0) await tx.historyEntry.deleteMany({ where: { id: { in: stale.map((e) => e.id) } } });
  return { id, announce: () => publish(ctx, 'history-updated', { id }) };
}

/** `recordHistoryEntry` for callers that only need to announce it. */
export async function recordHistory(
  tx: Tx,
  ctx: OperationContext,
  entry: { actionType: string; actionLabel: string; snapshot: FullSnapshot },
): Promise<() => void> {
  return (await recordHistoryEntry(tx, ctx, entry)).announce;
}

/**
 * The project's fields and rows as a `full_snapshot`, from which the project can be rolled
 * back. Above the size threshold only the first rows are kept, marked as truncated.
 */
export async function fullSnapshot(tx: Tx, projectId: string): Promise<FullSnapshot> {
  const fields = await tx.field.findMany({ where: { projectId }, orderBy: { order: 'asc' } });
  const rowCount = await tx.row.count({ where: { projectId } });
  const truncated = fields.length * rowCount > SNAPSHOT_SIZE_THRESHOLD;
  const rows = await tx.row.findMany({
    where: { projectId },
    orderBy: { order: 'asc' },
    ...(truncated ? { take: SNAPSHOT_TRUNCATED_ROWS } : {}),
    select: { id: true, cells: { select: { fieldId: true, value: true, metadata: true } } },
  });
  return {
    type: 'full_snapshot',
    fields: fields.map(toFieldDefinition),
    data: rows.map((r) => toDataRow(r.id, r.cells)),
    ...(truncated ? { _truncated: true, _originalRowCount: rowCount } : {}),
  };
}
