import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { projectEventBus } from '@/lib/serverEvents'

// 删除行
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: projectId } = await params
    const userId = request.headers.get('x-user-id')
    
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const { searchParams } = new URL(request.url)
    const rowId = searchParams.get('rowId')

    if (!rowId) {
      return NextResponse.json({ error: 'rowId is required' }, { status: 400 })
    }

    // 检查行是否存在
    const row = await prisma.row.findUnique({
      where: { id: rowId }
    })

    if (!row) {
      // 行不存在，可能已被删除，静默返回成功
      return NextResponse.json({ success: true, skipped: true })
    }

    // 删除行（级联删除关联的单元格数据）
    await prisma.row.delete({
      where: { id: rowId }
    })

    // 更新项目的 updatedAt
    await prisma.project.update({
      where: { id: projectId },
      data: { updatedAt: new Date() }
    })

    // 广播行删除事件
    projectEventBus.emit(projectId, 'rows-removed', { ids: [rowId] })

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Failed to delete row:', error)
    const errorMessage = error instanceof Error ? error.message : 'Failed to delete row'
    return NextResponse.json({ error: errorMessage }, { status: 500 })
  }
}

// 添加行
export async function POST(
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
    const { rowId, cells } = body

    if (!rowId) {
      return NextResponse.json({ error: 'rowId is required' }, { status: 400 })
    }

    // 检查行是否已存在
    const existingRow = await prisma.row.findUnique({
      where: { id: rowId }
    })

    if (existingRow) {
      // 行已存在，静默返回成功（可能是重复请求）
      return NextResponse.json({ success: true, rowId, skipped: true })
    }

    // 获取当前最大 order
    const lastRow = await prisma.row.findFirst({
      where: { projectId },
      orderBy: { order: 'desc' }
    })
    const newOrder = (lastRow?.order ?? -1) + 1

    // 创建行
    await prisma.row.create({
      data: {
        id: rowId,
        projectId,
        order: newOrder
      }
    })

    // 如果有单元格数据，创建单元格
    if (cells && Array.isArray(cells) && cells.length > 0) {
      // 过滤掉已存在的单元格
      const existingCells = await prisma.cellData.findMany({
        where: {
          rowId,
          fieldId: { in: cells.map((c: { fieldId: string }) => c.fieldId) }
        },
        select: { fieldId: true }
      })
      const existingFieldIds = new Set(existingCells.map(c => c.fieldId))
      const newCells = cells.filter((c: { fieldId: string }) => !existingFieldIds.has(c.fieldId))
      
      if (newCells.length > 0) {
        await prisma.cellData.createMany({
          data: newCells.map((cell: { fieldId: string; value: string }) => ({
            rowId,
            fieldId: cell.fieldId,
            value: cell.value || ''
          }))
        })
      }
    }

    // 更新项目的 updatedAt
    await prisma.project.update({
      where: { id: projectId },
      data: { updatedAt: new Date() }
    })

    // 广播行添加事件
    projectEventBus.emit(projectId, 'rows-added', { ids: [rowId] })

    return NextResponse.json({ success: true, rowId })
  } catch (error) {
    console.error('Failed to add row:', error)
    const errorMessage = error instanceof Error ? error.message : 'Failed to add row'
    return NextResponse.json({ error: errorMessage }, { status: 500 })
  }
}
