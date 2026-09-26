import { getAuthenticatedUserId } from '@/lib/auth';
import prisma from '@/lib/prisma';
import { invalidateProjectCache } from '@/lib/projectCache';
import { projectEventBus } from '@/lib/serverEvents';
import { type NextRequest, NextResponse } from 'next/server';

/**
 * 切换项目状态：active（进行中）<-> completed（已完成）。
 * 仅项目 Owner 或管理员可操作。completed 状态用于标记作业完成（前端据此禁用数据导入）。
 */
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const userId = getAuthenticatedUserId(request);
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const { status } = body as { status?: 'active' | 'completed' };
    if (!status || !['active', 'completed'].includes(status)) {
      return NextResponse.json({ error: 'status 必须是 active 或 completed' }, { status: 400 });
    }

    const project = await prisma.project.findUnique({
      where: { id },
      select: {
        ownerId: true,
        members: { select: { userId: true, role: true } },
      },
    });
    if (!project) {
      return NextResponse.json({ error: 'Project not found' }, { status: 404 });
    }

    // 权限校验：Owner / 管理员 / role=owner 成员
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { isAdmin: true } });
    const isOwner =
      project.ownerId === userId || project.members.some((m) => m.userId === userId && m.role === 'owner');
    if (!isOwner && !user?.isAdmin) {
      return NextResponse.json({ error: '仅项目 Owner 或管理员可切换状态' }, { status: 403 });
    }

    const updated = await prisma.project.update({
      where: { id },
      data: {
        status,
        completedAt: status === 'completed' ? new Date() : null,
        completedBy: status === 'completed' ? userId : null,
      },
      select: { id: true, status: true, completedAt: true, completedBy: true },
    });

    invalidateProjectCache(id);
    // 用 SSE 消费端已处理的事件名（page.tsx / [projectId]/page.tsx 监听 project-updated），
    // 否则其他在线客户端不会刷新、状态/导入态会滞留到手动刷新。
    projectEventBus.emit(id, 'project-updated', {
      projectId: id,
      action: 'status-changed',
      status: updated.status,
      userId,
    });

    return NextResponse.json({
      status: updated.status,
      completedAt: updated.completedAt ? updated.completedAt.toISOString() : null,
      completedBy: updated.completedBy,
    });
  } catch (error) {
    console.error('Failed to update project status:', error);
    return NextResponse.json({ error: 'Failed to update project status' }, { status: 500 });
  }
}
