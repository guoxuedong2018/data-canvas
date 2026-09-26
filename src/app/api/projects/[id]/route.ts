import { checkEditPermission, getAuthenticatedUserId } from '@/lib/auth';
import prisma from '@/lib/prisma';
import { getCachedProjectMeta, invalidateProjectCache, setCachedProjectMeta } from '@/lib/projectCache';
import { projectEventBus } from '@/lib/serverEvents';
import type { DataRow, FieldDefinition, HistoryEntry, ProjectMember, ViewConfig } from '@/types';
import { Prisma } from '@prisma/client';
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
        return NextResponse.json(cached);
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

    return NextResponse.json(result);
  } catch (error) {
    console.error('Failed to fetch project:', error);
    return NextResponse.json({ error: 'Failed to fetch project' }, { status: 500 });
  }
}

// 更新项目
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const userId = getAuthenticatedUserId(request);

    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // IDOR 防护：验证用户是否有编辑此项目的权限
    const canEdit = await checkEditPermission(userId, id);
    if (!canEdit) {
      return NextResponse.json({ error: 'Access denied' }, { status: 403 });
    }

    const body = await request.json();
    const { name, fields, data, views, currentView } = body;

    // 读取原始快照用于计算差异
    const before = await prisma.project.findUnique({
      where: { id },
      include: { fields: true, rows: { include: { cells: true } }, views: true },
    });

    // 开始事务,增加超时时间
    const result = await prisma.$transaction(
      async (tx) => {
        // 更新项目基本信息
        const updateData: any = { updatedAt: new Date() };
        if (name) updateData.name = name;
        if (currentView) updateData.currentView = currentView;

        await tx.project.update({
          where: { id },
          data: updateData,
        });

        // 更新字段
        if (fields) {
          // 删除旧字段
          await tx.field.deleteMany({ where: { projectId: id } });

          // 批量创建新字段
          const fieldData = fields.map((f: FieldDefinition, i: number) => ({
            id: f.id,
            projectId: id,
            name: f.name,
            type: f.type,
            componentType: f.componentType,
            width: f.width || 200,
            config: f.config || null, // PostgreSQL Json 类型直接存储对象
            layoutX: f.layout?.x || 0,
            layoutY: f.layout?.y || 0,
            layoutW: f.layout?.w || 4,
            layoutH: f.layout?.h || 4,
            order: i,
            isPinned: Boolean(f.isPinned),
          }));

          // 使用 createMany 批量插入
          await tx.field.createMany({
            data: fieldData,
          });
        }

        // 更新数据行
        if (data) {
          // 删除旧数据
          await tx.row.deleteMany({ where: { projectId: id } });

          // 批量创建行（分批处理，每批 500 行）
          const BATCH_SIZE = 500;
          const rowData = data.map((row: DataRow, i: number) => ({
            id: row.id,
            projectId: id,
            order: i,
          }));

          for (let i = 0; i < rowData.length; i += BATCH_SIZE) {
            const batch = rowData.slice(i, i + BATCH_SIZE);
            await tx.row.createMany({ data: batch });
          }

          // 批量创建单元格数据（分批处理，每批 5000 个单元格）
          const CELL_BATCH_SIZE = 5000;
          const cellData: Array<{ rowId: string; fieldId: string; value: string }> = [];
          const fieldIds = fields ? fields.map((f: FieldDefinition) => f.id) : [];

          for (const row of data as DataRow[]) {
            const rowFieldIds = fieldIds.length > 0 ? fieldIds : Object.keys(row).filter((k) => k !== 'id');

            for (const fieldId of rowFieldIds) {
              const cellValue = row[fieldId];
              if (cellValue !== undefined) {
                let valueStr: string;
                if (Array.isArray(cellValue) || (typeof cellValue === 'object' && cellValue !== null)) {
                  valueStr = JSON.stringify(cellValue);
                } else if (cellValue === null) {
                  valueStr = '';
                } else {
                  valueStr = String(cellValue);
                }
                cellData.push({
                  rowId: row.id,
                  fieldId,
                  value: valueStr,
                });
              }
            }
          }

          // 分批插入单元格
          for (let i = 0; i < cellData.length; i += CELL_BATCH_SIZE) {
            const batch = cellData.slice(i, i + CELL_BATCH_SIZE);
            await tx.cellData.createMany({ data: batch });
          }
        }

        // 更新视图
        if (views) {
          await tx.view.deleteMany({ where: { projectId: id } });

          const viewData = (views as ViewConfig[]).map((v) => ({
            id: v.id,
            projectId: id,
            name: v.name,
            icon: v.icon,
            visibleFields: v.visibleFields || [], // PostgreSQL Json 类型直接存储数组
            sortBy: v.sortBy,
            filterBy: (v.filterBy || Prisma.JsonNull) as any,
          }));

          await tx.view.createMany({
            data: viewData,
          });
        }

        // 获取更新后的项目（不加载行数据，避免大数据集超时）
        return tx.project.findUnique({
          where: { id },
          include: {
            owner: { select: { id: true, name: true, email: true, avatar: true } },
            members: {
              include: {
                user: { select: { id: true, name: true, email: true, avatar: true } },
              },
            },
            fields: { orderBy: { order: 'asc' } },
            // 不在事务中加载所有行，改为只获取计数
            _count: { select: { rows: true } },
            views: true,
            // 历史记录只返回元数据，快照按需加载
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
        });
      },
      {
        maxWait: 15000, // 等待获取连接的最大时间(15秒)
        timeout: 60000, // 事务超时时间(60秒，支持大批量导入)
      },
    );

    // 计算差异并广播事件（简化版，避免大数据集性能问题）
    try {
      const after = result!;

      // 字段变更
      const beforeFieldIds = new Set((before?.fields || []).map((f: any) => f.id));
      const afterFieldIds = new Set((after?.fields || []).map((f: any) => f.id));
      const fieldsAdded = [...afterFieldIds].filter((id) => !beforeFieldIds.has(id));
      const fieldsRemoved = [...beforeFieldIds].filter((id) => !afterFieldIds.has(id));
      if (fieldsAdded.length) projectEventBus.emit(id, 'fields-added', { ids: fieldsAdded });
      if (fieldsRemoved.length) projectEventBus.emit(id, 'fields-removed', { ids: fieldsRemoved });

      // 行变更：如果有 data 参数，说明是批量导入，直接广播刷新事件
      if (data) {
        projectEventBus.emit(id, 'data-imported', { rowCount: data.length });
      } else {
        // 单行变更场景（非批量导入）
        const beforeRowIds = new Set((before?.rows || []).map((r: any) => r.id));
        const afterRowCount = (after as any)?._count?.rows || 0;
        const beforeRowCount = before?.rows?.length || 0;
        if (afterRowCount !== beforeRowCount) {
          projectEventBus.emit(id, 'rows-changed', { before: beforeRowCount, after: afterRowCount });
        }
      }

      // 视图变更
      const beforeViews = new Map((before?.views || []).map((v: any) => [v.id, v]));
      for (const v of after?.views || []) {
        const bv = beforeViews.get(v.id);
        const beforeVisible = (bv?.visibleFields || []) as string[];
        const afterVisible = (v.visibleFields || []) as string[];
        const beforeSet = new Set(beforeVisible);
        const afterSet = new Set(afterVisible);
        const added = afterVisible.filter((fid: string) => !beforeSet.has(fid));
        const removed = beforeVisible.filter((fid: string) => !afterSet.has(fid));
        if (added.length || removed.length) {
          projectEventBus.emit(id, 'view-updated', { viewId: v.id, added, removed });
        }
      }

      // 当前视图变化
      if (before?.currentView !== after?.currentView) {
        projectEventBus.emit(id, 'current-view-changed', { currentView: after?.currentView });
      }
    } catch {}

    // 使缓存失效
    invalidateProjectCache(id);

    return NextResponse.json(formatProject(result!));
  } catch (error) {
    console.error('Failed to update project:', error);
    return NextResponse.json({ error: 'Failed to update project' }, { status: 500 });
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

// 辅助函数：格式化项目数据
function formatProject(project: any) {
  const fields: FieldDefinition[] = project.fields.map((f: any) => ({
    id: f.id,
    name: f.name,
    type: f.type,
    componentType: f.componentType,
    width: f.width,
    isPinned: Boolean(f.isPinned),
    config: f.config || undefined, // PostgreSQL Json 类型已是对象
    layout: {
      x: f.layoutX,
      y: f.layoutY,
      w: f.layoutW,
      h: f.layoutH,
    },
  }));

  const data: DataRow[] = (project.rows || []).map((row: any) => {
    const rowData: DataRow = { id: row.id };
    row.cells.forEach((cell: any) => {
      // 保持原始字符串值，不自动解析 JSON
      // 前端组件会根据需要自行解析和展示，避免对象被 String() 转换为 [object Object]
      rowData[cell.fieldId] = cell.value;
    });
    return rowData;
  });

  const views: ViewConfig[] = project.views.map((v: any) => ({
    id: v.id,
    name: v.name,
    icon: v.icon,
    visibleFields: v.visibleFields || [], // PostgreSQL Json 类型已是数组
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
    visualizeConfig: project.visualizeConfig || null, // PostgreSQL Json 类型已是对象
    fields,
    data,
    views,
    members,
    history,
  };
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
