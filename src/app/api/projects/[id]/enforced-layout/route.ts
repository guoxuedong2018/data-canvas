import { getAuthenticatedUserId } from '@/lib/auth';
import prisma from '@/lib/prisma';
import { invalidateProjectCache } from '@/lib/projectCache';
import { Prisma } from '@prisma/client';
import { type NextRequest, NextResponse } from 'next/server';

/**
 * 强制布局 API
 *
 * GET: 获取当前强制布局配置
 * PUT: 设置/更新强制布局（仅 Owner）
 * DELETE: 关闭强制布局（仅 Owner）
 */

// GET: 获取强制布局配置
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id: projectId } = await params;
  const userId = getAuthenticatedUserId(request);

  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const project = await prisma.project.findUnique({
      where: { id: projectId },
      select: {
        enforcedLayout: true,
        enforcedLayoutEnabled: true,
        ownerId: true,
      },
    });

    if (!project) {
      return NextResponse.json({ error: 'Project not found' }, { status: 404 });
    }

    return NextResponse.json({
      enforcedLayout: project.enforcedLayout,
      enforcedLayoutEnabled: project.enforcedLayoutEnabled,
      isOwner: project.ownerId === userId,
    });
  } catch (error) {
    console.error('Failed to get enforced layout:', error);
    return NextResponse.json({ error: 'Failed to get enforced layout' }, { status: 500 });
  }
}

// PUT: 设置/更新强制布局（仅 Owner）
export async function PUT(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id: projectId } = await params;
  const userId = getAuthenticatedUserId(request);

  console.log('[Enforced Layout] PUT request:', { projectId, userId });

  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    // 检查是否为 Owner
    const project = await prisma.project.findUnique({
      where: { id: projectId },
      select: { ownerId: true },
    });

    console.log('[Enforced Layout] Project owner check:', { projectId, ownerId: project?.ownerId, userId });

    if (!project) {
      return NextResponse.json({ error: 'Project not found' }, { status: 404 });
    }

    if (project.ownerId !== userId) {
      return NextResponse.json(
        {
          error: 'Only project owner can set enforced layout',
          detail: { ownerId: project.ownerId, userId },
        },
        { status: 403 },
      );
    }

    const body = await request.json();
    const { enabled, layout, containers, fields, userName } = body;

    // 构建更新数据
    const updateData: Prisma.ProjectUpdateInput = {
      enforcedLayoutEnabled: enabled,
    };

    if (enabled && layout) {
      // 开启强制布局，保存布局数据
      updateData.enforcedLayout = {
        layout,
        containers: containers || [],
        fields: fields || [],
        updatedAt: new Date().toISOString(),
        updatedBy: userId,
        updatedByName: userName || 'Unknown',
      };
    } else if (!enabled) {
      // 关闭强制布局，清空布局数据（Prisma JSON null 需要特殊处理）
      updateData.enforcedLayout = Prisma.JsonNull;
    }

    const updated = await prisma.project.update({
      where: { id: projectId },
      data: updateData,
      select: {
        enforcedLayout: true,
        enforcedLayoutEnabled: true,
      },
    });

    // 清除项目缓存
    invalidateProjectCache(projectId);

    return NextResponse.json({
      success: true,
      enforcedLayout: updated.enforcedLayout,
      enforcedLayoutEnabled: updated.enforcedLayoutEnabled,
    });
  } catch (error) {
    console.error('Failed to set enforced layout:', error);
    return NextResponse.json({ error: 'Failed to set enforced layout' }, { status: 500 });
  }
}

// DELETE: 关闭强制布局（仅 Owner）
export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id: projectId } = await params;
  const userId = getAuthenticatedUserId(request);

  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    // 检查是否为 Owner
    const project = await prisma.project.findUnique({
      where: { id: projectId },
      select: { ownerId: true },
    });

    if (!project) {
      return NextResponse.json({ error: 'Project not found' }, { status: 404 });
    }

    if (project.ownerId !== userId) {
      return NextResponse.json({ error: 'Only project owner can disable enforced layout' }, { status: 403 });
    }

    await prisma.project.update({
      where: { id: projectId },
      data: {
        enforcedLayoutEnabled: false,
        enforcedLayout: Prisma.JsonNull,
      },
    });

    // 清除项目缓存
    invalidateProjectCache(projectId);

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Failed to disable enforced layout:', error);
    return NextResponse.json({ error: 'Failed to disable enforced layout' }, { status: 500 });
  }
}
