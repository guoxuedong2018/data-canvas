import { NextRequest, NextResponse } from 'next/server'
import { generateAccessToken } from '@/lib/auth'

/**
 * 测试用 WebSocket Token 生成 API
 * 仅在开发/测试环境有效
 * 
 * POST /api/auth/ws-token
 * Body: { userId: string }
 * 
 * 返回: { token: string }
 */
export async function POST(request: NextRequest) {
  // 仅在非生产环境允许
  if (process.env.NODE_ENV === 'production') {
    return NextResponse.json(
      { error: '此 API 仅在开发环境可用' },
      { status: 403 }
    )
  }

  try {
    const body = await request.json()
    const { userId } = body

    if (!userId) {
      return NextResponse.json(
        { error: '缺少 userId 参数' },
        { status: 400 }
      )
    }

    // 验证 userId 是否是测试用户（monitor-user- 前缀）
    if (!userId.startsWith('monitor-user-')) {
      return NextResponse.json(
        { error: '此 API 仅支持测试用户 (monitor-user-*)' },
        { status: 400 }
      )
    }

    // 为测试用户生成 Access Token
    const token = generateAccessToken(userId)

    return NextResponse.json({ token })
  } catch (error) {
    console.error('[WS Token API] Error:', error)
    return NextResponse.json(
      { error: '生成 Token 失败' },
      { status: 500 }
    )
  }
}
