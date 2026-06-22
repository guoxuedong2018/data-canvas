import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { getAuthenticatedUserId, checkProjectAccess } from '@/lib/auth'
import { projectEventBus } from '@/lib/serverEvents'

/**
 * 检查用户是否具有 Owner 级别权限（Admin 或项目 Owner）
 */
async function checkOwnerPermission(
  userId: string,
  projectId: string
): Promise<boolean> {
  // 1. 检查是否为系统 Admin
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { isAdmin: true }
  });
  
  if (user?.isAdmin) {
    return true;
  }
  
  // 2. 检查项目级权限
  const { hasAccess, role } = await checkProjectAccess(userId, projectId);
  
  if (!hasAccess) {
    return false;
  }
  
  return role === 'owner' || role === 'admin';
}

// 添加项目成员
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: projectId } = await params
    const userId = getAuthenticatedUserId(request)
    
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    // IDOR 防护：只有 Owner 或 Admin 才能添加成员
    const isOwner = await checkOwnerPermission(userId, projectId);
    if (!isOwner) {
      return NextResponse.json(
        { error: 'Only project owners can add members' },
        { status: 403 }
      );
    }

    const body = await request.json()
    const { userEmail, role = 'editor' } = body

    // 通过邮箱查找用户
    const targetUser = await prisma.user.findUnique({
      where: { email: userEmail }
    })

    if (!targetUser) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 })
    }

    // 检查是否已经是成员
    const existingMember = await prisma.projectMember.findUnique({
      where: {
        projectId_userId: { projectId, userId: targetUser.id }
      }
    })

    if (existingMember) {
      return NextResponse.json({ error: 'User is already a member' }, { status: 400 })
    }

    // 添加成员
    const member = await prisma.projectMember.create({
      data: {
        projectId,
        userId: targetUser.id,
        role
      },
      include: {
        user: {
          select: { id: true, name: true, email: true, avatar: true }
        }
      }
    })

    // 更新项目为协作项目
    await prisma.project.update({
      where: { id: projectId },
      data: { isCollaborative: true }
    })

    projectEventBus.emit(projectId, 'member-added', { userId: member.userId, role: member.role })

    return NextResponse.json({
      userId: member.userId,
      role: member.role,
      joinedAt: member.joinedAt.toISOString(),
      user: member.user
    }, { status: 201 })
  } catch (error) {
    console.error('Failed to add member:', error)
    return NextResponse.json({ error: 'Failed to add member' }, { status: 500 })
  }
}

// 移除项目成员
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: projectId } = await params
    const userId = getAuthenticatedUserId(request)
    
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    // 检查 Owner 权限
    const isOwner = await checkOwnerPermission(userId, projectId);
    if (!isOwner) {
      return NextResponse.json(
        { error: 'Only owners can remove members' },
        { status: 403 }
      );
    }

    const { searchParams } = new URL(request.url)
    const memberId = searchParams.get('memberId')

    if (!memberId) {
      return NextResponse.json({ error: 'memberId is required' }, { status: 400 })
    }

    // 不允许移除自己
    if (memberId === userId) {
      return NextResponse.json({ error: 'Cannot remove yourself' }, { status: 400 })
    }

    // 检查目标成员是否存在
    const targetMember = await prisma.projectMember.findUnique({
      where: {
        projectId_userId: { projectId, userId: memberId }
      }
    })

    if (!targetMember) {
      return NextResponse.json({ error: 'Member not found' }, { status: 404 })
    }

    await prisma.projectMember.delete({
      where: {
        projectId_userId: { projectId, userId: memberId }
      }
    })

    // 检查剩余成员数量
    const remainingMembers = await prisma.projectMember.count({
      where: { projectId }
    })

    if (remainingMembers <= 1) {
      await prisma.project.update({
        where: { id: projectId },
        data: { isCollaborative: false }
      })
    }

    projectEventBus.emit(projectId, 'member-removed', { memberId })

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Failed to remove member:', error)
    return NextResponse.json({ error: 'Failed to remove member' }, { status: 500 })
  }
}

// 更新成员角色
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: projectId } = await params
    const userId = getAuthenticatedUserId(request)
    
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    // 检查 Owner 权限
    const isOwner = await checkOwnerPermission(userId, projectId);
    if (!isOwner) {
      return NextResponse.json(
        { error: 'Only owners can update member roles' },
        { status: 403 }
      );
    }

    const body = await request.json()
    const { memberId, role } = body as { memberId: string; role: string }

    // 验证参数
    if (!memberId || !role) {
      return NextResponse.json(
        { error: 'memberId and role are required' },
        { status: 400 }
      )
    }

    // 验证角色有效性
    if (!['owner', 'editor', 'viewer'].includes(role)) {
      return NextResponse.json(
        { error: 'Invalid role. Must be owner, editor, or viewer' },
        { status: 400 }
      )
    }

    // 检查目标成员是否存在
    const member = await prisma.projectMember.findUnique({
      where: {
        projectId_userId: { projectId, userId: memberId }
      }
    })

    if (!member) {
      return NextResponse.json(
        { error: 'Member not found' },
        { status: 404 }
      )
    }

    // 不能修改自己的角色（防止唯一 owner 降级）
    if (memberId === userId) {
      return NextResponse.json(
        { error: 'Cannot change your own role' },
        { status: 400 }
      )
    }

    // 更新角色
    const updatedMember = await prisma.projectMember.update({
      where: {
        projectId_userId: { projectId, userId: memberId }
      },
      data: { role },
      include: {
        user: {
          select: { id: true, name: true, email: true, avatar: true }
        }
      }
    })

    // 广播事件
    projectEventBus.emit(projectId, 'member-role-changed', {
      memberId,
      role,
      updatedBy: userId
    })

    return NextResponse.json({
      userId: updatedMember.userId,
      role: updatedMember.role,
      joinedAt: updatedMember.joinedAt.toISOString(),
      user: updatedMember.user
    })
  } catch (error) {
    console.error('Failed to update member role:', error)
    return NextResponse.json({ error: 'Failed to update member role' }, { status: 500 })
  }
}
