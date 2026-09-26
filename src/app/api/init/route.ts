import { hashPassword } from '@/lib/auth';
import prisma from '@/lib/prisma';
import { NextResponse } from 'next/server';

// 初始化测试账号 - 仅开发环境可用
export async function POST() {
  // 生产环境禁用此接口
  if (process.env.NODE_ENV === 'production') {
    return NextResponse.json({ error: 'This endpoint is disabled in production' }, { status: 403 });
  }

  try {
    const testAccounts = [
      { email: 'a@test.com', name: 'Alice', password: '123456', isAdmin: false },
      { email: 'b@test.com', name: 'Bob', password: '123456', isAdmin: false },
      { email: 'c@test.com', name: 'Charlie', password: '123456', isAdmin: false },
      { email: 'admin@test.com', name: 'Admin', password: 'admin123', isAdmin: true },
    ];

    const results = [];

    for (const account of testAccounts) {
      const existing = await prisma.user.findUnique({
        where: { email: account.email },
      });

      if (!existing) {
        // 加密密码
        const hashedPassword = await hashPassword(account.password);

        const user = await prisma.user.create({
          data: {
            email: account.email,
            name: account.name,
            password: hashedPassword, // 存储加密后的密码
            avatar: `https://api.dicebear.com/7.x/avataaars/svg?seed=${account.name.toLowerCase()}`,
            isAdmin: account.isAdmin || false,
          },
        });
        results.push({ email: user.email, name: user.name, created: true });
      } else {
        results.push({ email: existing.email, name: existing.name, created: false });
      }
    }

    return NextResponse.json({
      message: 'Test accounts initialized',
      accounts: results,
      // 不再返回密码信息
    });
  } catch (error) {
    console.error('Failed to init test accounts:', error);
    return NextResponse.json({ error: 'Failed to init test accounts' }, { status: 500 });
  }
}

// 获取测试账号列表 - 仅开发环境可用
export async function GET() {
  // 生产环境禁用此接口
  if (process.env.NODE_ENV === 'production') {
    return NextResponse.json({ error: 'This endpoint is disabled in production' }, { status: 403 });
  }

  try {
    const testEmails = ['a@test.com', 'b@test.com', 'c@test.com', 'admin@test.com'];

    const users = await prisma.user.findMany({
      where: {
        email: { in: testEmails },
      },
      select: {
        email: true,
        name: true,
        isAdmin: true,
        // 不返回密码
      },
    });

    return NextResponse.json(
      users.map((u) => ({
        email: u.email,
        name: u.name,
        isAdmin: u.isAdmin,
        // 不再暴露密码
      })),
    );
  } catch (error) {
    console.error('Failed to get test accounts:', error);
    return NextResponse.json({ error: 'Failed to get test accounts' }, { status: 500 });
  }
}
