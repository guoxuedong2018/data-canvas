/**
 * 工作流 job 处理器 —— 队列消费侧的执行单元。
 *
 * 队列（BullMQ / 内存）投递 { workflowJobId }，本处理器：
 *   1. 从 DB 读取 job 快照（DB 是事实源）
 *   2. 置 running + 广播 + bump project.updatedAt
 *   3. 调 Python 执行器（未配置时走 mock）
 *   4. 解析输出 → 写结果列 + 按钮 success + 广播
 *   5. 失败：抛错交由队列按退避重排；仅在最后一次尝试时落库 failed 终态
 *
 * 重试调度（次数 / 指数退避 / 延迟）由队列引擎负责，处理器只负责"执行一次 + 落库状态"。
 */
import prisma from '@/lib/prisma';
import type { JobContext, QueueJobData } from '@/lib/queue';
import { broadcastViaWS, createCellBatchUpdatePayload } from '@/lib/serverEvents';
import { Prisma } from '@prisma/client';
import { executePythonRow } from './pythonExecutor';

interface MappingItem {
  variableName: string;
  fieldId: string;
}

/**
 * bump project.updatedAt，失效 rows API 的 ETag 缓存。
 * 任何改变按钮 cellData 的状态流转都必须调用，否则刷新/SSE 重连后前端 304 命中旧快照。
 */
function touchProject(projectId: string): void {
  prisma.project.update({ where: { id: projectId }, data: { updatedAt: new Date() } }).catch(() => {});
}

function broadcastCell(projectId: string, rowId: string, fieldId: string, value: string): void {
  broadcastViaWS(projectId, 'cells-batch-updated', createCellBatchUpdatePayload([{ rowId, fieldId, value }]));
}

function broadcastJobFinished(
  projectId: string,
  payload: { batchId: string | null; rowId: string; status: 'success' | 'failed' | 'cancelled' },
): void {
  broadcastViaWS(projectId, 'workflow-job-finished', payload);
  if (payload.batchId) void maybeBroadcastBatchFinalized(projectId, payload.batchId);
}

/** 批次全部终结（pending+running=0）时补发 finalized，便于前端清理批次徽章。 */
async function maybeBroadcastBatchFinalized(projectId: string, batchId: string): Promise<void> {
  try {
    const remaining = await prisma.workflowJob.count({
      where: { batchId, status: { in: ['pending', 'running'] } },
    });
    if (remaining === 0) {
      broadcastViaWS(projectId, 'workflow-batch-finalized', { batchId });
    }
  } catch (err) {
    console.error('[workflow-worker] maybeBroadcastBatchFinalized error:', err);
  }
}

/**
 * 处理一个工作流 job。注册到队列（getWorkflowQueue().process(processWorkflowJob)）。
 */
export async function processWorkflowJob(data: QueueJobData, ctx: JobContext): Promise<void> {
  const { workflowJobId } = data;
  const startTime = Date.now();

  const job = await prisma.workflowJob.findUnique({ where: { id: workflowJobId } });
  if (!job) {
    console.warn(`[workflow-worker] job ${workflowJobId} 不存在，跳过`);
    return;
  }

  // 幂等 / 取消守卫：仅 pending / running 可执行。
  // 取消（batch-cancel / cancel-job）会把 pending 置为 cancelled，投递到这里直接跳过。
  if (job.status !== 'pending' && job.status !== 'running') {
    return;
  }

  const outputMapping = (job.outputMapping as unknown as MappingItem[]) ?? [];

  try {
    // 置 running — 条件更新防止 TOCTOU 竞态：
    // 如果在 findUnique 检查后、此处之前 job 被 cancel-job 设为 cancelled，
    // 条件 WHERE status IN ('pending','running') 会阻止覆写，避免已取消的 job 被执行
    const transitionResult = await prisma.workflowJob.updateMany({
      where: { id: job.id, status: { in: ['pending', 'running'] } },
      data: { status: 'running', attempts: ctx.attemptsMade, startedAt: job.startedAt ?? new Date() },
    });
    if (transitionResult.count === 0) {
      // job 已被取消或完成，放弃执行
      return;
    }
    await prisma.cellData.upsert({
      where: { rowId_fieldId: { rowId: job.rowId, fieldId: job.buttonFieldId } },
      update: { value: 'running' },
      create: { rowId: job.rowId, fieldId: job.buttonFieldId, value: 'running' },
    });
    touchProject(job.projectId);
    broadcastCell(job.projectId, job.rowId, job.buttonFieldId, 'running');
    if (ctx.attemptsMade === 1) {
      broadcastViaWS(job.projectId, 'workflow-job-started', { batchId: job.batchId, rowId: job.rowId });
    }

    // 校验按钮字段 + 输出字段仍存在
    const allFieldIds = [job.buttonFieldId, ...outputMapping.map((m) => m.fieldId)];
    const existingFields = await prisma.field.findMany({
      where: { id: { in: allFieldIds }, projectId: job.projectId },
      select: { id: true },
    });
    const existingFieldIds = new Set(existingFields.map((f) => f.id));
    if (!existingFieldIds.has(job.buttonFieldId)) {
      throw new Error('目标按钮字段已删除');
    }
    for (const m of outputMapping) {
      if (!existingFieldIds.has(m.fieldId)) throw new Error(`目标输出字段已删除: ${m.fieldId}`);
    }

    // 执行
    const inputData = (job.inputData as Record<string, string>) ?? {};
    const inputVariables = Object.keys(inputData).map((k) => ({ name: k, fieldId: k }));
    const execResult = await executePythonRow({
      code: job.codeSnapshot,
      inputVariables,
      rowId: job.rowId,
      data: inputData,
      outputNames: outputMapping.map((m) => m.variableName),
      timeout: Math.max(job.timeout, 1),
    });

    if (!execResult.success) {
      throw new Error(execResult.error || 'Execution failed');
    }

    // 解析输出
    let parsedOutput: Record<string, unknown> | null = null;
    if (execResult.output) {
      try {
        parsedOutput = JSON.parse(execResult.output);
      } catch {
        parsedOutput = { result: execResult.output };
      }
    }

    const updates: Array<{ fieldId: string; value: string }> = [];
    if (parsedOutput) {
      const outputsMap = (parsedOutput.outputs as Record<string, unknown>) ?? parsedOutput;
      for (const m of outputMapping) {
        const v = outputsMap[m.variableName];
        if (v !== undefined) {
          updates.push({ fieldId: m.fieldId, value: typeof v === 'string' ? v : JSON.stringify(v) });
        }
      }
    }
    // 有 outputMapping 却没解析到任何输出 → 视为假成功
    if (outputMapping.length > 0 && updates.length === 0) {
      throw new Error('脚本执行成功但未返回任何输出字段，请检查脚本 return 格式');
    }

    const duration = Date.now() - startTime;

    // 先保证 job 状态落库，再写 cellData（字段可能已删除 → 容错跳过）
    await prisma.workflowJob.update({
      where: { id: job.id },
      data: {
        status: 'success',
        attempts: ctx.attemptsMade,
        result: (parsedOutput as Prisma.InputJsonValue) ?? Prisma.DbNull,
        duration,
        completedAt: new Date(),
      },
    });

    for (const u of updates) {
      await prisma.cellData
        .upsert({
          where: { rowId_fieldId: { rowId: job.rowId, fieldId: u.fieldId } },
          update: { value: u.value },
          create: { rowId: job.rowId, fieldId: u.fieldId, value: u.value },
        })
        .catch(() => {});
    }
    await prisma.cellData
      .upsert({
        where: { rowId_fieldId: { rowId: job.rowId, fieldId: job.buttonFieldId } },
        update: { value: 'success' },
        create: { rowId: job.rowId, fieldId: job.buttonFieldId, value: 'success' },
      })
      .catch(() => {});

    const successPayload = createCellBatchUpdatePayload([
      ...updates.map((u) => ({ rowId: job.rowId, fieldId: u.fieldId, value: u.value })),
      { rowId: job.rowId, fieldId: job.buttonFieldId, value: 'success' },
    ]);
    broadcastViaWS(job.projectId, 'cells-batch-updated', successPayload);
    broadcastJobFinished(job.projectId, { batchId: job.batchId, rowId: job.rowId, status: 'success' });
    touchProject(job.projectId);

    console.log(`[workflow-worker] job ${job.id} 完成 (${duration}ms, ${updates.length} 个输出列)`);
  } catch (error) {
    const errorMsg = error instanceof Error ? error.message : 'Unknown error';
    const isFinal = ctx.attemptsMade >= ctx.maxAttempts;
    console.error(`[workflow-worker] job ${job.id} 失败 (尝试 ${ctx.attemptsMade}/${ctx.maxAttempts})：${errorMsg}`);

    if (isFinal) {
      // 终态：先落库 job failed，再回写按钮 failed（字段可能已删除 → 容错）
      await prisma.workflowJob
        .update({
          where: { id: job.id },
          data: {
            status: 'failed',
            attempts: ctx.attemptsMade,
            error: errorMsg,
            duration: Date.now() - startTime,
            completedAt: new Date(),
          },
        })
        .catch((e) => console.error('[workflow-worker] 标记 job failed 失败:', e));
      await prisma.cellData
        .upsert({
          where: { rowId_fieldId: { rowId: job.rowId, fieldId: job.buttonFieldId } },
          update: { value: 'failed' },
          create: { rowId: job.rowId, fieldId: job.buttonFieldId, value: 'failed' },
        })
        .catch(() => {});
      touchProject(job.projectId);
      broadcastCell(job.projectId, job.rowId, job.buttonFieldId, 'failed');
      broadcastJobFinished(job.projectId, { batchId: job.batchId, rowId: job.rowId, status: 'failed' });
    } else {
      // 非终态：仅记录 attempts/error，保持按钮 running 避免状态抖动；队列负责退避重排
      await prisma.workflowJob
        .update({ where: { id: job.id }, data: { attempts: ctx.attemptsMade, error: errorMsg } })
        .catch(() => {});
    }

    // 抛回队列：决定是否重排（队列引擎持有退避策略）
    throw error;
  }
}
