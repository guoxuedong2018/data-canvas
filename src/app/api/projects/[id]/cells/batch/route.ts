import { checkEditPermission, getAuthenticatedUserId } from '@/lib/auth';
import prisma from '@/lib/prisma';
import { projectEventBus } from '@/lib/serverEvents';
import { type NextRequest, NextResponse } from 'next/server';

// 批量更新单元格数据 - 优化版：使用原生 SQL 批量 upsert
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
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
    const { updates } = body as { updates: Array<{ rowId: string; fieldId: string; value: any }> };

    if (!updates || !Array.isArray(updates) || updates.length === 0) {
      return NextResponse.json({ error: 'updates array is required' }, { status: 400 });
    }

    // 跨项目 IDOR 防护：验证所有 rowId 和 fieldId 属于当前项目
    const requestedRowIds = [...new Set(updates.map((u) => u.rowId))];
    const requestedFieldIds = [...new Set(updates.map((u) => u.fieldId))];

    const [validRows, validFields] = await Promise.all([
      prisma.row.findMany({
        where: { id: { in: requestedRowIds }, projectId },
        select: { id: true },
      }),
      prisma.field.findMany({
        where: { id: { in: requestedFieldIds }, projectId },
        select: { id: true },
      }),
    ]);

    const validRowIdSet = new Set(validRows.map((r) => r.id));
    const validFieldIdSet = new Set(validFields.map((f) => f.id));

    // 过滤：只保留属于当前项目的 rowId + fieldId
    const scopedUpdates = updates.filter((u) => validRowIdSet.has(u.rowId) && validFieldIdSet.has(u.fieldId));

    if (scopedUpdates.length === 0) {
      return NextResponse.json({ error: 'No valid updates for this project' }, { status: 403 });
    }

    // 优化：使用批量 upsert，减少数据库往返
    // 先准备数据
    const values = scopedUpdates.map((u) => ({
      rowId: u.rowId,
      fieldId: u.fieldId,
      value: String(u.value ?? ''),
    }));

    let successCount = 0;
    let skipCount = 0;
    const skippedItems: Array<{ rowId: string; fieldId: string; reason: string }> = [];

    // 使用事务批量操作，但分批处理避免单次事务过大
    const BATCH_SIZE = 50;
    for (let i = 0; i < values.length; i += BATCH_SIZE) {
      const batch = values.slice(i, i + BATCH_SIZE);

      try {
        await prisma.$transaction(
          batch.map((v) =>
            prisma.cellData.upsert({
              where: { rowId_fieldId: { rowId: v.rowId, fieldId: v.fieldId } },
              update: { value: v.value },
              create: { rowId: v.rowId, fieldId: v.fieldId, value: v.value },
            }),
          ),
        );
        successCount += batch.length;
      } catch (e: any) {
        // 如果批量失败（可能因为外键约束），尝试逐条处理
        for (const v of batch) {
          try {
            await prisma.cellData.upsert({
              where: { rowId_fieldId: { rowId: v.rowId, fieldId: v.fieldId } },
              update: { value: v.value },
              create: { rowId: v.rowId, fieldId: v.fieldId, value: v.value },
            });
            successCount++;
          } catch (itemError: any) {
            skipCount++;
            // 外键约束失败 = 行或字段不存在（可能被并发删除）
            if (itemError.code === 'P2003' || itemError.code === 'P2025') {
              skippedItems.push({ rowId: v.rowId, fieldId: v.fieldId, reason: 'not_found' });
            } else {
              skippedItems.push({ rowId: v.rowId, fieldId: v.fieldId, reason: 'error' });
            }
          }
        }
      }
    }

    // 异步更新项目时间戳
    prisma.project
      .update({
        where: { id: projectId },
        data: { updatedAt: new Date() },
      })
      .catch(() => {});

    // 广播批量更新事件
    if (successCount > 0) {
      projectEventBus.emit(projectId, 'cells-batch-updated', {
        count: successCount,
        updates: updates.slice(0, 100).map((u) => ({ rowId: u.rowId, fieldId: u.fieldId })),
      });
    }

    return NextResponse.json({
      success: true,
      updated: successCount,
      skipped: skipCount,
    });
  } catch (error) {
    console.error('Failed to batch update cells:', error);
    const errorMessage = error instanceof Error ? error.message : 'Failed to batch update cells';
    return NextResponse.json({ error: errorMessage }, { status: 500 });
  }
}
