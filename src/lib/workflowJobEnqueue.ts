/**
 * Workflow Job 入队抽象。
 *
 * 单行 (execute-row) 与批量 (batch-execute-row) 共用入口。
 * 路由层负责权限校验 (checkEditPermission)，本函数只做业务校验 + 事务建 job + 推入队列 + 广播。
 *
 * 设计要点：
 * - 一次性 IN 查询识别已有 active job，跳过重复入队
 * - 单事务：批量 createManyAndReturn WorkflowJob + 批量 raw upsert cellData='queued' + bump project
 * - 事务提交后推入队列引擎（BullMQ / 内存）；调度（并发/重试/退避）由队列负责
 * - partial unique index `unique_active_job` 兜底极端竞态（P2002）
 */
import { randomUUID } from 'node:crypto';
import prisma from '@/lib/prisma';
import { Prisma } from '@prisma/client';
import { projectEventBus, broadcastViaWS, createCellBatchUpdatePayload } from '@/lib/serverEvents';
import { getWorkflowQueue } from '@/lib/queue';
import type { ButtonFieldConfig, WorkflowConfig } from '@/types';

export interface EnqueueJobInfo {
  rowId: string;
  jobId: string;
}

export interface EnqueueResult {
  enqueued: EnqueueJobInfo[]; // 成功入队 (rowId, jobId)
  skipped: string[];          // 已有 active job 跳过的 rowIds（业务上正常重复）
  invalid: string[];          // 校验不通过的 rowIds（不属于项目等，永久错误）
  conflict: string[];         // pre-check 与 create 间撞 P2002 的 rowIds（可重试）
  batchId?: string;
}

export interface EnqueueParams {
  projectId: string;
  workflowId: string;
  buttonFieldId: string;
  rowIds: string[];
  source: 'manual' | 'batch';
  triggeredBy: string;
  batchId?: string;
}

export class EnqueueValidationError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message);
    this.name = 'EnqueueValidationError';
  }
}

export async function enqueueWorkflowJobs(params: EnqueueParams): Promise<EnqueueResult> {
  const { projectId, workflowId, buttonFieldId, rowIds, source, triggeredBy, batchId } = params;

  if (rowIds.length === 0) {
    return { enqueued: [], skipped: [], invalid: [], conflict: [], batchId };
  }

  // 1. 并行业务校验：workflow / buttonField / rows 全部属于 projectId
  const uniqueRowIds = Array.from(new Set(rowIds));
  const [workflow, buttonField, validRows] = await Promise.all([
    prisma.workflow.findFirst({ where: { id: workflowId, projectId } }),
    prisma.field.findFirst({ where: { id: buttonFieldId, projectId } }),
    prisma.row.findMany({ where: { id: { in: uniqueRowIds }, projectId }, select: { id: true } }),
  ]);

  if (!workflow) throw new EnqueueValidationError(404, 'Workflow not found');
  if (!buttonField) throw new EnqueueValidationError(404, 'Button field not found');

  const validRowIdSet = new Set(validRows.map((r) => r.id));
  const invalid = uniqueRowIds.filter((id) => !validRowIdSet.has(id));
  const candidateRowIds = uniqueRowIds.filter((id) => validRowIdSet.has(id));

  const fieldConfig = buttonField.config as Record<string, unknown> | null;
  const buttonConfig = fieldConfig?.buttonConfig as ButtonFieldConfig | undefined;
  if (!buttonConfig) throw new EnqueueValidationError(400, 'Button field has no button config');

  if (buttonConfig.workflowId && buttonConfig.workflowId !== workflowId) {
    throw new EnqueueValidationError(400, 'Button workflow does not match the requested workflow');
  }

  const mappingFieldIds = [
    ...buttonConfig.inputMapping.map((m) => m.fieldId),
    ...buttonConfig.outputMapping.map((m) => m.fieldId),
  ];
  if (mappingFieldIds.length > 0) {
    const fieldCount = await prisma.field.count({
      where: { id: { in: mappingFieldIds }, projectId },
    });
    if (fieldCount !== new Set(mappingFieldIds).size) {
      throw new EnqueueValidationError(400, 'Some mapping fields do not belong to this project');
    }
  }

  if (candidateRowIds.length === 0) {
    return { enqueued: [], skipped: [], invalid, conflict: [], batchId };
  }

  // 2. 一次性识别已有 active job 的 rowIds
  const existingActive = await prisma.workflowJob.findMany({
    where: { workflowId, rowId: { in: candidateRowIds }, status: { in: ['pending', 'running'] } },
    select: { rowId: true },
  });
  const skippedSet = new Set(existingActive.map((j) => j.rowId));
  const skipped = candidateRowIds.filter((id) => skippedSet.has(id));
  const targetRowIds = candidateRowIds.filter((id) => !skippedSet.has(id));

  if (targetRowIds.length === 0) {
    return { enqueued: [], skipped, invalid, conflict: [], batchId };
  }

  // 3. 加载目标行 cellData，构造 inputData 快照（{ variableName: value }）
  const allCells = await prisma.cellData.findMany({
    where: { rowId: { in: targetRowIds } },
    select: { rowId: true, fieldId: true, value: true },
  });
  const cellMapByRow = new Map<string, Map<string, string>>();
  for (const c of allCells) {
    let m = cellMapByRow.get(c.rowId);
    if (!m) {
      m = new Map();
      cellMapByRow.set(c.rowId, m);
    }
    m.set(c.fieldId, c.value);
  }

  const wfConfig = workflow.config as unknown as WorkflowConfig;
  const effectiveTimeout = Math.max(wfConfig.timeout || 120, 1);
  const codeSnapshot = wfConfig.code || '';
  const outputMappingSnapshot = buttonConfig.outputMapping as unknown as Prisma.InputJsonValue;

  // 4. 预构造 jobs payload（事务外完成 CPU 工作）
  const jobsPayload = targetRowIds.map((rowId) => {
    const cellMap = cellMapByRow.get(rowId) ?? new Map<string, string>();
    const inputData: Record<string, string> = {};
    for (const mapping of buttonConfig.inputMapping) {
      inputData[mapping.variableName] = cellMap.get(mapping.fieldId) || '';
    }
    return {
      projectId,
      workflowId,
      rowId,
      buttonFieldId,
      inputData: inputData as Prisma.InputJsonValue,
      codeSnapshot,
      timeout: effectiveTimeout,
      outputMapping: outputMappingSnapshot,
      batchId: batchId ?? null,
      source,
      triggeredBy,
    };
  });

  // 5. 单事务：批量 createManyAndReturn + cellData 批量 upsert (raw) + bump project
  let enqueued: EnqueueJobInfo[] = [];
  try {
    await prisma.$transaction(
      async (tx) => {
        const created = await tx.workflowJob.createManyAndReturn({
          data: jobsPayload,
          select: { id: true, rowId: true },
        });
        enqueued = created.map((c) => ({ rowId: c.rowId, jobId: c.id }));

        // cellData 批量 upsert — unnest 双数组一次写入，不依赖 PG 函数
        const cellIds = targetRowIds.map(() => randomUUID());
        await tx.$executeRaw`
          INSERT INTO "CellData" ("id", "rowId", "fieldId", "value")
          SELECT t.cell_id, t.row_id, ${buttonFieldId}, 'queued'
          FROM unnest(${cellIds}::text[], ${targetRowIds}::text[]) AS t(cell_id, row_id)
          ON CONFLICT ("rowId", "fieldId")
          DO UPDATE SET "value" = 'queued', "updatedAt" = NOW()
        `;

        await tx.project.update({ where: { id: projectId }, data: { updatedAt: new Date() } });
      },
      { timeout: 30_000, maxWait: 10_000 },
    );
  } catch (txError: unknown) {
    const isUniqueViolation =
      txError instanceof Error && 'code' in txError && (txError as { code: string }).code === 'P2002';
    if (isUniqueViolation) {
      console.warn(
        `[enqueueWorkflowJobs] P2002 竞态（workflowId=${workflowId}, batchSize=${targetRowIds.length}），返回 conflict 供重试`,
      );
      return { enqueued: [], skipped, invalid, conflict: targetRowIds, batchId };
    }
    throw txError;
  }

  // 6. 推入队列引擎（事务提交后；调度由队列负责）
  if (enqueued.length > 0) {
    const queue = await getWorkflowQueue();
    try {
      await Promise.all(
        enqueued.map((e) => queue.enqueue({ workflowJobId: e.jobId }, { jobId: e.jobId })),
      );
    } catch (enqueueError) {
      // 事务已提交（DB 有 pending job），但队列未收到。
      // 不抛错：bootstrap.ts 的 reconcileJobs() 会在下次启动时自动补入。
      console.error(
        `[enqueueWorkflowJobs] 队列 enqueue 失败（${enqueued.length} 个 job），` +
        `DB 状态为 pending，将在 worker 重启时由 reconcileJobs 自动恢复。`,
        enqueueError,
      );
    }

    // 一次性广播 queued 状态
    const queuedPayload = createCellBatchUpdatePayload(
      enqueued.map((e) => ({ rowId: e.rowId, fieldId: buttonFieldId, value: 'queued' })),
    );
    projectEventBus.emit(projectId, 'cells-batch-updated', queuedPayload);
    broadcastViaWS(projectId, 'cells-batch-updated', queuedPayload);
  }

  return { enqueued, skipped, invalid, conflict: [], batchId };
}
