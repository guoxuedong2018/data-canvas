import { getAuthenticatedUserId } from '@/lib/auth';
import { ProjectUpdateRequest } from '@/lib/contracts/projects';
import { errorResponse, parseBody, requestContext, updateProjectMeta } from '@/lib/operations';
import prisma from '@/lib/prisma';
import { getCachedProjectMeta, invalidateProjectCache, setCachedProjectMeta } from '@/lib/projectCache';
import { fileSession } from '@/lib/storage/fileAccess';
import type { FieldDefinition, HistoryEntry, ProjectMember, ViewConfig } from '@/types';
import { type NextRequest, NextResponse } from 'next/server';

// 获取单个项目
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const userId = getAuthenticatedUserId(request);
    const { searchParams } = new URL(request.url);
    // nocache 参数可以是 '1' 或时间戳
    const nocache = searchParams.has('nocache');

    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // 尝试从缓存获取（如果没有 nocache 参数）
    const cacheKey = `project:${id}:${userId}`;
    if (!nocache) {
      const cached = getCachedProjectMeta(cacheKey);
      if (cached) {
        return fileSession(NextResponse.json(cached), request);
      }
    }

    // 优化：不加载 rows，由分页 API 单独处理
    // 使用并行查询减少延迟
    const [project, rowCount] = await Promise.all([
      prisma.project.findUnique({
        where: { id },
        include: {
          owner: { select: { id: true, name: true, email: true, avatar: true } },
          members: {
            include: {
              user: { select: { id: true, name: true, email: true, avatar: true } },
            },
          },
          fields: { orderBy: { order: 'asc' } },
          // 不再加载 rows，由分页 API 处理
          views: true,
          // 历史记录只返回元数据，快照通过 /history?historyId=... 按需加载
          history: {
            orderBy: { timestamp: 'desc' },
            take: 20,
            select: {
              id: true,
              timestamp: true,
              actionType: true,
              actionLabel: true,
              userId: true,
              user: { select: { name: true } },
            },
          },
        },
      }),
      prisma.row.count({ where: { projectId: id } }),
    ]);

    if (!project) {
      return NextResponse.json({ error: 'Project not found' }, { status: 404 });
    }

    // 检查用户是否有权访问（admin 用户可访问所有项目）
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { isAdmin: true },
    });

    const hasAccess = user?.isAdmin || project.ownerId === userId || project.members.some((m) => m.userId === userId);

    if (!hasAccess) {
      return NextResponse.json({ error: 'Access denied' }, { status: 403 });
    }

    const result = formatProjectWithoutRows(project, rowCount);

    // 缓存结果
    setCachedProjectMeta(cacheKey, result);

    return fileSession(NextResponse.json(result), request);
  } catch (error) {
    console.error('Failed to fetch project:', error);
    return NextResponse.json({ error: '项目服务暂时不可用，请稍后重试' }, { status: 500 });
  }
}

// Renames the project or changes its current view; fields, rows and views have their own
// operations, and imports and rollbacks their own routes.
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = requestContext(request, (await params).id);
    return NextResponse.json(await updateProjectMeta(ctx, await parseBody(request, ProjectUpdateRequest)));
  } catch (error) {
    return errorResponse(error);
  }
}

// 删除项目
export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const userId = getAuthenticatedUserId(request);

    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // 检查用户是否是项目所有者
    const project = await prisma.project.findUnique({
      where: { id },
      select: { ownerId: true },
    });

    if (!project) {
      return NextResponse.json({ error: 'Project not found' }, { status: 404 });
    }

    if (project.ownerId !== userId) {
      return NextResponse.json({ error: 'Only owner can delete project' }, { status: 403 });
    }

    await prisma.project.delete({ where: { id } });

    // 使缓存失效
    invalidateProjectCache(id);

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Failed to delete project:', error);
    return NextResponse.json({ error: 'Failed to delete project' }, { status: 500 });
  }
}

// 辅助函数：格式化项目数据（不含行数据，用于优化后的 GET）
function formatProjectWithoutRows(project: any, rowCount: number) {
  const fields: FieldDefinition[] = project.fields.map((f: any) => ({
    id: f.id,
    name: f.name,
    type: f.type,
    componentType: f.componentType,
    width: f.width,
    isPinned: Boolean(f.isPinned),
    config: f.config || undefined,
    layout: {
      x: f.layoutX,
      y: f.layoutY,
      w: f.layoutW,
      h: f.layoutH,
    },
  }));

  const views: ViewConfig[] = project.views.map((v: any) => ({
    id: v.id,
    name: v.name,
    icon: v.icon,
    visibleFields: v.visibleFields || [],
    sortBy: v.sortBy,
    filterBy: v.filterBy || undefined,
  }));

  const members: ProjectMember[] = project.members.map((m: any) => ({
    userId: m.userId,
    role: m.role,
    joinedAt: m.joinedAt.toISOString(),
    userName: m.user?.name,
    userEmail: m.user?.email,
    avatar: m.user?.avatar,
  }));

  const history: HistoryEntry[] = (project.history || []).map((h: any) => ({
    id: h.id,
    timestamp: h.timestamp.toISOString(),
    actionType: h.actionType,
    actionLabel: h.actionLabel,
    userId: h.userId,
    userName: h.user?.name || 'Unknown',
    // snapshot 通过 /api/projects/:id/history?historyId=... 按需加载
  }));

  return {
    id: project.id,
    name: project.name,
    owner: project.ownerId,
    isCollaborative: project.isCollaborative,
    currentView: project.currentView,
    visualizeConfig: project.visualizeConfig || null,
    fields,
    data: [], // 空数组，行数据通过分页 API 加载
    views,
    members,
    history,
    // 强制布局配置
    enforcedLayout: project.enforcedLayout || null,
    enforcedLayoutEnabled: project.enforcedLayoutEnabled || false,
    // 额外元数据
    _rowCount: rowCount,
    _usePagination: true,
  };
}
