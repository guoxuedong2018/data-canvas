import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { verifyPassword, generateTokenPair } from '@/lib/auth'
import { checkRateLimit, rateLimitResponse, resetRateLimit } from '@/lib/rateLimit'

// 用户登录
export async function POST(request: NextRequest) {
  try {
    // ============== 速率限制检查 ==============
    const rateLimitResult = await checkRateLimit(request, 'login')
    if (!rateLimitResult.success) {
      return rateLimitResponse(rateLimitResult.retryAfter || 60)
    }

    const body = await request.json()
    const { email, password } = body

    if (!email || !password) {
      return NextResponse.json({ error: '请输入邮箱和密码' }, { status: 400 })
    }

    const user = await prisma.user.findUnique({
      where: { email }
    })

    if (!user) {
      // 安全：不暴露用户是否存在
      return NextResponse.json({ error: '邮箱或密码错误' }, { status: 401 })
    }

    // 验证密码（支持加密和明文兼容）
    const passwordValid = await verifyPassword(password, user.password)
    if (!passwordValid) {
      return NextResponse.json({ error: '邮箱或密码错误' }, { status: 401 })
    }

    // 登录成功后重置速率限制
    await resetRateLimit(request, 'login')

    // 生成 Token 对（Access + Refresh）
    const { accessToken, refreshToken } = generateTokenPair(user.id)

    // 返回用户信息和 Token
    return NextResponse.json({
      id: user.id,
      email: user.email,
      name: user.name,
      avatar: user.avatar,
      isAdmin: user.isAdmin || false,
      token: accessToken,           // 兼容旧版
      accessToken,                  // Access Token (2h)
      refreshToken,                 // Refresh Token (7d)
    })
  } catch (error) {
    console.error('Login failed:', error)
    return NextResponse.json({ error: '登录失败' }, { status: 500 })
  }
}
