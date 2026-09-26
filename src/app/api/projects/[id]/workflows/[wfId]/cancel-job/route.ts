import { checkEditPermission, getAuthenticatedUserId } from '@/lib/auth';
import { getLogger } from '@/lib/log/app-logger';
import prisma from '@/lib/prisma';
import { broadcastViaWS } from '@/lib/serverEvents';
import { type NextRequest, NextResponse } from 'next/server';

type Params = { params: Promise<{ id: string; wfId: string }> };

// POST /api/projects/[id]/workflows/[wfId]/cancel-job
// 取消排队中的单行 job
export async function POST(request: NextRequest, { params }: Params) {
  try {
    const { id: projectId, wfId } = await params;
    const userId = getAuthenticatedUserId(request);
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const hasPermission = await checkEditPermission(userId, projectId);
    if (!hasPermission) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const { rowId, buttonFieldId } = (await request.json()) as { rowId: string; buttonFieldId: string };
    if (!rowId || !buttonFieldId) {
      return NextResponse.json({ error: 'Missing rowId or buttonFieldId' }, { status: 400 });
    }

    // 找到该行的 pending job 并取消（带出 batchId 用于 finalize 检查）
    const job = await prisma.workflowJob.findFirst({
      where: { projectId, workflowId: wfId, rowId, buttonFieldId, status: 'pending' },
      select: { id: true, batchId: true },
    });

    if (!job) {
      return NextResponse.json({ error: 'No pending job found for this row' }, { status: 404 });
    }

    // 条件更新：仅 status 仍为 pending 时才取消（防止 worker 已领取的竞态）
    const updated = await prisma.workflowJob.updateMany({
      where: { id: job.id, status: 'pending' },
      data: { status: 'cancelled', error: 'Cancelled by user', completedAt: new Date() },
    });

    if (updated.count === 0) {
      return NextResponse.json({ error: 'Job is already running, cannot cancel' }, { status: 409 });
    }

    // 只有取消成功才重置按钮状态（条件写入，避免覆盖 worker 已写入的 running）
    await prisma.cellData.updateMany({
      where: { rowId, fieldId: buttonFieldId, value: 'queued' },
      data: { value: 'idle' },
    });

    await prisma.project
      .update({
        where: { id: projectId },
        data: { updatedAt: new Date() },
      })
      .catch(() => {});

    broadcastViaWS(projectId, 'cells-batch-updated', {
      count: 1,
      changes: [{ rowId, fieldId: buttonFieldId, value: 'idle' }],
    });

    broadcastViaWS(projectId, 'workflow-job-finished', {
      batchId: job.batchId,
      rowId,
      status: 'cancelled',
    });

    if (job.batchId) {
      try {
        const remaining = await prisma.workflowJob.count({
          where: { batchId: job.batchId, status: { in: ['pending', 'running'] } },
        });
        if (remaining === 0) {
          broadcastViaWS(projectId, 'workflow-batch-finalized', { batchId: job.batchId });
        }
      } catch (e) {
        getLogger().error('[cancel-job] finalize check failed:', e);
      }
    }

    return NextResponse.json({ cancelled: true, jobId: job.id });
  } catch (error) {
    getLogger().error('[cancel-job] Error:', error);
    return NextResponse.json({ error: 'Failed to cancel job' }, { status: 500 });
  }
}
