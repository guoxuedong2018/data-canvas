import { promisify } from 'node:util';
import { gzip } from 'node:zlib';
import { RowDeleteRequest, RowInsertRequest } from '@/lib/contracts/rows';
import { authorizeRead, deleteRows, errorResponse, insertRows, parseBody, requestContext } from '@/lib/operations';
import prisma from '@/lib/prisma';
import type { DataRow } from '@/types';
import { type NextRequest, NextResponse } from 'next/server';

const gzipAsync = promisify(gzip);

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
    await authorizeRead(requestContext(request, projectId));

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
    return errorResponse(error);
  }
}

// Deletes rows through the operations core, which also records the history entry.
export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id: projectId } = await params;
    const ctx = requestContext(request, projectId);
    const { rowIds } = await parseBody(request, RowDeleteRequest);
    const result = await deleteRows(ctx, rowIds);
    return NextResponse.json({ success: true, ...result });
  } catch (error) {
    return errorResponse(error);
  }
}

// Inserts rows through the operations core: `{ rows, afterRowId }`, or one row as `{ rowId, cells, afterRowId }`.
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id: projectId } = await params;
    const ctx = requestContext(request, projectId);
    const body = await parseBody(request, RowInsertRequest);
    if ('rows' in body) {
      const result = await insertRows(ctx, body);
      return NextResponse.json({ success: true, ...result });
    }
    const result = await insertRows(ctx, {
      rows: [{ id: body.rowId, cells: body.cells }],
      afterRowId: body.afterRowId,
    });
    const rowId = result.rowIds[0] ?? result.skipped[0];
    return NextResponse.json({ success: true, ...result, rowId });
  } catch (error) {
    return errorResponse(error);
  }
}
