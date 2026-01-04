/**
 * 单个锁定删除 API
 * 
 * DELETE /api/projects/[id]/locks/[lockId] - 删除锁定
 */

import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { authenticateRequest, checkProjectAccess } from '@/lib/auth';
import { projectEventBus } from '@/lib/serverEvents';

// 类型定义
interface RouteParams {
  params: Promise<{ id: string; lockId: string }>;
}

/**
 * DELETE /api/projects/[id]/locks/[lockId]
 * 删除锁定（仅锁定创建者或 Owner/Admin）
 */
export async function DELETE(
  request: NextRequest,
  { params }: RouteParams
) {
  try {
    const { id: projectId, lockId } = await params;
    
    // 认证
    const auth = await authenticateRequest(request);
    if (!auth.authenticated || !auth.userId) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401 }
      );
    }
    
    // 检查项目访问权限
    const { hasAccess, role } = await checkProjectAccess(auth.userId, projectId);
    if (!hasAccess) {
      return NextResponse.json(
        { error: 'Access denied' },
        { status: 403 }
      );
    }
    
    // 获取锁定记录
    const lock = await prisma.cellLock.findFirst({
      where: { id: lockId, projectId }
    });
    
    if (!lock) {
      return NextResponse.json(
        { error: 'Lock not found' },
        { status: 404 }
      );
    }
    
    // 检查是否为系统 Admin
    const user = await prisma.user.findUnique({
      where: { id: auth.userId },
      select: { isAdmin: true }
    });
    
    const isAdmin = user?.isAdmin || false;
    const isOwner = role === 'owner' || role === 'admin';
    const isCreator = lock.createdBy === auth.userId;
    
    // 只有创建者、Owner 或 Admin 可以删除锁定
    if (!isCreator && !isOwner && !isAdmin) {
      return NextResponse.json(
        { error: 'Only the lock creator or owners can delete locks' },
        { status: 403 }
      );
    }
    
    // 删除锁定
    await prisma.cellLock.delete({
      where: { id: lockId }
    });
    
    // 广播解锁事件给所有在线用户
    projectEventBus.emit(projectId, 'lock-removed', { lockId });
    
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('[DELETE /locks/[lockId]] Error:', error);
    return NextResponse.json(
      { error: 'Failed to delete lock' },
      { status: 500 }
    );
  }
}
