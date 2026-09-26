import { checkEditPermission, getAuthenticatedUserId } from '@/lib/auth';
import prisma from '@/lib/prisma';
import { invalidateProjectCache } from '@/lib/projectCache';
import { projectEventBus } from '@/lib/serverEvents';
import { type NextRequest, NextResponse } from 'next/server';

interface FieldConfig {
  options?: string[];
  allowMultiple?: boolean;
  [key: string]: unknown;
}

// 添加字段
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id: projectId } = await params;
    const userId = getAuthenticatedUserId(request);

    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // IDOR 防护：验证用户是否有编辑此项目的权限
    const canEdit = await checkEditPermission(userId, projectId);
    if (!canEdit) {
      return NextResponse.json({ error: 'Access denied' }, { status: 403 });
    }

    const body = await request.json();
    const { fieldId, name, type, componentType, width, config, layout, isPinned } = body;

    if (!fieldId || !name) {
      return NextResponse.json({ error: 'fieldId and name are required' }, { status: 400 });
    }

    // 检查字段是否已存在
    const existingField = await prisma.field.findUnique({
      where: { id: fieldId },
    });

    if (existingField) {
      // 字段已存在，静默返回成功
      return NextResponse.json({ success: true, fieldId, skipped: true });
    }

    // 获取当前最大 order
    const lastField = await prisma.field.findFirst({
      where: { projectId },
      orderBy: { order: 'desc' },
    });
    const newOrder = (lastField?.order ?? -1) + 1;

    // 创建字段
    await prisma.field.create({
      data: {
        id: fieldId,
        projectId,
        name,
        type: type || 'text',
        componentType: componentType || 'input',
        width: width || 200,
        config: config || null, // PostgreSQL Json 类型直接存储对象
        layoutX: layout?.x || 0,
        layoutY: layout?.y || 0,
        layoutW: layout?.w || 4,
        layoutH: layout?.h || 4,
        order: newOrder,
        isPinned: Boolean(isPinned),
      },
    });

    // 更新所有视图的 visibleFields，添加新字段
    const views = await prisma.view.findMany({
      where: { projectId },
    });

    for (const view of views) {
      const visibleFields = (view.visibleFields || []) as string[]; // PostgreSQL Json 类型已是数组
      if (!visibleFields.includes(fieldId)) {
        await prisma.view.update({
          where: { id: view.id },
          data: {
            visibleFields: [...visibleFields, fieldId],
          },
        });
      }
    }

    // 为所有现有行创建空单元格
    const rows = await prisma.row.findMany({
      where: { projectId },
      select: { id: true },
    });

    if (rows.length > 0) {
      // 检查已存在的单元格
      const existingCells = await prisma.cellData.findMany({
        where: {
          fieldId,
          rowId: { in: rows.map((r) => r.id) },
        },
        select: { rowId: true },
      });
      const existingRowIds = new Set(existingCells.map((c) => c.rowId));
      const newRows = rows.filter((r) => !existingRowIds.has(r.id));

      if (newRows.length > 0) {
        await prisma.cellData.createMany({
          data: newRows.map((row) => ({
            rowId: row.id,
            fieldId,
            value: '',
          })),
        });
      }
    }

    // 更新项目的 updatedAt
    await prisma.project.update({
      where: { id: projectId },
      data: { updatedAt: new Date() },
    });

    // 使项目缓存失效，确保其他用户获取最新数据
    invalidateProjectCache(projectId);

    // 广播字段添加事件
    projectEventBus.emit(projectId, 'fields-added', { ids: [fieldId] });

    return NextResponse.json({ success: true, fieldId });
  } catch (error) {
    console.error('Failed to add field:', error);
    const errorMessage = error instanceof Error ? error.message : 'Failed to add field';
    return NextResponse.json({ error: errorMessage }, { status: 500 });
  }
}

// 删除字段
export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id: projectId } = await params;
    const userId = getAuthenticatedUserId(request);

    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // IDOR 防护：验证用户是否有编辑此项目的权限
    const canEdit = await checkEditPermission(userId, projectId);
    if (!canEdit) {
      return NextResponse.json({ error: 'Access denied' }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const fieldId = searchParams.get('fieldId');

    if (!fieldId) {
      return NextResponse.json({ error: 'fieldId is required' }, { status: 400 });
    }

    // 跨项目 IDOR 防护：验证字段属于当前项目
    const field = await prisma.field.findFirst({
      where: { id: fieldId, projectId },
    });
    if (!field) {
      return NextResponse.json({ error: 'Field not found in this project' }, { status: 404 });
    }

    // 先删除关联的单元格数据（因为外键约束）
    await prisma.cellData.deleteMany({
      where: { fieldId },
    });

    // 删除字段 - 使用 deleteMany 避免记录不存在时抛出错误
    const deleteResult = await prisma.field.deleteMany({
      where: { id: fieldId },
    });

    // 无论是否找到记录，都继续清理视图中的字段引用
    // 从所有视图的 visibleFields 中移除该字段
    const views = await prisma.view.findMany({
      where: { projectId },
    });

    for (const view of views) {
      const visibleFields = (view.visibleFields || []) as string[]; // PostgreSQL Json 类型已是数组
      const updatedVisibleFields = visibleFields.filter((id) => id !== fieldId);
      await prisma.view.update({
        where: { id: view.id },
        data: {
          visibleFields: updatedVisibleFields,
        },
      });
    }

    // 更新项目的 updatedAt
    await prisma.project.update({
      where: { id: projectId },
      data: { updatedAt: new Date() },
    });

    // 使项目缓存失效，确保其他用户获取最新数据
    invalidateProjectCache(projectId);

    // 广播字段删除事件
    projectEventBus.emit(projectId, 'fields-removed', { ids: [fieldId] });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Failed to delete field:', error);
    const errorMessage = error instanceof Error ? error.message : 'Failed to delete field';
    return NextResponse.json({ error: errorMessage }, { status: 500 });
  }
}

// 重排序字段（PUT 方法）
export async function PUT(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id: projectId } = await params;
    const userId = getAuthenticatedUserId(request);

    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // 检查用户是否是项目所有者（只有 owner 可以调整字段顺序）
    const project = await prisma.project.findUnique({
      where: { id: projectId },
      select: { ownerId: true },
    });

    if (!project) {
      return NextResponse.json({ error: 'Project not found' }, { status: 404 });
    }

    // 检查是否是 owner 或 admin
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { isAdmin: true },
    });

    if (project.ownerId !== userId && !user?.isAdmin) {
      return NextResponse.json({ error: 'Only project owner can reorder fields' }, { status: 403 });
    }

    const body = await request.json();
    const { fieldIds } = body;

    if (!fieldIds || !Array.isArray(fieldIds)) {
      return NextResponse.json({ error: 'fieldIds array is required' }, { status: 400 });
    }

    // 使用事务批量更新字段顺序
    await prisma.$transaction(async (tx) => {
      const updatePromises = fieldIds.map((fieldId: string, index: number) =>
        tx.field.updateMany({
          where: {
            id: fieldId,
            projectId: projectId, // 确保字段属于当前项目
          },
          data: { order: index },
        }),
      );
      await Promise.all(updatePromises);

      // 更新项目的 updatedAt
      await tx.project.update({
        where: { id: projectId },
        data: { updatedAt: new Date() },
      });
    });

    // 使项目缓存失效，确保其他用户获取最新数据
    invalidateProjectCache(projectId);

    // 广播字段重排序事件
    projectEventBus.emit(projectId, 'fields-reordered', { fieldIds });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Failed to reorder fields:', error);
    const errorMessage = error instanceof Error ? error.message : 'Failed to reorder fields';
    return NextResponse.json({ error: errorMessage }, { status: 500 });
  }
}

// 更新字段
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id: projectId } = await params;
    const userId = getAuthenticatedUserId(request);

    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // IDOR 防护：验证用户是否有编辑此项目的权限
    const canEdit = await checkEditPermission(userId, projectId);
    if (!canEdit) {
      return NextResponse.json({ error: 'Access denied' }, { status: 403 });
    }

    const body = await request.json();
    const { fieldId, name, type, componentType, width, config, layout, isPinned } = body;

    if (!fieldId) {
      return NextResponse.json({ error: 'fieldId is required' }, { status: 400 });
    }

    // 检查字段是否存在
    const field = await prisma.field.findUnique({
      where: { id: fieldId },
    });

    if (!field) {
      return NextResponse.json({ error: 'Field not found' }, { status: 404 });
    }

    // 构建更新数据
    const updateData: Record<string, unknown> = {};
    if (name !== undefined) updateData.name = name;
    if (type !== undefined) updateData.type = type;
    if (componentType !== undefined) updateData.componentType = componentType;
    if (width !== undefined) updateData.width = width;
    if (config !== undefined) updateData.config = config || null; // PostgreSQL Json 类型直接存储对象
    if (layout !== undefined) {
      if (layout.x !== undefined) updateData.layoutX = layout.x;
      if (layout.y !== undefined) updateData.layoutY = layout.y;
      if (layout.w !== undefined) updateData.layoutW = layout.w;
      if (layout.h !== undefined) updateData.layoutH = layout.h;
    }
    if (isPinned !== undefined) updateData.isPinned = Boolean(isPinned);

    // 更新字段（使用 updateMany 避免记录不存在时抛出错误）
    const result = await prisma.field.updateMany({
      where: {
        id: fieldId,
        projectId: projectId, // 确保字段属于当前项目
      },
      data: updateData,
    });

    // 如果没有更新任何记录，说明字段不存在
    if (result.count === 0) {
      return NextResponse.json({ error: 'Field not found or already deleted' }, { status: 404 });
    }

    // 更新项目的 updatedAt
    await prisma.project.update({
      where: { id: projectId },
      data: { updatedAt: new Date() },
    });

    // 使项目缓存失效，确保其他用户获取最新数据
    invalidateProjectCache(projectId);

    // 广播字段更新事件
    projectEventBus.emit(projectId, 'field-updated', { fieldId });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Failed to update field:', error);
    const errorMessage = error instanceof Error ? error.message : 'Failed to update field';
    return NextResponse.json({ error: errorMessage }, { status: 500 });
  }
}
