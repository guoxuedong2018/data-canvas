import { randomUUID } from 'node:crypto';
import { checkEditPermission, getAuthenticatedUserId } from '@/lib/auth';
import { getLogger } from '@/lib/log/app-logger';
import { broadcastViaWS, projectEventBus } from '@/lib/serverEvents';
import { EnqueueValidationError, enqueueWorkflowJobs } from '@/lib/workflowJobEnqueue';
import { type NextRequest, NextResponse } from 'next/server';

type Params = { params: Promise<{ id: string; wfId: string }> };

const MAX_BATCH_SIZE = 1000;

// POST /api/projects/[id]/workflows/[wfId]/batch-execute-row
// 按钮字段批量执行 — 薄壳：权限校验 → 生成 batchId → enqueueWorkflowJobs → 广播 batch-enqueued
export async function POST(request: NextRequest, { params }: Params) {
  try {
    const { id: projectId, wfId } = await params;
    const userId = getAuthenticatedUserId(request);
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const canEdit = await checkEditPermission(userId, projectId);
    if (!canEdit) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const body = await request.json();
    const buttonFieldId: string = body.buttonFieldId;
    const rowIds: string[] = Array.isArray(body.rowIds) ? body.rowIds : [];

    if (!buttonFieldId) {
      return NextResponse.json({ error: 'buttonFieldId is required' }, { status: 400 });
    }
    if (rowIds.length === 0) {
      return NextResponse.json({ error: 'rowIds must be a non-empty array' }, { status: 400 });
    }
    if (rowIds.length > MAX_BATCH_SIZE) {
      return NextResponse.json({ error: `Batch size exceeds ${MAX_BATCH_SIZE}` }, { status: 400 });
    }

    const batchId = randomUUID();
    const startedAt = Date.now();

    let result;
    try {
      result = await enqueueWorkflowJobs({
        projectId,
        workflowId: wfId,
        buttonFieldId,
        rowIds,
        source: 'batch',
        triggeredBy: userId,
        batchId,
      });
    } catch (e) {
      if (e instanceof EnqueueValidationError) {
        return NextResponse.json({ error: e.message }, { status: e.status });
      }
      throw e;
    }

    // 成功入队后广播 workflow-batch-enqueued，让其他在线窗口立即拿到 total
    if (result.enqueued.length > 0) {
      const enqueuedPayload = {
        batchId,
        workflowId: wfId,
        buttonFieldId,
        triggeredBy: userId,
        total: result.enqueued.length,
        startedAt,
      };
      projectEventBus.emit(projectId, 'workflow-batch-enqueued', enqueuedPayload);
      broadcastViaWS(projectId, 'workflow-batch-enqueued', enqueuedPayload);
    }

    return NextResponse.json(
      {
        batchId,
        enqueued: result.enqueued.map((e) => e.rowId),
        skipped: result.skipped,
        invalid: result.invalid,
        conflict: result.conflict,
        total: result.enqueued.length,
      },
      { status: 202 },
    );
  } catch (error) {
    getLogger().error('[Workflow batch-execute-row] Error:', error);
    return NextResponse.json({ error: 'Failed to enqueue batch' }, { status: 500 });
  }
}
