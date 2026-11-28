import { checkProjectAccess, getAuthenticatedUserId } from '@/lib/auth';
import prisma from '@/lib/prisma';
import { type NextRequest, NextResponse } from 'next/server';

/**
 * 实时同步最终一致性兜底 API
 *
 * 详细设计：docs/features/REALTIME_SYNC_FALLBACK_DESIGN.md
 *
 * 用途：弥补 WS best-effort delivery 的丢包/抖动场景。
 * 前端 useSyncFallback hook 每 30s 调用一次（visible 时），拿到 since 之后所有
 * cellData 变更，复用 applyCellChanges reducer 合入 store，实现自愈。
 *
 * 设计要点：
 * - 仅查询 CellData（不含 row/field 增删，那些走 project-update 重载）
 * - LIMIT 1000，超出时 truncated=true，前端续推 since
 * - serverTime 用本次最大的 cellData.updatedAt，确保游标单调推进
 * - 权限：复用项目成员校验（10s 内存缓存与 rows API 一致）
 */

const MAX_CHANGES = 1000;

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id: projectId } = await params;
    const userId = getAuthenticatedUserId(request);
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const url = new URL(request.url);
    const sinceParam = url.searchParams.get('since');
    if (!sinceParam) {
      return NextResponse.json({ error: 'Missing required query parameter: since' }, { status: 400 });
    }
    const since = new Date(sinceParam);
    if (Number.isNaN(since.getTime())) {
      return NextResponse.json({ error: 'Invalid since timestamp' }, { status: 400 });
    }

    const { hasAccess } = await checkProjectAccess(userId, projectId);
    if (!hasAccess) {
      return NextResponse.json({ error: 'Access denied' }, { status: 403 });
    }

    // 拉取 since 之后的 cellData 变更
    // 用 INNER JOIN Row 锁定 projectId，避免误返回其他项目数据
    // 注意：不做 project.updatedAt 快速路径短路 —— 普通 cell 编辑（cells/route.ts、
    // cells/batch/route.ts、batchPersistence.flushBatch）不调 touchProject，
    // 短路会让协作编辑场景的 fallback 失效。依赖 CellData.updatedAt 索引保证性能。
    const rows = await prisma.$queryRaw<Array<{ rowId: string; fieldId: string; value: string; updatedAt: Date }>>`
      SELECT cd."rowId", cd."fieldId", cd.value, cd."updatedAt"
      FROM "CellData" cd
      INNER JOIN "Row" r ON r.id = cd."rowId"
      WHERE r."projectId" = ${projectId} AND cd."updatedAt" > ${since}
      ORDER BY cd."updatedAt" ASC
      LIMIT ${MAX_CHANGES + 1}
    `;

    const truncated = rows.length > MAX_CHANGES;
    const effective = truncated ? rows.slice(0, MAX_CHANGES) : rows;

    // 截断 + 首尾 updatedAt 相同 → 同 µs 内写入超出单批容量，无法靠 since 推进
    // 通知前端走全量 reload 兜底（罕见场景：单次 createMany/updateMany >1000 cells）
    const stalled =
      truncated &&
      effective.length > 0 &&
      effective[0].updatedAt.getTime() === effective[effective.length - 1].updatedAt.getTime();

    // serverTime 取本次最大的 cellData.updatedAt 作为下次 since
    // 无变更时回退到 since 本身（不推进，等待真有变更再前进）
    const serverTime = effective.length > 0 ? effective[effective.length - 1].updatedAt : since;

    return NextResponse.json({
      serverTime: serverTime.toISOString(),
      cellChanges: effective.map((r) => ({
        rowId: r.rowId,
        fieldId: r.fieldId,
        value: r.value,
      })),
      truncated,
      stalled,
    });
  } catch (error) {
    console.error('[sync-check] error:', error);
    return NextResponse.json({ error: 'Internal error' }, { status: 500 });
  }
}
