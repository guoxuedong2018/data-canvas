import { getAuthenticatedUserId } from '@/lib/auth';
import { getLogger } from '@/lib/log/app-logger';
import prisma from '@/lib/prisma';
import { type NextRequest, NextResponse } from 'next/server';

// 更新当前用户的个人信息（昵称）
export async function PATCH(request: NextRequest) {
  try {
    const userId = getAuthenticatedUserId(request);
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const { name } = body;

    if (!name || typeof name !== 'string' || !name.trim()) {
      return NextResponse.json({ error: '昵称不能为空' }, { status: 400 });
    }

    const trimmedName = name.trim();
    if (trimmedName.length > 50) {
      return NextResponse.json({ error: '昵称不能超过 50 个字符' }, { status: 400 });
    }

    const user = await prisma.user.update({
      where: { id: userId },
      data: { name: trimmedName },
      select: {
        id: true,
        email: true,
        name: true,
        avatar: true,
        isAdmin: true,
      },
    });

    // 同步更新当前用户的实时会话记录（冗余字段）
    await prisma.activeSession.updateMany({
      where: { userId },
      data: { userName: trimmedName },
    });

    return NextResponse.json(user);
  } catch (error) {
    getLogger().error('Failed to update profile:', error);
    return NextResponse.json({ error: 'Failed to update profile' }, { status: 500 });
  }
}
