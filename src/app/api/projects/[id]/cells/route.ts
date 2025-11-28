import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { projectEventBus } from '@/lib/serverEvents'

// 更新单元格数据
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

    // 先检查行和字段是否存在
    const [row, field] = await Promise.all([
      prisma.row.findUnique({ where: { id: rowId } }),
      prisma.field.findUnique({ where: { id: fieldId } })
    ])

    if (!row || !field) {
      // 行或字段不存在，可能被其他用户删除了，静默返回成功
      // 因为客户端会在下次 reload 时获取最新数据
      return NextResponse.json({ success: true, skipped: true })
    }

    // 更新或创建单元格
    await prisma.cellData.upsert({
      where: {
        rowId_fieldId: { rowId, fieldId }
      },
      update: { value: String(value || '') },
      create: {
        rowId,
        fieldId,
        value: String(value || '')
      }
    })

    // 更新项目的 updatedAt
    await prisma.project.update({
      where: { id: projectId },
      data: { updatedAt: new Date() }
    })

    // 广播单元格更新事件
    projectEventBus.emit(projectId, 'cell-updated', { rowId, fieldId })

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Failed to update cell:', error)
    const errorMessage = error instanceof Error ? error.message : 'Failed to update cell'
    return NextResponse.json({ error: errorMessage }, { status: 500 })
  }
}
