import { checkEditPermission, checkProjectAccess, getAuthenticatedUserId } from '@/lib/auth';
import { getLogger } from '@/lib/log/app-logger';
import prisma from '@/lib/prisma';
import { type NextRequest, NextResponse } from 'next/server';

// GET /api/projects/[id]/workflows — 获取项目下所有工作流
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id: projectId } = await params;
    const userId = getAuthenticatedUserId(request);
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // 鉴权：任意项目成员可读工作流列表
    const { hasAccess, role } = await checkProjectAccess(userId, projectId);
    if (!hasAccess) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const workflows = await prisma.workflow.findMany({
      where: { projectId },
      orderBy: { createdAt: 'desc' },
    });

    // 仅 owner / admin 可见 config.code；editor / viewer 看不到代码实现
    const canSeeCode = role === 'owner' || role === 'admin';
    const result = canSeeCode
      ? workflows
      : workflows.map((wf) => {
          const config = wf.config as Record<string, unknown> | null;
          if (!config || !('code' in config)) return wf;
          const { code: _code, ...safeConfig } = config;
          return { ...wf, config: safeConfig };
        });

    return NextResponse.json(result);
  } catch (error) {
    getLogger().error('[Workflow GET] Error:', error);
    return NextResponse.json({ error: 'Failed to fetch workflows' }, { status: 500 });
  }
}

// POST /api/projects/[id]/workflows — 创建工作流
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id: projectId } = await params;
    const userId = getAuthenticatedUserId(request);
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // 鉴权：owner / admin / editor 可创建工作流
    const canEdit = await checkEditPermission(userId, projectId);
    if (!canEdit) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const body = await request.json();
    const { name, description, config } = body;

    if (!name || typeof name !== 'string' || name.trim().length === 0) {
      return NextResponse.json({ error: 'Name is required' }, { status: 400 });
    }

    const workflow = await prisma.workflow.create({
      data: {
        projectId,
        name: name.trim(),
        description: description || null,
        config: config || {},
        createdBy: userId,
      },
    });

    return NextResponse.json(workflow, { status: 201 });
  } catch (error) {
    getLogger().error('[Workflow POST] Error:', error);
    return NextResponse.json({ error: 'Failed to create workflow' }, { status: 500 });
  }
}
