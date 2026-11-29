import prisma from '@/lib/prisma';
import { type NextRequest, NextResponse } from 'next/server';

// 获取邀请信息（公开接口，无需登录）
export async function GET(_request: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  try {
    const { token } = await params;

    // 查询邀请链接
    const inviteLink = await prisma.projectInviteLink.findUnique({
      where: { token },
      include: {
        project: {
          select: {
            id: true,
            name: true,
            _count: {
              select: {
                rows: true,
                members: true,
              },
            },
          },
        },
      },
    });

    if (!inviteLink) {
      return NextResponse.json(
        {
          success: false,
          error: 'Invite link not found',
          data: {
            isValid: false,
            invalidReason: 'not_found',
          },
        },
        { status: 404 },
      );
    }

    // 获取邀请人信息
    const inviter = await prisma.user.findUnique({
      where: { id: inviteLink.createdBy },
      select: {
        id: true,
        name: true,
        avatar: true,
      },
    });

    // 检查链接是否有效
    let isValid = true;
    let invalidReason: string | null = null;

    if (!inviteLink.isActive) {
      isValid = false;
      invalidReason = 'disabled';
    } else if (inviteLink.expiresAt && new Date() > inviteLink.expiresAt) {
      isValid = false;
      invalidReason = 'expired';
    } else if (inviteLink.maxUses && inviteLink.useCount >= inviteLink.maxUses) {
      isValid = false;
      invalidReason = 'max_uses';
    }

    return NextResponse.json({
      success: true,
      data: {
        projectId: inviteLink.project.id,
        projectName: inviteLink.project.name,
        rowCount: inviteLink.project._count.rows,
        memberCount: inviteLink.project._count.members,
        inviter: inviter || { id: '', name: 'Unknown', avatar: null },
        expiresAt: inviteLink.expiresAt,
        isValid,
        invalidReason,
      },
    });
  } catch (error) {
    console.error('Failed to get invite info:', error);
    return NextResponse.json({ error: 'Failed to get invite info' }, { status: 500 });
  }
}
