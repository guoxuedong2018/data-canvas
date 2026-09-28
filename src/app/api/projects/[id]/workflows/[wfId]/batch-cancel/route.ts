import { checkProjectAccess, getAuthenticatedUserId } from '@/lib/auth';
import { getLogger } from '@/lib/log/app-logger';
import prisma from '@/lib/prisma';
import { broadcastViaWS, projectEventBus } from '@/lib/serverEvents';
import { type NextRequest, NextResponse } from 'next/server';

type Params = { params: Promise<{ id: string; wfId: string }> };

// POST /api/projects/[id]/workflows/[wfId]/batch-cancel
// 取消整批 pending 的 jobs。只接受 batchId（作用域收敛到 batchId）。
// 权限：owner / admin 可取消任意批次；editor 仅能取消自己发起的批次。
export async function POST(request: NextRequest, { params }: Params) {
  try {
    const { id: projectId, wfId } = await params;
    const userId = getAuthenticatedUserId(request);
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { hasAccess, role } = await checkProjectAccess(userId, projectId);
    if (!hasAccess) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }
    if (!role || !['owner', 'admin', 'editor'].includes(role)) {
      return NextResponse.json({ error: 'Viewers cannot cancel batches' }, { status: 403 });
    }
    const isManager = role === 'owner' || role === 'admin';

    const body = (await request.json()) as { batchId?: string };
    const batchId = body.batchId;
    if (!batchId) {
      return NextResponse.json({ error: 'batchId is required' }, { status: 400 });
    }

    // 验证 batchId 属于当前项目和工作流，并取样本判断 triggeredBy
    const sample = await prisma.workflowJob.findFirst({
      where: { batchId, projectId, workflowId: wfId },
      select: { triggeredBy: true },
    });
    if (!sample) {
      return NextResponse.json({ error: 'Batch not found' }, { status: 404 });
    }

    if (!isManager && sample.triggeredBy !== userId) {
      return NextResponse.json({ error: 'You can only cancel batches you started' }, { status: 403 });
    }

    // 单事务：取消 pending jobs + 重置 cellData queued -> idle + touch project
    const { cancelledRows, stillRunning } = await prisma.$transaction(async (tx) => {
      const cancelled = await tx.workflowJob.findMany({
        where: { batchId, projectId, workflowId: wfId, status: 'pending' },
        select: { rowId: true, buttonFieldId: true },
      });

      const running = await tx.workflowJob.count({
        where: { batchId, projectId, workflowId: wfId, status: 'running' },
      });

      if (cancelled.length === 0) return { cancelledRows: [], stillRunning: running };

      await tx.workflowJob.updateMany({
        where: { batchId, projectId, workflowId: wfId, status: 'pending' },
        data: { status: 'cancelled', error: 'Cancelled by user (batch)', completedAt: new Date() },
      });

      // 同批 buttonFieldId 必相同，用单次 updateMany 收口
      const buttonFieldId = cancelled[0].buttonFieldId;
      await tx.cellData.updateMany({
        where: { fieldId: buttonFieldId, rowId: { in: cancelled.map((c) => c.rowId) }, value: 'queued' },
        data: { value: 'idle' },
      });

      await tx.project.update({ where: { id: projectId }, data: { updatedAt: new Date() } });

      return { cancelledRows: cancelled, stillRunning: running };
    });

    if (cancelledRows.length > 0) {
      const idlePayload = {
        count: cancelledRows.length,
        changes: cancelledRows.map((c) => ({ rowId: c.rowId, fieldId: c.buttonFieldId, value: 'idle' })),
      };
      projectEventBus.emit(projectId, 'cells-batch-updated', idlePayload);
      broadcastViaWS(projectId, 'cells-batch-updated', idlePayload);
    }

    const cancelledPayload = { batchId, cancelled: cancelledRows.length, stillRunning };
    projectEventBus.emit(projectId, 'workflow-batch-cancelled', cancelledPayload);
    broadcastViaWS(projectId, 'workflow-batch-cancelled', cancelledPayload);

    if (stillRunning === 0) {
      const finalizedPayload = { batchId };
      projectEventBus.emit(projectId, 'workflow-batch-finalized', finalizedPayload);
      broadcastViaWS(projectId, 'workflow-batch-finalized', finalizedPayload);
    }

    return NextResponse.json({ batchId, cancelled: cancelledRows.length, stillRunning });
  } catch (error) {
    getLogger().error('[Workflow batch-cancel] Error:', error);
    return NextResponse.json({ error: 'Failed to cancel batch' }, { status: 500 });
  }
}
