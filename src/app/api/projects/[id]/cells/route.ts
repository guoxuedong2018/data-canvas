import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { projectEventBus } from '@/lib/serverEvents'

// 更新单元格数据 - 优化版：直接 upsert，减少查询
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: projectId } = await params
    const userId = request.headers.get('x-user-id')
    
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const body = await request.json()
    const { rowId, fieldId, value } = body

    if (!rowId || !fieldId) {
      return NextResponse.json({ error: 'rowId and fieldId are required' }, { status: 400 })
    }

    // 优化：直接尝试 upsert，如果行/字段不存在会因外键约束失败
    // 这样大多数情况下只需要 1 次数据库操作而不是 3 次
    try {
      await prisma.cellData.upsert({
        where: {
          rowId_fieldId: { rowId, fieldId }
        },
        update: { value: String(value ?? '') },
        create: {
          rowId,
          fieldId,
          value: String(value ?? '')
        }
      })
    } catch (e: any) {
      // 外键约束失败表示行或字段不存在
      if (e.code === 'P2003' || e.code === 'P2025') {
        return NextResponse.json({ success: true, skipped: true })
      }
      throw e
    }

    // 异步更新 updatedAt，不阻塞响应
    prisma.project.update({
      where: { id: projectId },
      data: { updatedAt: new Date() }
    }).catch(() => {}) // 忽略错误

    // 广播单元格更新事件
    projectEventBus.emit(projectId, 'cell-updated', { rowId, fieldId })

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Failed to update cell:', error)
    const errorMessage = error instanceof Error ? error.message : 'Failed to update cell'
    return NextResponse.json({ error: errorMessage }, { status: 500 })
  }
}
