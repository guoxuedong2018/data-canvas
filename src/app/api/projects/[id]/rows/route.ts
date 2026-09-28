import { promisify } from 'node:util';
import { gzip } from 'node:zlib';
import { checkEditPermission, getAuthenticatedUserId } from '@/lib/auth';
import prisma from '@/lib/prisma';
import { projectEventBus } from '@/lib/serverEvents';
import type { DataRow } from '@/types';
import { Prisma } from '@prisma/client';
import { type NextRequest, NextResponse } from 'next/server';

const gzipAsync = promisify(gzip);

// ============= 权限检查缓存 =============
const accessCache = new Map<string, { hasAccess: boolean; expireAt: number }>();
const ACCESS_CACHE_TTL_MS = 10000; // 10秒缓存

function getCachedAccess(projectId: string, userId: string): boolean | null {
  const key = `${projectId}:${userId}`;
  const cached = accessCache.get(key);
  if (cached && cached.expireAt > Date.now()) {
    return cached.hasAccess;
  }
  accessCache.delete(key);
  return null;
}

function setCachedAccess(projectId: string, userId: string, hasAccess: boolean) {
  const key = `${projectId}:${userId}`;
  // 限制缓存大小
  if (accessCache.size > 5000) {
    const now = Date.now();
    for (const [k, v] of accessCache) {
      if (v.expireAt < now) accessCache.delete(k);
    }
    if (accessCache.size > 4000) accessCache.clear();
  }
  accessCache.set(key, { hasAccess, expireAt: Date.now() + ACCESS_CACHE_TTL_MS });
}

// 导出清除缓存函数，供其他模块调用（如加入项目后）
export function clearAccessCache(projectId: string, userId: string) {
  const key = `${projectId}:${userId}`;
  accessCache.delete(key);
}

/**
 * 获取项目全量行数据（优化版）
 *
 * GET /api/projects/[id]/rows
 *
 * 优化点：
 * 1. 使用原生 SQL 聚合查询，避免 N+1 问题
 * 2. 直接返回扁平化的行数据格式，减少 JSON 体积
 * 3. 配合 gzip 压缩，大幅减少传输量
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id: projectId } = await params;
    const userId = getAuthenticatedUserId(request);

    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // 检查权限（优先使用缓存）
    let hasAccess = getCachedAccess(projectId, userId);

    if (hasAccess === null) {
      // 并行查询用户和项目信息
      const [user, project] = await Promise.all([
        prisma.user.findUnique({
          where: { id: userId },
          select: { isAdmin: true },
        }),
        prisma.project.findUnique({
          where: { id: projectId },
          select: {
            id: true,
            ownerId: true,
            members: { select: { userId: true } },
          },
        }),
      ]);

      if (!project) {
        return NextResponse.json({ error: 'Project not found' }, { status: 404 });
      }

      hasAccess = user?.isAdmin || project.ownerId === userId || project.members.some((m) => m.userId === userId);

      setCachedAccess(projectId, userId, hasAccess);
    }

    if (!hasAccess) {
      return NextResponse.json({ error: 'Access denied' }, { status: 403 });
    }

    // ETag：基于项目 updatedAt（写接口会 bump updatedAt）
    // 304 命中可直接跳过昂贵的 rows 聚合查询
    const projectMeta = await prisma.project.findUnique({
      where: { id: projectId },
      select: { updatedAt: true },
    });
    if (!projectMeta) {
      return NextResponse.json({ error: 'Project not found' }, { status: 404 });
    }
    const etag = `W/\"rows:${projectId}:${projectMeta.updatedAt.getTime()}\"`;
    const ifNoneMatch = request.headers.get('if-none-match');
    const baseHeaders: Record<string, string> = {
      ETag: etag,
      'Cache-Control': 'private, max-age=0, must-revalidate',
      Vary: 'Accept-Encoding',
    };
    if (ifNoneMatch === etag) {
      return new NextResponse(null, { status: 304, headers: baseHeaders });
    }

    // 使用原生 SQL 聚合查询，一次性获取所有数据
    // 这比 Prisma 的 include 高效得多，避免了 N+1 问题
    const rawRows = await prisma.$queryRaw<
      Array<{
        id: string;
        order: number;
        cells: Record<string, string> | null;
        metadata: Record<string, unknown> | null;
      }>
    >`
      SELECT 
        r.id,
        r."order",
        COALESCE(
          json_object_agg(c."fieldId", c.value) FILTER (WHERE c."fieldId" IS NOT NULL),
          '{}'::json
        ) as cells,
        COALESCE(
          json_object_agg(c."fieldId", c.metadata) FILTER (WHERE c."fieldId" IS NOT NULL AND c.metadata IS NOT NULL),
          '{}'::json
        ) as metadata
      FROM "Row" r
      LEFT JOIN "CellData" c ON c."rowId" = r.id
      WHERE r."projectId" = ${projectId}
      GROUP BY r.id, r."order"
      ORDER BY r."order" ASC
    `;

    // 格式化行数据（扁平化结构）
    const formattedRows: DataRow[] = rawRows.map((row) => {
      const rowData: DataRow = { id: row.id };

      // 处理 cells - 保持字符串格式，不自动解析 JSON
      // 前端组件会根据需要自行解析和展示
      if (row.cells) {
        for (const [fieldId, value] of Object.entries(row.cells)) {
          // 保持原始字符串值，避免对象被前端 String() 转换为 [object Object]
          rowData[fieldId] = value;
        }
      }

      // 处理 metadata（如高亮数据）
      if (row.metadata) {
        for (const [fieldId, meta] of Object.entries(row.metadata)) {
          if (meta && typeof meta === 'object') {
            const metaObj = meta as Record<string, unknown>;
            if (metaObj.highlights) {
              rowData[`${fieldId}__highlights`] = JSON.stringify(metaObj.highlights);
            }
          }
        }
      }

      return rowData;
    });

    const payload = {
      rows: formattedRows,
      total: formattedRows.length,
      nextCursor: null,
      hasMore: false,
    };

    // gzip 压缩：显著降低 10MB+ JSON 的线上传输与解压成本
    const acceptEncoding = request.headers.get('accept-encoding') || '';
    const shouldGzip = acceptEncoding.includes('gzip');
    if (shouldGzip) {
      const json = JSON.stringify(payload);
      const compressed = await gzipAsync(Buffer.from(json, 'utf-8'));
      return new NextResponse(compressed, {
        status: 200,
        headers: {
          ...baseHeaders,
          'Content-Type': 'application/json; charset=utf-8',
          'Content-Encoding': 'gzip',
        },
      });
    }

    return new NextResponse(JSON.stringify(payload), {
      status: 200,
      headers: {
        ...baseHeaders,
        'Content-Type': 'application/json; charset=utf-8',
      },
    });
  } catch (error) {
    console.error('Failed to fetch rows:', error);
    return NextResponse.json({ error: 'Failed to fetch rows' }, { status: 500 });
  }
}

// 删除行
export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id: projectId } = await params;
    const userId = getAuthenticatedUserId(request);

    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // IDOR 防护：验证用户是否有编辑此项目的权限
    const canEdit = await checkEditPermission(userId, projectId);
    if (!canEdit) {
      return NextResponse.json({ error: 'Access denied' }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const rowId = searchParams.get('rowId');

    if (!rowId) {
      return NextResponse.json({ error: 'rowId is required' }, { status: 400 });
    }

    // 跨项目 IDOR 防护：验证行属于当前项目
    const row = await prisma.row.findFirst({
      where: { id: rowId, projectId },
    });

    if (!row) {
      // 行不存在或不属于此项目，静默返回成功（避免信息泄漏）
      return NextResponse.json({ success: true, skipped: true });
    }

    // 删除行（级联删除关联的单元格数据）
    await prisma.row.delete({
      where: { id: rowId },
    });

    // 更新项目的 updatedAt
    await prisma.project.update({
      where: { id: projectId },
      data: { updatedAt: new Date() },
    });

    // 广播行删除事件
    projectEventBus.emit(projectId, 'rows-removed', { ids: [rowId] });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Failed to delete row:', error);
    const errorMessage = error instanceof Error ? error.message : 'Failed to delete row';
    return NextResponse.json({ error: errorMessage }, { status: 500 });
  }
}

// 添加行
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id: projectId } = await params;
    const userId = getAuthenticatedUserId(request);

    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // IDOR 防护：验证用户是否有编辑此项目的权限
    const canEdit = await checkEditPermission(userId, projectId);
    if (!canEdit) {
      return NextResponse.json({ error: 'Access denied' }, { status: 403 });
    }

    const body = await request.json();
    const { rowId, cells, afterRowId } = body;

    if (!rowId) {
      return NextResponse.json({ error: 'rowId is required' }, { status: 400 });
    }

    // 检查行是否已存在
    const existingRow = await prisma.row.findUnique({
      where: { id: rowId },
    });

    if (existingRow) {
      // 行已存在，静默返回成功（可能是重复请求）
      return NextResponse.json({ success: true, rowId, skipped: true });
    }

    let newOrder: number;

    if (afterRowId) {
      // 在指定行后插入
      const afterRow = await prisma.row.findUnique({
        where: { id: afterRowId },
        select: { order: true },
      });

      if (afterRow) {
        // 获取 afterRow 后面的第一行
        const nextRow = await prisma.row.findFirst({
          where: {
            projectId,
            order: { gt: afterRow.order },
          },
          orderBy: { order: 'asc' },
          select: { order: true },
        });

        if (nextRow) {
          // 在两行之间插入，取中间值
          newOrder = (afterRow.order + nextRow.order) / 2;
        } else {
          // 在最后一行后面插入
          newOrder = afterRow.order + 1;
        }
      } else {
        // afterRowId 不存在，放到最后
        const lastRow = await prisma.row.findFirst({
          where: { projectId },
          orderBy: { order: 'desc' },
        });
        newOrder = (lastRow?.order ?? -1) + 1;
      }
    } else {
      // 没有指定位置，放到最后
      const lastRow = await prisma.row.findFirst({
        where: { projectId },
        orderBy: { order: 'desc' },
      });
      newOrder = (lastRow?.order ?? -1) + 1;
    }

    // 创建行
    await prisma.row.create({
      data: {
        id: rowId,
        projectId,
        order: newOrder,
      },
    });

    // 如果有单元格数据，创建单元格
    if (cells && Array.isArray(cells) && cells.length > 0) {
      // 过滤掉已存在的单元格
      const existingCells = await prisma.cellData.findMany({
        where: {
          rowId,
          fieldId: { in: cells.map((c: { fieldId: string }) => c.fieldId) },
        },
        select: { fieldId: true },
      });
      const existingFieldIds = new Set(existingCells.map((c) => c.fieldId));
      const newCells = cells.filter((c: { fieldId: string }) => !existingFieldIds.has(c.fieldId));

      if (newCells.length > 0) {
        await prisma.cellData.createMany({
          data: newCells.map((cell: { fieldId: string; value: string }) => ({
            rowId,
            fieldId: cell.fieldId,
            value: cell.value || '',
          })),
        });
      }
    }

    // 更新项目的 updatedAt
    await prisma.project.update({
      where: { id: projectId },
      data: { updatedAt: new Date() },
    });

    // 广播行添加事件
    projectEventBus.emit(projectId, 'rows-added', { ids: [rowId] });

    return NextResponse.json({ success: true, rowId });
  } catch (error) {
    console.error('Failed to add row:', error);
    const errorMessage = error instanceof Error ? error.message : 'Failed to add row';
    return NextResponse.json({ error: errorMessage }, { status: 500 });
  }
}
