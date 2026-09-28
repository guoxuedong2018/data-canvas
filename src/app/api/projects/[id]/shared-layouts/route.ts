import { checkEditPermission, checkProjectAccess, getAuthenticatedUserId } from '@/lib/auth';
import prisma from '@/lib/prisma';
import { type NextRequest, NextResponse } from 'next/server';

// GET: 获取项目所有共享布局
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id: projectId } = await params;
  const userId = getAuthenticatedUserId(request);

  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  // IDOR 防护：验证用户是否有权访问此项目
  const { hasAccess } = await checkProjectAccess(userId, projectId);
  if (!hasAccess) {
    return NextResponse.json({ error: 'Access denied' }, { status: 403 });
  }

  try {
    const sharedLayouts = await prisma.sharedLayout.findMany({
      where: { projectId },
      orderBy: { updatedAt: 'desc' },
    });

    return NextResponse.json(sharedLayouts);
  } catch (error) {
    console.error('Failed to fetch shared layouts:', error);
    return NextResponse.json({ error: 'Failed to fetch shared layouts' }, { status: 500 });
  }
}

// POST: 创建或更新共享布局
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id: projectId } = await params;
  const userId = getAuthenticatedUserId(request);

  if (!userId) {
    return NextResponse.json({ error: 'User ID required' }, { status: 401 });
  }

  // IDOR 防护：验证用户是否有编辑此项目的权限
  const canEdit = await checkEditPermission(userId, projectId);
  if (!canEdit) {
    return NextResponse.json({ error: 'Access denied' }, { status: 403 });
  }

  try {
    const body = await request.json();
    const { layoutData, userName } = body;

    if (!layoutData) {
      return NextResponse.json({ error: 'Layout data required' }, { status: 400 });
    }

    // 使用 upsert 创建或更新
    const sharedLayout = await prisma.sharedLayout.upsert({
      where: {
        projectId_userId: {
          projectId,
          userId,
        },
      },
      update: {
        layoutData,
        userName: userName || 'Unknown',
        updatedAt: new Date(),
      },
      create: {
        projectId,
        userId,
        userName: userName || 'Unknown',
        layoutData,
      },
    });

    return NextResponse.json(sharedLayout);
  } catch (error: unknown) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    const errorStack = error instanceof Error ? error.stack : '';
    console.error('Failed to save shared layout:', errorMessage, errorStack);
    return NextResponse.json(
      {
        error: 'Failed to save shared layout',
        details: errorMessage,
      },
      { status: 500 },
    );
  }
}

// DELETE: 删除共享布局
export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id: projectId } = await params;
  const userId = getAuthenticatedUserId(request);

  if (!userId) {
    return NextResponse.json({ error: 'User ID required' }, { status: 401 });
  }

  // IDOR 防护：验证用户是否有编辑此项目的权限
  const canEdit = await checkEditPermission(userId, projectId);
  if (!canEdit) {
    return NextResponse.json({ error: 'Access denied' }, { status: 403 });
  }

  try {
    await prisma.sharedLayout.delete({
      where: {
        projectId_userId: {
          projectId,
          userId,
        },
      },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Failed to delete shared layout:', error);
    return NextResponse.json({ error: 'Failed to delete shared layout' }, { status: 500 });
  }
}
