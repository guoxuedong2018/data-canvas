import { getAuthenticatedUserId } from '@/lib/auth';
import prisma from '@/lib/prisma';
import type { DataRow, FieldDefinition, HistoryEntry, ProjectMember, ViewConfig } from '@/types';
import { Prisma } from '@prisma/client';
import { type NextRequest, NextResponse } from 'next/server';

const projectCreateReturnArgs = Prisma.validator<Prisma.ProjectDefaultArgs>()({
  include: {
    fields: true,
    views: true,
    members: {
      include: {
        user: { select: { id: true, name: true, email: true, avatar: true } },
      },
    },
  },
});

// 轻量级查询：仅元数据，不含 rows/cells（用于项目列表）
const projectLiteArgs = Prisma.validator<Prisma.ProjectDefaultArgs>()({
  include: {
    owner: { select: { id: true, name: true, email: true, avatar: true } },
    members: {
      include: {
        user: { select: { id: true, name: true, email: true, avatar: true } },
      },
    },
    fields: { orderBy: { order: 'asc' } },
    views: true,
    // 历史记录：不包含 snapshot，只加载最近 5 条摘要
    history: {
      orderBy: { timestamp: 'desc' },
      take: 5,
      select: {
        id: true,
        timestamp: true,
        actionType: true,
        actionLabel: true,
        userId: true,
        user: { select: { id: true, name: true } },
      },
    },
    _count: { select: { rows: true } },
  },
});

// 完整查询：包含所有数据（用于单项目详情）
const projectFullArgs = Prisma.validator<Prisma.ProjectDefaultArgs>()({
  include: {
    owner: { select: { id: true, name: true, email: true, avatar: true } },
    members: {
      include: {
        user: { select: { id: true, name: true, email: true, avatar: true } },
      },
    },
    fields: { orderBy: { order: 'asc' } },
    rows: { orderBy: { order: 'asc' }, include: { cells: true } },
    views: true,
    history: {
      orderBy: { timestamp: 'desc' },
      take: 20,
      include: {
        user: { select: { id: true, name: true } },
      },
    },
  },
});

type ProjectWithCreateRelations = Prisma.ProjectGetPayload<typeof projectCreateReturnArgs>;
type ProjectWithLiteRelations = Prisma.ProjectGetPayload<typeof projectLiteArgs>;
type ProjectWithFullRelations = Prisma.ProjectGetPayload<typeof projectFullArgs>;

// 获取用户可访问的所有项目
// ?lite=true 返回轻量数据（不含 rows/cells），用于项目列表快速加载
// ?minimal=true 返回极简数据（仅 id/name/rowCount），用于侧边栏
export async function GET(request: NextRequest) {
  try {
    const userId = getAuthenticatedUserId(request);
    const isLite = request.nextUrl.searchParams.get('lite') === 'true';
    const isMinimal = request.nextUrl.searchParams.get('minimal') === 'true';

    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // 检查用户是否是 admin
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { isAdmin: true },
    });

    const whereClause = user?.isAdmin
      ? {}
      : {
          OR: [{ ownerId: userId }, { members: { some: { userId } } }],
        };

    // 极简模式：仅返回侧边栏所需数据
    if (isMinimal) {
      const projects = await prisma.project.findMany({
        where: whereClause,
        select: {
          id: true,
          name: true,
          ownerId: true,
          createdAt: true,
          _count: { select: { rows: true } },
          members: {
            select: { userId: true },
          },
        },
        orderBy: { createdAt: 'desc' },
      });
      return NextResponse.json(
        projects.map((p) => ({
          id: p.id,
          name: p.name,
          owner: p.ownerId,
          createdAt: p.createdAt.toISOString(),
          rowCount: p._count.rows,
          members: p.members.map((m) => ({ userId: m.userId })),
        })),
      );
    }

    // 根据模式选择不同的查询
    if (isLite) {
      const projects = await prisma.project.findMany({
        where: whereClause,
        include: projectLiteArgs.include,
        orderBy: { createdAt: 'desc' },
      });
      const formattedProjects = projects.map((project) => formatProjectLite(project));
      return NextResponse.json(formattedProjects);
    } else {
      const projects = await prisma.project.findMany({
        where: whereClause,
        include: projectFullArgs.include,
        orderBy: { createdAt: 'desc' },
      });
      const formattedProjects = projects.map((project) => formatProject(project));
      return NextResponse.json(formattedProjects);
    }
  } catch (error) {
    console.error('Failed to fetch projects:', error);
    return NextResponse.json({ error: 'Failed to fetch projects' }, { status: 500 });
  }
}

// 创建项目
export async function POST(request: NextRequest) {
  try {
    const userId = getAuthenticatedUserId(request);

    console.log('Creating project with userId:', userId);

    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // 检查用户是否存在
    const userExists = await prisma.user.findUnique({
      where: { id: userId },
    });

    console.log('User exists:', userExists ? 'YES' : 'NO');

    if (!userExists) {
      return NextResponse.json(
        {
          error: 'User not found. Please logout and login again.',
          details: `User ID ${userId} does not exist in database`,
        },
        { status: 400 },
      );
    }

    const body = await request.json();
    const { name } = body;

    const project: ProjectWithCreateRelations = await prisma.project.create({
      data: {
        name: name || 'New Project',
        ownerId: userId,
        members: {
          create: {
            userId,
            role: 'owner',
          },
        },
        fields: {
          create: {
            name: 'Field 1',
            type: 'text',
            componentType: 'input',
            order: 0,
            isPinned: false,
            config: {
              // PostgreSQL Json 类型直接存储对象
              tool: 'user-input',
              reasoningEffort: 'Low',
              aiCitations: false,
              prompt: '',
            },
          },
        },
        views: {
          create: {
            name: 'Main',
            visibleFields: [], // PostgreSQL Json 类型直接存储数组
          },
        },
      },
      include: projectCreateReturnArgs.include,
    });

    // 更新视图的 visibleFields 并设置为当前视图
    if (project.fields.length > 0 && project.views.length > 0) {
      await prisma.view.update({
        where: { id: project.views[0].id },
        data: {
          visibleFields: project.fields.map((f) => f.id), // PostgreSQL Json 类型直接存储数组
        },
      });

      // 设置项目的当前视图
      await prisma.project.update({
        where: { id: project.id },
        data: {
          currentView: project.views[0].id,
        },
      });
    }

    // 重新获取完整项目
    const fullProject: ProjectWithFullRelations | null = await prisma.project.findUnique({
      where: { id: project.id },
      include: projectFullArgs.include,
    });

    return NextResponse.json(formatProject(fullProject!), { status: 201 });
  } catch (error) {
    console.error('Failed to create project:', error);
    // 返回详细错误信息
    return NextResponse.json(
      {
        error: 'Failed to create project',
        details: error instanceof Error ? error.message : String(error),
      },
      { status: 500 },
    );
  }
}

// 辅助函数：格式化项目数据为前端格式
function formatProject(project: ProjectWithFullRelations) {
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

  // 构建数据行
  const data: DataRow[] = project.rows.map((row: any) => {
    const rowData: DataRow = { id: row.id };
    row.cells.forEach((cell: any) => {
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
    snapshot: h.snapshot || { fields: [], data: [] }, // PostgreSQL Json 类型已是对象
  }));

  return {
    id: project.id,
    name: project.name,
    owner: project.ownerId,
    isCollaborative: project.isCollaborative,
    currentView: project.currentView,
    createdAt: project.createdAt.toISOString(),
    fields,
    data,
    views,
    members,
    history,
  };
}

// 辅助函数：格式化轻量项目数据（不含 rows/cells）
function formatProjectLite(project: ProjectWithLiteRelations) {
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

  // 轻量历史记录（不含 snapshot）
  const history: HistoryEntry[] = (project.history || []).map((h: any) => ({
    id: h.id,
    timestamp: h.timestamp.toISOString(),
    actionType: h.actionType,
    actionLabel: h.actionLabel,
    userId: h.userId,
    userName: h.user?.name || 'Unknown',
    snapshot: { fields: [], data: [] }, // 轻量模式不加载 snapshot
  }));

  return {
    id: project.id,
    name: project.name,
    owner: project.ownerId,
    isCollaborative: project.isCollaborative,
    currentView: project.currentView,
    createdAt: project.createdAt.toISOString(),
    fields,
    data: [], // 轻量模式不返回数据行
    views,
    members,
    history,
    _meta: {
      rowCount: project._count.rows, // 返回行数统计
      isLite: true, // 标记为轻量数据
    },
  };
}
