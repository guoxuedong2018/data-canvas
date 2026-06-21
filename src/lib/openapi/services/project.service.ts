/**
 * OpenAPI Service — 项目创建 / 详情聚合
 *
 * 关键约束（D15）：
 * - owners 必填，至少 1 个已在千机建档的 BUC 工号
 * - Key 持有者不隐式加入 owners
 * - 每个工号必须已在千机建档（先登录一次）
 */
import { prisma } from '@/lib/prisma';
import { Prisma } from '@prisma/client';
import { OpenApiError } from '../errors';
import { normalizeFieldType } from '../schemas/common';
import { checkProjectAccess } from '@/lib/auth';
import { invalidateProjectCache } from '@/lib/projectCache';
import { projectEventBus, broadcastViaWS } from '@/lib/serverEvents';

export async function createProject(opts: {
  name: string;
  ownerEmails: string[];
  fields?: Array<{ name: string; type?: string }>;
}) {
  const { name, ownerEmails, fields = [] } = opts;

  // 1. 校验每个 owner（按邮箱解析为已注册用户）
  const users = await prisma.user.findMany({
    where: { email: { in: ownerEmails } },
    select: { id: true, email: true },
  });
  const userByEmail = new Map(users.map((user) => [user.email, user]));

  const ownerUserIds: string[] = [];
  for (const email of ownerEmails) {
    const user = userByEmail.get(email);
    if (!user) {
      throw new OpenApiError({
        code: 'USER_NOT_FOUND',
        details: { email, hint: '该邮箱尚未注册，请该用户先注册账号' },
      });
    }
    ownerUserIds.push(user.id);
  }

  // 2. 创建项目 + 字段 + 成员 + 读取详情（同一事务）
  // Round 8：detail 查询也放在事务内，避免「事务已提交 → 事务外查询失败 → route 误判业务未成功释放幂等占位 → 重试重复创建项目」
  const detail = await prisma.$transaction(async (tx) => {
    const proj = await tx.project.create({
      data: {
        name,
        ownerId: ownerUserIds[0],
        source: 'openapi',
      },
    });

    if (fields.length > 0) {
      await tx.field.createMany({
        data: fields.map((f, i) => ({
          name: f.name,
          type: normalizeFieldType(f.type),
          order: i,
          projectId: proj.id,
        })),
      });
    }

    // 建默认 View 并设为 currentView，与页面建项目路径对齐（POST /api/projects route.ts:185-203）
    // 缺这一步会导致 OpenAPI 创建的项目 project.views=[]，前端字段显隐报 "No current view found."
    const createdFields = await tx.field.findMany({
      where: { projectId: proj.id },
      select: { id: true },
      orderBy: { order: 'asc' },
    });
    const view = await tx.view.create({
      data: {
        name: 'Main',
        visibleFields: createdFields.map(f => f.id),
        projectId: proj.id,
      },
    });
    await tx.project.update({
      where: { id: proj.id },
      data: { currentView: view.id },
    });

    await tx.projectMember.createMany({
      data: ownerUserIds.map((userId) => ({
        projectId: proj.id,
        userId,
        role: 'owner',
      })),
      skipDuplicates: true,
    });

    const full = await tx.project.findUnique({
      where: { id: proj.id },
      include: {
        fields: { orderBy: { order: 'asc' } },
        members: {
          include: {
            user: { select: { id: true, name: true, email: true } },
          },
        },
        _count: { select: { rows: true, fields: true, members: true } },
      },
    });

    if (!full) {
      // 不可达路径：同事务刚创建不可能查不到；如出现让事务回滚
      throw new OpenApiError({ code: 'PROJECT_NOT_FOUND' });
    }
    return full;
  });

  return formatProjectDetail(detail);
}

type ProjectWithIncludes = Prisma.ProjectGetPayload<{
  include: {
    fields: { orderBy: { order: 'asc' } };
    members: { include: { user: { select: { id: true; name: true; email: true } } } };
    _count: { select: { rows: true; fields: true; members: true } };
  };
}>;

function formatProjectDetail(project: ProjectWithIncludes) {
  return {
    id: project.id,
    name: project.name,
    status: project.status,
    completedAt: project.completedAt?.toISOString() ?? null,
    completedBy: project.completedBy ?? null,
    source: project.source,
    createdAt: project.createdAt.toISOString(),
    updatedAt: project.updatedAt.toISOString(),
    fields: project.fields.map((f) => ({
      id: f.id,
      name: f.name,
      type: f.type,
      order: f.order,
    })),
    members: project.members.map((m) => ({
      userId: m.user.id,
      name: m.user.name,
      email: m.user.email,
      role: m.role as 'owner' | 'editor' | 'viewer',
    })),
    stats: {
      rowCount: project._count.rows,
      fieldCount: project._count.fields,
      memberCount: project._count.members,
    },
  };
}

export async function getProjectList(userId: string, status?: string) {
  // 返回用户有权限的所有项目（member 或 owner）
  const [memberships, ownedProjects] = await Promise.all([
    prisma.projectMember.findMany({
      where: { userId },
      select: { projectId: true },
    }),
    prisma.project.findMany({
      where: { ownerId: userId },
      select: { id: true },
    }),
  ]);

  const projectIds = [
    ...new Set([
      ...memberships.map((m) => m.projectId),
      ...ownedProjects.map((p) => p.id),
    ]),
  ];

  const whereClause: Prisma.ProjectWhereInput = { id: { in: projectIds } };
  if (status) {
    whereClause.status = status;
  }

  const projects = await prisma.project.findMany({
    where: whereClause,
    select: {
      id: true,
      name: true,
      isCollaborative: true,
      status: true,
      source: true,
      createdAt: true,
      updatedAt: true,
      _count: { select: { rows: true, fields: true, members: true } },
    },
    orderBy: { updatedAt: 'desc' },
  });

  return projects.map((p) => ({
    id: p.id,
    name: p.name,
    isCollaborative: p.isCollaborative,
    status: p.status,
    source: p.source,
    rowCount: p._count.rows,
    fieldCount: p._count.fields,
    memberCount: p._count.members,
    createdAt: p.createdAt.toISOString(),
    updatedAt: p.updatedAt.toISOString(),
  }));
}

export async function setProjectStatus(
  projectId: string,
  userId: string,
  status: 'active' | 'completed',
) {
  // 权限校验：仅 owner / admin 可切换状态
  const access = await checkProjectAccess(userId, projectId);
  if (!access.hasAccess || !['owner', 'admin'].includes(access.role || '')) {
    throw new OpenApiError({ code: 'FORBIDDEN' });
  }

  // 读取当前状态
  const current = await prisma.project.findUnique({
    where: { id: projectId },
    select: { status: true, completedAt: true, completedBy: true },
  });
  if (!current) {
    throw new OpenApiError({ code: 'PROJECT_NOT_FOUND' });
  }
  const oldStatus = current.status;

  if (oldStatus === status) {
    return {
      id: projectId,
      status,
      completedAt: status === 'completed' ? current.completedAt?.toISOString() ?? null : null,
      completedBy: status === 'completed' ? current.completedBy ?? null : null,
    };
  }

  const completedAt = status === 'completed' ? new Date() : null;
  const completedBy = status === 'completed' ? userId : null;

  const actionLabel = status === 'completed'
    ? '项目标记为已完成'
    : '项目重新激活';

  await prisma.$transaction([
    prisma.project.update({
      where: { id: projectId },
      data: { status, completedAt, completedBy },
    }),
    prisma.historyEntry.create({
      data: {
        projectId,
        userId,
        actionType: 'status_changed',
        actionLabel,
        snapshot: {
          type: 'meta_event',
          from: oldStatus,
          to: status,
          completedAt: completedAt?.toISOString() ?? null,
          source: 'manual',
        },
      },
    }),
  ]);

  // 缓存失效 + 事件通知
  invalidateProjectCache(projectId);
  projectEventBus.emit(projectId, 'project-updated', { status });
  broadcastViaWS(projectId, 'project-update', {
    action: 'status-changed',
    status,
    completedAt: completedAt?.toISOString() ?? null,
    completedBy,
  });

  return {
    id: projectId,
    status,
    completedAt: completedAt?.toISOString() ?? null,
    completedBy,
  };
}

export async function getProjectDetail(projectId: string) {
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    include: {
      fields: { orderBy: { order: 'asc' } },
      members: {
        include: {
          user: { select: { id: true, name: true, email: true } },
        },
      },
      _count: { select: { rows: true, fields: true, members: true } },
    },
  });

  if (!project) {
    throw new OpenApiError({ code: 'PROJECT_NOT_FOUND' });
  }

  return formatProjectDetail(project);
}
