import { NextRequest, NextResponse } from 'next/server'
import { checkProjectAccess, generateRealtimeToken, getAuthenticatedUserId } from '@/lib/auth'

/**
 * 签发项目实时通道令牌
 *
 * POST /api/projects/[id]/realtime-token
 * 认证: Authorization: Bearer <access token>
 * 返回: { token: string, expiresIn: number }  expiresIn 单位为秒
 *
 * 令牌只对该项目有效，用于两处无法直接校验成员关系的入口：
 * - SSE: /api/projects/[id]/events?token=...（EventSource 无法携带 header）
 * - WebSocket: join 消息的 projectToken 字段（WS 服务没有数据库访问）
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: projectId } = await params
    const userId = getAuthenticatedUserId(request)

    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const { hasAccess, role } = await checkProjectAccess(userId, projectId)
    if (!hasAccess) {
      return NextResponse.json({ error: 'Access denied' }, { status: 403 })
    }

    const { token, expiresIn } = generateRealtimeToken(userId, projectId, role || '')

    return NextResponse.json(
      { token, expiresIn },
      { headers: { 'Cache-Control': 'no-store' } }
    )
  } catch (error) {
    console.error('Failed to issue realtime token:', error)
    return NextResponse.json({ error: 'Failed to issue realtime token' }, { status: 500 })
  }
}
