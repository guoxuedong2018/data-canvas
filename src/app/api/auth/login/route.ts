import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'

// 用户登录
export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const { email, password } = body

    if (!email || !password) {
      return NextResponse.json({ error: '请输入邮箱和密码' }, { status: 400 })
    }

    const user = await prisma.user.findUnique({
      where: { email }
    })

    if (!user) {
      return NextResponse.json({ error: '用户不存在' }, { status: 404 })
    }

    // 验证密码（生产环境需要使用 bcrypt 等）
    if (user.password !== password) {
      return NextResponse.json({ error: '密码错误' }, { status: 401 })
    }

    // 返回用户信息（不包含密码）
    return NextResponse.json({
      id: user.id,
      email: user.email,
      name: user.name,
      avatar: user.avatar,
    })
  } catch (error) {
    console.error('Login failed:', error)
    return NextResponse.json({ error: '登录失败' }, { status: 500 })
  }
}
