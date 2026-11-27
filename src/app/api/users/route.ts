import { getAuthenticatedUserId, hashPassword, isStrongPassword, isValidEmail } from '@/lib/auth';
import prisma from '@/lib/prisma';
import { VerificationStoreUnavailableError, verifyCode } from '@/lib/verificationCode';
import { type NextRequest, NextResponse } from 'next/server';

// 获取所有用户（需要认证）
export async function GET(request: NextRequest) {
  try {
    // 验证请求者身份
    const userId = getAuthenticatedUserId(request);
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const users = await prisma.user.findMany({
      select: {
        id: true,
        email: true,
        name: true,
        avatar: true,
        createdAt: true,
        // 不返回密码和敏感信息
      },
    });
    return NextResponse.json(users);
  } catch (error) {
    console.error('Failed to fetch users:', error);
    return NextResponse.json({ error: 'Failed to fetch users' }, { status: 500 });
  }
}

// 创建用户（注册）
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { email, name, password, avatar, verificationCode } = body;

    // 输入验证
    if (!email || !name || !password) {
      return NextResponse.json({ error: '请填写完整信息' }, { status: 400 });
    }

    if (!isValidEmail(email)) {
      return NextResponse.json({ error: '邮箱格式不正确' }, { status: 400 });
    }

    const passwordCheck = isStrongPassword(password);
    if (!passwordCheck.valid) {
      return NextResponse.json({ error: passwordCheck.message }, { status: 400 });
    }

    // 黑名单检查
    const blocked = await prisma.emailBlacklist.findUnique({
      where: { email: email.toLowerCase().trim() },
    });
    if (blocked) {
      return NextResponse.json({ error: '该邮箱已被封禁' }, { status: 403 });
    }

    // 验证码校验（注册必须提供验证码）
    if (!verificationCode) {
      return NextResponse.json({ error: '请输入邮箱验证码' }, { status: 400 });
    }
    const codeResult = await verifyCode(email, verificationCode);
    if (codeResult !== true) {
      return NextResponse.json({ error: codeResult }, { status: 400 });
    }

    // 检查邮箱是否已存在
    const existingUser = await prisma.user.findUnique({
      where: { email },
    });

    if (existingUser) {
      return NextResponse.json({ error: '该邮箱已被注册' }, { status: 400 });
    }

    // 加密密码
    const hashedPassword = await hashPassword(password);

    const user = await prisma.user.create({
      data: {
        email,
        name,
        password: hashedPassword, // 存储加密后的密码
        avatar: avatar || `https://api.dicebear.com/9.x/fun-emoji/svg?seed=${encodeURIComponent(email)}`,
      },
      select: {
        id: true,
        email: true,
        name: true,
        avatar: true,
        createdAt: true,
      },
    });

    return NextResponse.json(user, { status: 201 });
  } catch (error) {
    if (error instanceof VerificationStoreUnavailableError) {
      return NextResponse.json({ error: error.message }, { status: 503 });
    }
    console.error('Failed to create user:', error);
    return NextResponse.json({ error: 'Failed to create user' }, { status: 500 });
  }
}
