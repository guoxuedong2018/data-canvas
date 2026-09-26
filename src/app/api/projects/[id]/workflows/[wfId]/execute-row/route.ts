import { checkEditPermission, getAuthenticatedUserId } from '@/lib/auth';
import { getLogger } from '@/lib/log/app-logger';
import { EnqueueValidationError, enqueueWorkflowJobs } from '@/lib/workflowJobEnqueue';
import { type NextRequest, NextResponse } from 'next/server';

type Params = { params: Promise<{ id: string; wfId: string }> };

// POST /api/projects/[id]/workflows/[wfId]/execute-row
// 按钮字段触发单行执行 — 薄壳：权限校验 → enqueueWorkflowJobs → 单行结果映射回 {accepted, jobId}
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
    const rowId: string = body.rowId;
    const buttonFieldId: string = body.buttonFieldId;

    if (!rowId || !buttonFieldId) {
      return NextResponse.json({ error: 'rowId and buttonFieldId are required' }, { status: 400 });
    }

    let result;
    try {
      result = await enqueueWorkflowJobs({
        projectId,
        workflowId: wfId,
        buttonFieldId,
        rowIds: [rowId],
        source: 'manual',
        triggeredBy: userId,
      });
    } catch (e) {
      if (e instanceof EnqueueValidationError) {
        return NextResponse.json({ error: e.message }, { status: e.status });
      }
      throw e;
    }

    if (result.invalid.length > 0) {
      return NextResponse.json({ error: 'Row not found in this project' }, { status: 404 });
    }
    if (result.skipped.length > 0) {
      return NextResponse.json({ error: 'A job is already queued or running for this row' }, { status: 409 });
    }
    if (result.conflict.length > 0) {
      // P2002 竞态：pre-check 与 create 之间有 job 刚被插入；前端可重试
      return NextResponse.json(
        { error: 'Concurrent enqueue conflict, please retry', retryable: true },
        { status: 409 },
      );
    }

    const jobId = result.enqueued[0]?.jobId;
    if (!jobId) {
      return NextResponse.json({ error: 'Failed to enqueue job' }, { status: 500 });
    }

    return NextResponse.json({ accepted: true, jobId }, { status: 202 });
  } catch (error) {
    getLogger().error('[Workflow execute-row] Error:', error);
    return NextResponse.json({ error: 'Failed to enqueue job' }, { status: 500 });
  }
}
