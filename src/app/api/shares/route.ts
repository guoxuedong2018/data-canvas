import { authenticateRequest } from '@/lib/auth';
import prisma from '@/lib/prisma';
import { type NextRequest, NextResponse } from 'next/server';

// 创建公开分享链接
export async function POST(request: NextRequest) {
  try {
    // 验证登录用户
    const authResult = await authenticateRequest(request);
    if (!authResult.authenticated || !authResult.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const { projectId, rowId, expiresInDays } = body;

    if (!projectId || !rowId) {
      return NextResponse.json({ error: 'Missing required fields: projectId, rowId' }, { status: 400 });
    }

    // 验证项目存在且用户有权限
    const project = await prisma.project.findUnique({
      where: { id: projectId },
      include: {
        members: {
          where: { userId: authResult.user.id },
        },
      },
    });

    if (!project) {
      return NextResponse.json({ error: 'Project not found' }, { status: 404 });
    }

    const isMember = project.members.length > 0 || project.ownerId === authResult.user.id;
    if (!isMember) {
      return NextResponse.json({ error: 'Permission denied' }, { status: 403 });
    }

    // 验证行存在
    const row = await prisma.row.findUnique({
      where: { id: rowId, projectId },
    });

    if (!row) {
      return NextResponse.json({ error: 'Row not found' }, { status: 404 });
    }

    // 计算过期时间（默认 7 天）
    const expiresAt = expiresInDays
      ? new Date(Date.now() + expiresInDays * 24 * 60 * 60 * 1000)
      : new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    // 创建公开分享记录
    const share = await prisma.publicShare.create({
      data: {
        projectId,
        rowId,
        createdBy: authResult.user.id,
        createdByName: authResult.user.name,
        expiresAt,
      },
    });

    // 生成完整链接
    const baseUrl =
      process.env.NEXT_PUBLIC_BASE_URL ||
      `${request.headers.get('x-forwarded-proto') || 'http'}://${request.headers.get('host')}`;
    const shareUrl = `${baseUrl}/share/${share.token}`;

    return NextResponse.json({
      token: share.token,
      url: shareUrl,
      expiresAt: share.expiresAt,
    });
  } catch (error) {
    console.error('Failed to create share:', error);
    return NextResponse.json({ error: 'Failed to create share' }, { status: 500 });
  }
}

// 获取用户创建的分享列表
export async function GET(request: NextRequest) {
  try {
    // 验证登录用户
    const authResult = await authenticateRequest(request);
    if (!authResult.authenticated || !authResult.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const projectId = searchParams.get('projectId');

    const where = {
      createdBy: authResult.user.id,
      ...(projectId && { projectId }),
    };

    const shares = await prisma.publicShare.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: 50,
    });

    return NextResponse.json(shares);
  } catch (error) {
    console.error('Failed to get shares:', error);
    return NextResponse.json({ error: 'Failed to get shares' }, { status: 500 });
  }
}
