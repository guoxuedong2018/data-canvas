import { checkProjectAccess, getAuthenticatedUserId } from '@/lib/auth';
import { getLogger } from '@/lib/log/app-logger';
import prisma from '@/lib/prisma';
import { type NextRequest, NextResponse } from 'next/server';

type Params = { params: Promise<{ id: string }> };

interface ActiveBatchRow {
  batchId: string;
  buttonFieldId: string;
  workflowId: string;
  triggeredBy: string | null;
  startedAt: Date;
  total: bigint;
  completed: bigint;
  failed: bigint;
  running: bigint;
}

// GET /api/projects/[id]/workflow-batches?active=true
// 聚合返回所有"仍含 pending/running"的批次，供刷新/重连恢复 activeBatches
export async function GET(request: NextRequest, { params }: Params) {
  try {
    const { id: projectId } = await params;
    const userId = getAuthenticatedUserId(request);
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { hasAccess } = await checkProjectAccess(userId, projectId);
    if (!hasAccess) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const url = new URL(request.url);
    const active = url.searchParams.get('active') === 'true';

    if (!active) {
      return NextResponse.json({ error: 'Only active=true is supported' }, { status: 400 });
    }

    const rows = await prisma.$queryRaw<ActiveBatchRow[]>`
      SELECT "batchId", "buttonFieldId", "workflowId", "triggeredBy",
             MIN("createdAt") AS "startedAt",
             COUNT(*) AS total,
             COUNT(*) FILTER (WHERE status IN ('success','cancelled','failed')) AS completed,
             COUNT(*) FILTER (WHERE status = 'failed') AS failed,
             COUNT(*) FILTER (WHERE status = 'running') AS running
      FROM "WorkflowJob"
      WHERE "projectId" = ${projectId} AND "batchId" IS NOT NULL
        AND EXISTS (
          SELECT 1 FROM "WorkflowJob" wj2
          WHERE wj2."batchId" = "WorkflowJob"."batchId"
            AND wj2.status IN ('pending','running')
        )
      GROUP BY "batchId", "buttonFieldId", "workflowId", "triggeredBy"
    `;

    const batches = rows.map((r) => ({
      batchId: r.batchId,
      buttonFieldId: r.buttonFieldId,
      workflowId: r.workflowId,
      triggeredBy: r.triggeredBy,
      startedAt: r.startedAt.toISOString(),
      total: Number(r.total),
      completed: Number(r.completed),
      failed: Number(r.failed),
      running: Number(r.running),
    }));

    return NextResponse.json({ batches });
  } catch (error) {
    getLogger().error('[workflow-batches GET] Error:', error);
    return NextResponse.json({ error: 'Failed to fetch active batches' }, { status: 500 });
  }
}
