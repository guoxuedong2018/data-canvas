import { checkEditPermission, getAuthenticatedUserId } from '@/lib/auth';
import prisma from '@/lib/prisma';
import { projectEventBus } from '@/lib/serverEvents';
import { type NextRequest, NextResponse } from 'next/server';

// 更新单元格数据
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id: projectId } = await params;
    const userId = getAuthenticatedUserId(request);

    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // IDOR 防护：验证用户是否有编辑此项目的权限（viewer 只读，与批量接口一致）
    const canEdit = await checkEditPermission(userId, projectId);
    if (!canEdit) {
      return NextResponse.json({ error: 'Access denied' }, { status: 403 });
    }

    const body = await request.json();
    const { rowId, fieldId, value } = body;

    // 必须是字符串：下面的归属查询会把对象当作 Prisma 过滤条件
    if (!rowId || !fieldId || typeof rowId !== 'string' || typeof fieldId !== 'string') {
      return NextResponse.json({ error: 'rowId and fieldId are required' }, { status: 400 });
    }

    // 跨项目 IDOR 防护：rowId 和 fieldId 必须都属于当前项目
    const [row, field] = await Promise.all([
      prisma.row.findFirst({ where: { id: rowId, projectId }, select: { id: true } }),
      prisma.field.findFirst({ where: { id: fieldId, projectId }, select: { id: true } }),
    ]);

    if (!row || !field) {
      // 属于其他项目 → 拒绝；完全不存在（行/字段刚被并发删除）→ 沿用原有的静默跳过
      const [foreignRow, foreignField] = await Promise.all([
        row ? null : prisma.row.findUnique({ where: { id: rowId }, select: { id: true } }),
        field ? null : prisma.field.findUnique({ where: { id: fieldId }, select: { id: true } }),
      ]);
      if (foreignRow || foreignField) {
        return NextResponse.json({ error: 'rowId or fieldId does not belong to this project' }, { status: 403 });
      }
      return NextResponse.json({ success: true, skipped: true });
    }

    // 处理值的序列化
    let serializedValue: string;
    if (value === null || value === undefined) {
      serializedValue = '';
    } else if (typeof value === 'object') {
      serializedValue = JSON.stringify(value);
    } else {
      serializedValue = String(value);
    }

    // 直接更新（单元格锁已在客户端处理并发）
    try {
      await prisma.cellData.upsert({
        where: { rowId_fieldId: { rowId, fieldId } },
        update: { value: serializedValue },
        create: {
          rowId,
          fieldId,
          value: serializedValue,
        },
      });

      // 异步更新项目 updatedAt
      prisma.project
        .update({
          where: { id: projectId },
          data: { updatedAt: new Date() },
        })
        .catch(() => {});

      // 广播单元格更新事件
      projectEventBus.emit(projectId, 'cell-updated', { rowId, fieldId });

      return NextResponse.json({ success: true });
    } catch (e: unknown) {
      const error = e as { code?: string };
      // 外键约束失败（行已被删除）时静默忽略
      if (error.code === 'P2003' || error.code === 'P2025') {
        return NextResponse.json({ success: true, skipped: true });
      }
      throw e;
    }
  } catch (error) {
    console.error('Failed to update cell:', error);
    const errorMessage = error instanceof Error ? error.message : 'Failed to update cell';
    return NextResponse.json({ error: errorMessage }, { status: 500 });
  }
}
