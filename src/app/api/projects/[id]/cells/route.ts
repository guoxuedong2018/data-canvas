import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { projectEventBus } from '@/lib/serverEvents'
import { checkProjectAccess, getAuthenticatedUserId } from '@/lib/auth'

// 更新单元格数据
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: projectId } = await params
    const userId = getAuthenticatedUserId(request)
    
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    // IDOR 防护：验证用户是否有权访问此项目
    const { hasAccess } = await checkProjectAccess(userId, projectId)
    if (!hasAccess) {
      return NextResponse.json({ error: 'Access denied' }, { status: 403 })
    }

    const body = await request.json()
    const { rowId, fieldId, value } = body

    if (!rowId || !fieldId) {
      return NextResponse.json({ error: 'rowId and fieldId are required' }, { status: 400 })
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
      prisma.project.update({
        where: { id: projectId },
        data: { updatedAt: new Date() }
      }).catch(() => {});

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
    console.error('Failed to update cell:', error)
    const errorMessage = error instanceof Error ? error.message : 'Failed to update cell'
    return NextResponse.json({ error: errorMessage }, { status: 500 })
  }
}
