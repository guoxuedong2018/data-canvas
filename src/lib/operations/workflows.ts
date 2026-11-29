import { randomUUID } from 'node:crypto';
import prisma from '@/lib/prisma';
import type { Prisma } from '@prisma/client';
import { writeCells } from './cells';
import { userContext } from './context';

export type WorkflowButtonState = 'idle' | 'queued' | 'running' | 'success' | 'failed';

/**
 * Batch-marks button cells as `queued` inside an existing enqueue transaction while
 * keeping `CellData.version` monotonic.
 */
export async function markWorkflowButtonsQueuedTx(
  tx: Prisma.TransactionClient,
  params: { rowIds: string[]; buttonFieldId: string },
): Promise<void> {
  const { rowIds, buttonFieldId } = params;
  if (rowIds.length === 0) return;
  const cellIds = rowIds.map(() => randomUUID());
  await tx.$executeRaw`
    INSERT INTO "CellData" ("id", "rowId", "fieldId", "value", "version")
    SELECT t.cell_id, t.row_id, ${buttonFieldId}, 'queued', 1
    FROM unnest(${cellIds}::text[], ${rowIds}::text[]) AS t(cell_id, row_id)
    ON CONFLICT ("rowId", "fieldId")
    DO UPDATE SET
      "value" = 'queued',
      "version" = "CellData"."version" + 1,
      "updatedAt" = NOW()
  `;
}

/** Resets `queued` workflow button cells back to `idle` inside an existing transaction. */
export async function resetQueuedWorkflowButtonsTx(
  tx: Prisma.TransactionClient,
  params: { buttonFieldId: string; rowIds: string[] },
): Promise<void> {
  const { buttonFieldId, rowIds } = params;
  if (rowIds.length === 0) return;
  await tx.cellData.updateMany({
    where: { fieldId: buttonFieldId, rowId: { in: rowIds }, value: 'queued' },
    data: { value: 'idle', version: { increment: 1 } },
  });
}

/** Resets `queued` workflow button cells back to `idle`. */
export async function resetQueuedWorkflowButtons(params: { buttonFieldId: string; rowIds: string[] }): Promise<void> {
  const { buttonFieldId, rowIds } = params;
  if (rowIds.length === 0) return;
  await prisma.cellData.updateMany({
    where: { fieldId: buttonFieldId, rowId: { in: rowIds }, value: 'queued' },
    data: { value: 'idle', version: { increment: 1 } },
  });
}

/** Resets active workflow button cells to `idle` before workflow deletion. */
export async function resetWorkflowButtonsToIdle(cells: Array<{ rowId: string; fieldId: string }>): Promise<void> {
  if (cells.length === 0) return;
  await Promise.all(
    cells.map((c) =>
      prisma.cellData.updateMany({
        where: { rowId: c.rowId, fieldId: c.fieldId },
        data: { value: 'idle', version: { increment: 1 } },
      }),
    ),
  );
}

/** Updates a single workflow button cell's lifecycle status with version increment. */
export async function setWorkflowButtonStatus(params: {
  rowId: string;
  buttonFieldId: string;
  status: WorkflowButtonState;
}): Promise<void> {
  const { rowId, buttonFieldId, status } = params;
  await prisma.cellData.upsert({
    where: { rowId_fieldId: { rowId, fieldId: buttonFieldId } },
    update: { value: status, version: { increment: 1 } },
    create: { rowId, fieldId: buttonFieldId, value: status, version: 1 },
  });
}

/**
 * Writes workflow output column values through `writeCells` (enforcing actor role,
 * persistent locks, monotonic cell versions, and event publication), then marks the
 * button cell `success`.
 */
export async function writeWorkflowJobOutputs(params: {
  projectId: string;
  triggeredBy: string | null;
  rowId: string;
  buttonFieldId: string;
  updates: Array<{ fieldId: string; value: string }>;
}): Promise<void> {
  const { projectId, triggeredBy, rowId, buttonFieldId, updates } = params;
  if (updates.length > 0) {
    const actorId =
      triggeredBy ??
      (await prisma.project.findUniqueOrThrow({ where: { id: projectId }, select: { ownerId: true } })).ownerId;
    if (!actorId) throw new Error('Workflow job has no actor');
    const ctx = userContext(actorId, projectId, { source: 'workflow' });
    await writeCells(
      ctx,
      updates.map((u) => ({ rowId, fieldId: u.fieldId, value: u.value })),
      { announceValues: true },
    );
  }
  await setWorkflowButtonStatus({ rowId, buttonFieldId, status: 'success' });
}
