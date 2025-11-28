import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { projectEventBus } from '@/lib/serverEvents'

// 添加项目成员
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: projectId } = await params
    const userId = request.headers.get('x-user-id')
    
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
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
    const userId = request.headers.get('x-user-id')
    
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const { searchParams } = new URL(request.url)
    const memberId = searchParams.get('memberId')

    if (!memberId) {
      return NextResponse.json({ error: 'memberId is required' }, { status: 400 })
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
