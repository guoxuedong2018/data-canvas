import { clearAccessCache } from '@/app/api/projects/[id]/rows/route';
import { getAuthenticatedUserId } from '@/lib/auth';
import prisma from '@/lib/prisma';
import { projectEventBus } from '@/lib/serverEvents';
import { type NextRequest, NextResponse } from 'next/server';

// 接受邀请加入项目
export async function POST(request: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  try {
    const { token } = await params;
    const userId = getAuthenticatedUserId(request);

    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // 查询邀请链接
    const inviteLink = await prisma.projectInviteLink.findUnique({
      where: { token },
      include: {
        project: {
          select: {
            id: true,
            name: true,
          },
        },
      },
    });

    if (!inviteLink) {
      return NextResponse.json(
        {
          success: false,
          error: 'Invite link not found',
        },
        { status: 404 },
      );
    }

    // 检查链接是否有效
    if (!inviteLink.isActive) {
      return NextResponse.json(
        {
          success: false,
          error: 'Invite link has been disabled',
        },
        { status: 400 },
      );
    }

    if (inviteLink.expiresAt && new Date() > inviteLink.expiresAt) {
      return NextResponse.json(
        {
          success: false,
          error: 'Invite link has expired',
        },
        { status: 400 },
      );
    }

    if (inviteLink.maxUses && inviteLink.useCount >= inviteLink.maxUses) {
      return NextResponse.json(
        {
          success: false,
          error: 'Invite link has reached maximum uses',
        },
        { status: 400 },
      );
    }

    // 检查用户是否已是项目成员
    const existingMember = await prisma.projectMember.findUnique({
      where: {
        projectId_userId: {
          projectId: inviteLink.projectId,
          userId,
        },
      },
    });

    if (existingMember) {
      return NextResponse.json({
        success: true,
        data: {
          projectId: inviteLink.projectId,
          role: existingMember.role,
          alreadyMember: true,
        },
      });
    }

    // 获取用户信息
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { email: true, name: true },
    });

    if (!user) {
      return NextResponse.json(
        {
          success: false,
          error: 'User not found',
        },
        { status: 404 },
      );
    }

    // 使用事务添加成员并更新使用次数
    await prisma.$transaction([
      // 添加为项目成员（默认 editor 角色）
      prisma.projectMember.create({
        data: {
          projectId: inviteLink.projectId,
          userId,
          role: 'editor',
        },
      }),
      // 更新使用次数
      prisma.projectInviteLink.update({
        where: { id: inviteLink.id },
        data: { useCount: { increment: 1 } },
      }),
    ]);

    // 清除该用户对该项目的权限缓存，确保后续请求能获取到最新权限
    clearAccessCache(inviteLink.projectId, userId);

    // 广播成员加入事件，通知其他用户实时更新成员列表
    projectEventBus.emit(inviteLink.projectId, 'member-added', {
      userId,
      role: 'editor',
      userName: user.name || user.email,
    });

    return NextResponse.json({
      success: true,
      data: {
        projectId: inviteLink.projectId,
        role: 'editor',
        alreadyMember: false,
      },
    });
  } catch (error) {
    console.error('Failed to accept invite:', error);
    return NextResponse.json({ error: 'Failed to accept invite' }, { status: 500 });
  }
}
