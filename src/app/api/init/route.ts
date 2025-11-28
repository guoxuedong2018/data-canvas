import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'

// 初始化测试账号
export async function POST() {
  try {
    const testAccounts = [
      { email: 'a@test.com', name: 'Alice', password: '123456' },
      { email: 'b@test.com', name: 'Bob', password: '123456' },
      { email: 'c@test.com', name: 'Charlie', password: '123456' },
    ]

    const results = []

    for (const account of testAccounts) {
      const existing = await prisma.user.findUnique({
        where: { email: account.email }
      })

      if (!existing) {
        const user = await prisma.user.create({
          data: {
            email: account.email,
            name: account.name,
            password: account.password,
            avatar: `https://api.dicebear.com/7.x/avataaars/svg?seed=${account.name.toLowerCase()}`
          }
        })
        results.push({ ...user, created: true })
      } else {
        results.push({ ...existing, created: false })
      }
    }

    return NextResponse.json({
      message: 'Test accounts initialized',
      accounts: results.map(r => ({
        email: r.email,
        name: r.name,
        created: r.created
      }))
    })
  } catch (error) {
    console.error('Failed to init test accounts:', error)
    return NextResponse.json({ error: 'Failed to init test accounts' }, { status: 500 })
  }
}

// 获取测试账号列表
export async function GET() {
  try {
    const testEmails = ['a@test.com', 'b@test.com', 'c@test.com']
    
    const users = await prisma.user.findMany({
      where: {
        email: { in: testEmails }
      },
      select: {
        email: true,
        name: true
      }
    })

    return NextResponse.json(users.map(u => ({
      email: u.email,
      name: u.name,
      password: '123456' // 测试账号密码
    })))
  } catch (error) {
    console.error('Failed to get test accounts:', error)
    return NextResponse.json({ error: 'Failed to get test accounts' }, { status: 500 })
  }
}
