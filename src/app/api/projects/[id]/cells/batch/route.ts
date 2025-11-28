import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { projectEventBus } from '@/lib/serverEvents'

// 批量更新单元格数据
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
    const { updates } = body as { updates: Array<{ rowId: string; fieldId: string; value: any }> }

    if (!updates || !Array.isArray(updates) || updates.length === 0) {
      return NextResponse.json({ error: 'updates array is required' }, { status: 400 })
    }

    // 获取所有唯一的 rowId 和 fieldId
    const rowIds = [...new Set(updates.map(u => u.rowId))]
    const fieldIds = [...new Set(updates.map(u => u.fieldId))]

    // 批量检查行和字段是否存在
    const [existingRows, existingFields] = await Promise.all([
      prisma.row.findMany({ where: { id: { in: rowIds } }, select: { id: true } }),
      prisma.field.findMany({ where: { id: { in: fieldIds } }, select: { id: true } })
    ])

    const existingRowIds = new Set(existingRows.map(r => r.id))
    const existingFieldIds = new Set(existingFields.map(f => f.id))

    // 过滤出有效的更新
    const validUpdates = updates.filter(u => 
      existingRowIds.has(u.rowId) && existingFieldIds.has(u.fieldId)
    )

    if (validUpdates.length === 0) {
      return NextResponse.json({ success: true, updated: 0, skipped: updates.length })
    }

    // 使用事务批量更新
    await prisma.$transaction(async (tx) => {
      for (const update of validUpdates) {
        await tx.cellData.upsert({
          where: {
            rowId_fieldId: { rowId: update.rowId, fieldId: update.fieldId }
          },
          update: { value: String(update.value ?? '') },
          create: {
            rowId: update.rowId,
            fieldId: update.fieldId,
            value: String(update.value ?? '')
          }
        })
      }

      // 更新项目的 updatedAt
      await tx.project.update({
        where: { id: projectId },
        data: { updatedAt: new Date() }
      })
    })

    // 广播批量更新事件
    projectEventBus.emit(projectId, 'cells-batch-updated', { 
      count: validUpdates.length,
      updates: validUpdates.map(u => ({ rowId: u.rowId, fieldId: u.fieldId }))
    })

    return NextResponse.json({ 
      success: true, 
      updated: validUpdates.length,
      skipped: updates.length - validUpdates.length
    })
  } catch (error) {
    console.error('Failed to batch update cells:', error)
    const errorMessage = error instanceof Error ? error.message : 'Failed to batch update cells'
    return NextResponse.json({ error: errorMessage }, { status: 500 })
  }
}
