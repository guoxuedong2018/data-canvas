import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { projectEventBus } from '@/lib/serverEvents'

// 获取项目历史记录
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: projectId } = await params
    
    const history = await prisma.historyEntry.findMany({
      where: { projectId },
      orderBy: { timestamp: 'desc' },
      take: 100,
      include: {
        user: {
          select: { id: true, name: true }
        }
      }
    })

    return NextResponse.json(history.map(h => ({
      id: h.id,
      timestamp: h.timestamp.toISOString(),
      actionType: h.actionType,
      actionLabel: h.actionLabel,
      userId: h.userId,
      userName: h.user.name,
      snapshot: h.snapshot || { fields: [], data: [] } // PostgreSQL Json 类型已是对象
    })))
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

    // 放开快照大小限制：始终保存传入的完整快照
    const snapshotData = snapshot

    const entry = await prisma.historyEntry.create({
      data: {
        projectId,
        userId,
        actionType,
        actionLabel,
        snapshot: snapshotData // PostgreSQL Json 类型直接存储对象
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

    return NextResponse.json({
      id: entry.id,
      timestamp: entry.timestamp.toISOString(),
      actionType: entry.actionType,
      actionLabel: entry.actionLabel,
      userId: entry.userId,
      userName: entry.user.name,
      snapshot: snapshotData
    }, { status: 201 })

    // 广播历史更新事件
    projectEventBus.emit(projectId, 'history-updated', { id: entry.id })
  } catch (error) {
    console.error('Failed to add history:', error)
    return NextResponse.json({ error: 'Failed to add history' }, { status: 500 })
  }
}
