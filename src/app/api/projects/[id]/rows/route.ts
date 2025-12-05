import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { projectEventBus } from '@/lib/serverEvents'
import type { DataRow } from '@/types'

// ============= 权限检查缓存 =============
const accessCache = new Map<string, { hasAccess: boolean; expireAt: number }>()
const ACCESS_CACHE_TTL_MS = 10000 // 10秒缓存

function getCachedAccess(projectId: string, userId: string): boolean | null {
  const key = `${projectId}:${userId}`
  const cached = accessCache.get(key)
  if (cached && cached.expireAt > Date.now()) {
    return cached.hasAccess
  }
  accessCache.delete(key)
  return null
}

function setCachedAccess(projectId: string, userId: string, hasAccess: boolean) {
  const key = `${projectId}:${userId}`
  // 限制缓存大小
  if (accessCache.size > 5000) {
    const now = Date.now()
    for (const [k, v] of accessCache) {
      if (v.expireAt < now) accessCache.delete(k)
    }
    if (accessCache.size > 4000) accessCache.clear()
  }
  accessCache.set(key, { hasAccess, expireAt: Date.now() + ACCESS_CACHE_TTL_MS })
}

/**
 * 分页获取项目行数据 - 支持无限滚动
 * 
 * GET /api/projects/[id]/rows?cursor=xxx&limit=50
 * 
 * 参数:
 *   - cursor: 游标（上一页最后一行的 ID），首次加载不传
 *   - limit: 每页数量，默认 50
 * 
 * 返回:
 *   - rows: 行数据数组
 *   - nextCursor: 下一页游标，null 表示没有更多
 *   - total: 总行数
 *   - hasMore: 是否还有更多数据
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: projectId } = await params
    const userId = request.headers.get('x-user-id')
    
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    // 检查权限（优先使用缓存）
    let hasAccess = getCachedAccess(projectId, userId)
    
    if (hasAccess === null) {
      const project = await prisma.project.findUnique({
        where: { id: projectId },
        select: {
          id: true,
          ownerId: true,
          members: { select: { userId: true } }
        }
      })

      if (!project) {
        return NextResponse.json({ error: 'Project not found' }, { status: 404 })
      }

      hasAccess = project.ownerId === userId || 
                  project.members.some(m => m.userId === userId)
      
      setCachedAccess(projectId, userId, hasAccess)
    }
    
    if (!hasAccess) {
      return NextResponse.json({ error: 'Access denied' }, { status: 403 })
    }

    // 解析分页参数
    const { searchParams } = new URL(request.url)
    const cursor = searchParams.get('cursor') || undefined
    const limit = Math.min(parseInt(searchParams.get('limit') || '50'), 100) // 最大 100

    // 并行获取总数和行数据
    const [total, rows] = await Promise.all([
      prisma.row.count({ where: { projectId } }),
      prisma.row.findMany({
        where: { projectId },
        orderBy: { order: 'asc' },
        take: limit + 1, // 多取一条用于判断是否有下一页
        include: { cells: true },
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {})
      })
    ])

    // 判断是否有更多
    const hasMore = rows.length > limit
    const resultRows = hasMore ? rows.slice(0, limit) : rows

    // 格式化行数据
    const formattedRows: DataRow[] = resultRows.map((row) => {
      const rowData: DataRow = { id: row.id }
      row.cells.forEach((cell) => {
        // 尝试解析 JSON 数组（用于多选字段）
        let value: unknown = cell.value
        if (typeof value === 'string' && value.startsWith('[') && value.endsWith(']')) {
          try {
            value = JSON.parse(value)
          } catch {
            // 保持原始字符串
          }
        }
        rowData[cell.fieldId] = value
      })
      return rowData
    })

    // 下一页游标
    const nextCursor = hasMore && resultRows.length > 0 ? resultRows[resultRows.length - 1].id : null

    return NextResponse.json({
      rows: formattedRows,
      nextCursor,
      total,
      hasMore,
      pageSize: limit
    })
  } catch (error) {
    console.error('Failed to fetch rows:', error)
    return NextResponse.json({ error: 'Failed to fetch rows' }, { status: 500 })
  }
}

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
