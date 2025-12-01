import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { projectEventBus } from '@/lib/serverEvents'

// 快照大小阈值（字段数 * 行数）
const SNAPSHOT_SIZE_THRESHOLD = 500 // 超过 500 个单元格时只保存摘要

// 获取项目历史记录（不包含快照，按需加载）
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: projectId } = await params
    const { searchParams } = new URL(request.url)
    const historyId = searchParams.get('historyId')
    
    // 如果指定了 historyId，则返回该条记录的完整快照
    if (historyId) {
      const entry = await prisma.historyEntry.findUnique({
        where: { id: historyId },
        include: {
          user: { select: { id: true, name: true } }
        }
      })
      
      if (!entry || entry.projectId !== projectId) {
        return NextResponse.json({ error: 'History entry not found' }, { status: 404 })
      }
      
      return NextResponse.json({
        id: entry.id,
        timestamp: entry.timestamp.toISOString(),
        actionType: entry.actionType,
        actionLabel: entry.actionLabel,
        userId: entry.userId,
        userName: entry.user.name,
        snapshot: entry.snapshot || { fields: [], data: [] }
      })
    }
    
    // 列表查询：不返回快照内容，只返回元数据
    const history = await prisma.historyEntry.findMany({
      where: { projectId },
      orderBy: { timestamp: 'desc' },
      take: 100,
      select: {
        id: true,
        timestamp: true,
        actionType: true,
        actionLabel: true,
        userId: true,
        user: { select: { name: true } },
        // 只获取快照的摘要信息（通过 Prisma 的 JSON 路径查询不可用，需要后处理）
        snapshot: true
      }
    })

    // 返回列表时只包含摘要信息
    return NextResponse.json(history.map(h => {
      const snap = h.snapshot as { fields?: unknown[]; data?: unknown[] } | null
      return {
        id: h.id,
        timestamp: h.timestamp.toISOString(),
        actionType: h.actionType,
        actionLabel: h.actionLabel,
        userId: h.userId,
        userName: h.user.name,
        // 列表中不返回完整快照，只返回统计信息
        snapshotSummary: {
          fieldsCount: snap?.fields?.length || 0,
          rowsCount: snap?.data?.length || 0
        }
      }
    }))
  } catch (error) {
    console.error('Failed to fetch history:', error)
    return NextResponse.json({ error: 'Failed to fetch history' }, { status: 500 })
  }
}

// 添加历史记录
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
    const { actionType, actionLabel, snapshot } = body

    // B: 限制快照大小 - 超过阈值时只保存摘要
    let snapshotData = snapshot
    const fieldsCount = snapshot?.fields?.length || 0
    const rowsCount = snapshot?.data?.length || 0
    const totalCells = fieldsCount * rowsCount
    
    if (totalCells > SNAPSHOT_SIZE_THRESHOLD) {
      // 超过阈值：只保存字段定义和前 50 行数据作为预览
      snapshotData = {
        fields: snapshot.fields,
        data: snapshot.data?.slice(0, 50) || [],
        _truncated: true,
        _originalRowCount: rowsCount
      }
      console.log(`History snapshot truncated: ${rowsCount} rows -> 50 rows (threshold: ${SNAPSHOT_SIZE_THRESHOLD} cells)`)
    }

    const entry = await prisma.historyEntry.create({
      data: {
        projectId,
        userId,
        actionType,
        actionLabel,
        snapshot: snapshotData
      },
      include: {
        user: { select: { id: true, name: true } }
      }
    })

    // 清理旧历史记录，只保留最近100条
    const oldEntries = await prisma.historyEntry.findMany({
      where: { projectId },
      orderBy: { timestamp: 'desc' },
      skip: 100,
      select: { id: true }
    })

    if (oldEntries.length > 0) {
      await prisma.historyEntry.deleteMany({
        where: {
          id: { in: oldEntries.map(e => e.id) }
        }
      })
    }

    // C: 修复 broadcast 位置 - 在 return 之前执行
    projectEventBus.emit(projectId, 'history-updated', { id: entry.id })

    return NextResponse.json({
      id: entry.id,
      timestamp: entry.timestamp.toISOString(),
      actionType: entry.actionType,
      actionLabel: entry.actionLabel,
      userId: entry.userId,
      userName: entry.user.name,
      snapshotSummary: {
        fieldsCount,
        rowsCount,
        truncated: totalCells > SNAPSHOT_SIZE_THRESHOLD
      }
    }, { status: 201 })
  } catch (error) {
    console.error('Failed to add history:', error)
    return NextResponse.json({ error: 'Failed to add history' }, { status: 500 })
  }
}
