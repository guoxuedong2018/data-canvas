/**
 * 批量锁定管理 API
 * 
 * POST   /api/projects/[id]/locks/batch - 批量创建锁定
 * DELETE /api/projects/[id]/locks/batch - 批量删除锁定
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
 * 检查用户是否具有 Owner 级别权限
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

/**
 * POST /api/projects/[id]/locks/batch
 * 批量创建锁定（仅 Owner/Admin）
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
    const isOwner = await checkOwnerPermission(auth.userId, projectId);
    if (!isOwner) {
      return NextResponse.json(
        { error: 'Only owners can create locks' },
        { status: 403 }
      );
    }
    
    // 解析请求体
    const body = await request.json();
    const { locks, reason } = body as {
      locks: Array<{ lockType: LockType; targetId: string }>;
      reason?: string;
    };
    
    // 验证参数
    if (!Array.isArray(locks) || locks.length === 0) {
      return NextResponse.json(
        { error: 'locks array is required and cannot be empty' },
        { status: 400 }
      );
    }
    
    // 验证每个锁定项
    for (const lock of locks) {
      if (!lock.lockType || !lock.targetId) {
        return NextResponse.json(
          { error: 'Each lock must have lockType and targetId' },
          { status: 400 }
        );
      }
      if (!['row', 'column', 'cell'].includes(lock.lockType)) {
        return NextResponse.json(
          { error: `Invalid lockType: ${lock.lockType}` },
          { status: 400 }
        );
      }
    }
    
    // 生成批次 ID（用于标识同一次批量锁定操作）
    const batchId = `batch_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    
    // 批量创建锁定（使用事务）
    const createdLocks = await prisma.$transaction(
      locks.map(lock =>
        prisma.cellLock.upsert({
          where: {
            projectId_lockType_targetId: {
              projectId,
              lockType: lock.lockType,
              targetId: lock.targetId
            }
          },
          update: {
            reason,
            createdBy: auth.userId!,
            createdAt: new Date(),
            batchId  // 更新时也设置 batchId
          },
          create: {
            projectId,
            lockType: lock.lockType,
            targetId: lock.targetId,
            createdBy: auth.userId!,
            reason,
            batchId  // 批次 ID
          }
        })
      )
    );
    
    // 获取创建者用户名
    const user = await prisma.user.findUnique({
      where: { id: auth.userId },
      select: { name: true }
    });
    
    const result: CellLock[] = createdLocks.map(lock => ({
      id: lock.id,
      projectId: lock.projectId,
      lockType: lock.lockType as LockType,
      targetId: lock.targetId,
      createdBy: lock.createdBy,
      createdByName: user?.name || 'Unknown',
      createdAt: lock.createdAt.toISOString(),
      reason: lock.reason || undefined,
      batchId: lock.batchId || undefined
    }));
    
    // 广播锁定事件（逐个广播，确保客户端能逐条处理）
    for (const lock of result) {
      projectEventBus.emit(projectId, 'lock-added', lock);
    }
    
    return NextResponse.json({
      success: true,
      created: result,
      count: result.length,
      batchId  // 返回批次 ID 便于后续操作
    }, { status: 201 });
  } catch (error) {
    console.error('[POST /locks/batch] Error:', error);
    return NextResponse.json(
      { error: 'Failed to create locks' },
      { status: 500 }
    );
  }
}

/**
 * DELETE /api/projects/[id]/locks/batch
 * 批量删除锁定（仅 Owner/Admin）
 */
export async function DELETE(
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
    const isOwner = await checkOwnerPermission(auth.userId, projectId);
    if (!isOwner) {
      return NextResponse.json(
        { error: 'Only owners can delete locks in batch' },
        { status: 403 }
      );
    }
    
    // 解析请求体
    const body = await request.json();
    const { lockIds } = body as { lockIds: string[] };
    
    // 验证参数
    if (!Array.isArray(lockIds) || lockIds.length === 0) {
      return NextResponse.json(
        { error: 'lockIds array is required and cannot be empty' },
        { status: 400 }
      );
    }
    
    // 批量删除锁定（只删除属于该项目的锁定）
    const result = await prisma.cellLock.deleteMany({
      where: {
        id: { in: lockIds },
        projectId
      }
    });
    
    // 广播解锁事件（逐个广播）
    for (const lockId of lockIds) {
      projectEventBus.emit(projectId, 'lock-removed', { lockId });
    }
    
    return NextResponse.json({
      success: true,
      deletedCount: result.count
    });
  } catch (error) {
    console.error('[DELETE /locks/batch] Error:', error);
    return NextResponse.json(
      { error: 'Failed to delete locks' },
      { status: 500 }
    );
  }
}
