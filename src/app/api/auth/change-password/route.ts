import { getAuthenticatedUserId, hashPassword, isStrongPassword, verifyPassword } from '@/lib/auth';
import { getLogger } from '@/lib/log/app-logger';
import prisma from '@/lib/prisma';
import { checkRateLimit, rateLimitResponse } from '@/lib/rateLimit';
import { type NextRequest, NextResponse } from 'next/server';

/**
 * 修改密码
 * 需要认证 + 验证旧密码
 */
export async function PUT(request: NextRequest) {
  try {
    // 认证
    const userId = getAuthenticatedUserId(request);
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // 速率限制：复用 login 限制器（每分钟 5 次，防暴力猜旧密码）
    const rateLimitResult = await checkRateLimit(request, 'login');
    if (!rateLimitResult.success) {
      return rateLimitResponse(rateLimitResult.retryAfter || 60);
    }

    const body = await request.json();
    const { oldPassword, newPassword } = body;

    if (!oldPassword || !newPassword) {
      return NextResponse.json({ error: '请填写完整信息' }, { status: 400 });
    }

    // 新密码强度校验
    const passwordCheck = isStrongPassword(newPassword);
    if (!passwordCheck.valid) {
      return NextResponse.json({ error: passwordCheck.message }, { status: 400 });
    }

    // 新旧密码不能相同
    if (oldPassword === newPassword) {
      return NextResponse.json({ error: '新密码不能与旧密码相同' }, { status: 400 });
    }

    // 查询用户
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, password: true },
    });

    if (!user) {
      return NextResponse.json({ error: '用户不存在' }, { status: 404 });
    }

    // 验证旧密码
    const passwordValid = await verifyPassword(oldPassword, user.password);
    if (!passwordValid) {
      return NextResponse.json({ error: '当前密码错误' }, { status: 401 });
    }

    // 加密并更新新密码
    const hashedPassword = await hashPassword(newPassword);
    await prisma.user.update({
      where: { id: userId },
      data: { password: hashedPassword },
    });

    return NextResponse.json({ message: '密码修改成功' });
  } catch (error) {
    getLogger().error('Change password failed:', error);
    return NextResponse.json({ error: '密码修改失败' }, { status: 500 });
  }
}
