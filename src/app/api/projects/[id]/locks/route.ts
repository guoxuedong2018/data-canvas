/**
 * 单元格锁定管理 API
 * 
 * GET  /api/projects/[id]/locks - 获取项目所有锁定记录
 * POST /api/projects/[id]/locks - 创建锁定（仅 Owner/Admin）
 */

import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { authenticateRequest, checkProjectAccess } from '@/lib/auth';
import { projectEventBus } from '@/lib/serverEvents';
import type { CellLock, LockType } from '@/types';

// 类型定义
interface RouteParams {
  params: Promise<{ id: string }>;
}

/**
 * 检查用户是否具有 Owner 级别权限（Admin 或项目 Owner）
 */
async function checkOwnerPermission(
  userId: string,
  projectId: string
): Promise<{ isOwner: boolean; isAdmin: boolean }> {
  // 1. 检查是否为系统 Admin
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { isAdmin: true }
  });
  
  if (user?.isAdmin) {
    return { isOwner: true, isAdmin: true };
  }
  
  // 2. 检查项目级权限
  const { hasAccess, role } = await checkProjectAccess(userId, projectId);
  
  if (!hasAccess) {
    return { isOwner: false, isAdmin: false };
  }
  
  // owner 或 admin 角色
  const isOwner = role === 'owner' || role === 'admin';
  return { isOwner, isAdmin: false };
}

/**
 * GET /api/projects/[id]/locks
 * 获取项目所有锁定记录
 */
export async function GET(
  request: NextRequest,
  { params }: RouteParams
) {
  try {
    const { id: projectId } = await params;
    
    // 认证
    const auth = await authenticateRequest(request);
    if (!auth.authenticated || !auth.userId) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401 }
      );
    }
    
    // 检查项目访问权限
    const { hasAccess } = await checkProjectAccess(auth.userId, projectId);
    if (!hasAccess) {
      return NextResponse.json(
        { error: 'Access denied' },
        { status: 403 }
      );
    }
    
    // 获取锁定记录，包含创建者信息
    const locks = await prisma.cellLock.findMany({
      where: { projectId },
      orderBy: { createdAt: 'desc' }
    });
    
    // 获取创建者用户名
    const userIds = [...new Set(locks.map(l => l.createdBy))];
    const users = await prisma.user.findMany({
      where: { id: { in: userIds } },
      select: { id: true, name: true }
    });
    const userMap = new Map(users.map(u => [u.id, u.name]));
    
    // 组装返回数据
    const result: CellLock[] = locks.map(lock => ({
      id: lock.id,
      projectId: lock.projectId,
      lockType: lock.lockType as LockType,
      targetId: lock.targetId,
      createdBy: lock.createdBy,
      createdByName: userMap.get(lock.createdBy) || 'Unknown',
      createdAt: lock.createdAt.toISOString(),
      reason: lock.reason || undefined,
      batchId: lock.batchId || undefined
    }));
    
    return NextResponse.json(result);
  } catch (error) {
    console.error('[GET /locks] Error:', error);
    return NextResponse.json(
      { error: 'Failed to fetch locks' },
      { status: 500 }
    );
  }
}

/**
 * POST /api/projects/[id]/locks
 * 创建锁定（仅 Owner/Admin）
 */
export async function POST(
  request: NextRequest,
  { params }: RouteParams
) {
  try {
    const { id: projectId } = await params;
    
    // 认证
    const auth = await authenticateRequest(request);
    if (!auth.authenticated || !auth.userId) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401 }
      );
    }
    
    // 检查 Owner 权限
    const { isOwner } = await checkOwnerPermission(auth.userId, projectId);
    if (!isOwner) {
      return NextResponse.json(
        { error: 'Only owners can create locks' },
        { status: 403 }
      );
    }
    
    // 解析请求体
    const body = await request.json();
    const { lockType, targetId, reason } = body as {
      lockType: LockType;
      targetId: string;
      reason?: string;
    };
    
    // 验证参数
    if (!lockType || !targetId) {
      return NextResponse.json(
        { error: 'lockType and targetId are required' },
        { status: 400 }
      );
    }
    
    if (!['row', 'column', 'cell'].includes(lockType)) {
      return NextResponse.json(
        { error: 'Invalid lockType. Must be row, column, or cell' },
        { status: 400 }
      );
    }
    
    // 验证目标是否存在
    if (lockType === 'row') {
      const row = await prisma.row.findFirst({
        where: { id: targetId, projectId }
      });
      if (!row) {
        return NextResponse.json(
          { error: 'Row not found' },
          { status: 404 }
        );
      }
    } else if (lockType === 'column') {
      const field = await prisma.field.findFirst({
        where: { id: targetId, projectId }
      });
      if (!field) {
        return NextResponse.json(
          { error: 'Field not found' },
          { status: 404 }
        );
      }
    }
    
    // 创建锁定（使用 upsert 防止重复）
    const lock = await prisma.cellLock.upsert({
      where: {
        projectId_lockType_targetId: {
          projectId,
          lockType,
          targetId
        }
      },
      update: {
        reason,
        createdBy: auth.userId,
        createdAt: new Date()
      },
      create: {
        projectId,
        lockType,
        targetId,
        createdBy: auth.userId,
        reason
      }
    });
    
    // 获取创建者用户名
    const user = await prisma.user.findUnique({
      where: { id: auth.userId },
      select: { name: true }
    });
    
    const result: CellLock = {
      id: lock.id,
      projectId: lock.projectId,
      lockType: lock.lockType as LockType,
      targetId: lock.targetId,
      createdBy: lock.createdBy,
      createdByName: user?.name || 'Unknown',
      createdAt: lock.createdAt.toISOString(),
      reason: lock.reason || undefined,
      batchId: lock.batchId || undefined
    };
    
    // 广播锁定事件给所有在线用户
    projectEventBus.emit(projectId, 'lock-added', result);
    
    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    console.error('[POST /locks] Error:', error);
    return NextResponse.json(
      { error: 'Failed to create lock' },
      { status: 500 }
    );
  }
}
