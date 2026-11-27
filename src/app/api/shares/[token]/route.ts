import { checkProjectAccess, getAuthenticatedUserId } from '@/lib/auth';
import prisma from '@/lib/prisma';
import { shareFileUrls } from '@/lib/storage/fileAccess';
import { type NextRequest, NextResponse } from 'next/server';

// 获取公开分享数据（无需登录，但会检测登录态以提供个性化体验）
export async function GET(request: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  try {
    const { token } = await params;

    // 尝试获取当前用户 ID（可能为空）
    const currentUserId = getAuthenticatedUserId(request);

    // 查询分享记录
    const share = await prisma.publicShare.findUnique({
      where: { token },
    });

    if (!share) {
      return NextResponse.json(
        {
          success: false,
          error: 'Share not found',
          data: {
            isValid: false,
            invalidReason: 'not_found',
          },
        },
        { status: 404 },
      );
    }

    // 检查链接是否有效
    let isValid = true;
    let invalidReason: string | null = null;

    if (!share.isActive) {
      isValid = false;
      invalidReason = 'disabled';
    } else if (share.expiresAt && new Date() > share.expiresAt) {
      isValid = false;
      invalidReason = 'expired';
    }

    if (!isValid) {
      return NextResponse.json(
        {
          success: false,
          error: 'Share link is no longer valid',
          data: {
            isValid: false,
            invalidReason,
          },
        },
        { status: 410 },
      );
    }

    // 获取项目信息（包含强制布局）
    const project = await prisma.project.findUnique({
      where: { id: share.projectId },
      select: {
        id: true,
        name: true,
        enforcedLayout: true,
        enforcedLayoutEnabled: true,
        fields: {
          orderBy: { order: 'asc' },
        },
      },
    });

    if (!project) {
      return NextResponse.json(
        {
          success: false,
          error: 'Project not found',
          data: {
            isValid: false,
            invalidReason: 'project_deleted',
          },
        },
        { status: 404 },
      );
    }

    // 获取行数据
    const row = await prisma.row.findUnique({
      where: { id: share.rowId },
      include: {
        cells: true,
      },
    });

    if (!row || row.projectId !== share.projectId) {
      return NextResponse.json(
        {
          success: false,
          error: 'Row not found',
          data: {
            isValid: false,
            invalidReason: 'row_deleted',
          },
        },
        { status: 404 },
      );
    }

    // 将 cells 转换为 values 对象，并提取 metadata（包含 highlights）
    const values: Record<string, unknown> = {};
    const metadata: Record<string, unknown> = {};
    row.cells.forEach((cell) => {
      values[cell.fieldId] = shareFileUrls(cell.value, token);
      // 存储 metadata，用于 Markdown 高亮等功能
      if (cell.metadata) {
        metadata[cell.fieldId] = cell.metadata;
      }
    });

    // 更新查看次数
    await prisma.publicShare.update({
      where: { id: share.id },
      data: { viewCount: { increment: 1 } },
    });

    // 检查当前用户是否是项目成员（如果已登录）
    let currentUserMembership: { isMember: boolean; role?: string; ownerName?: string } | null = null;
    if (currentUserId) {
      const membership = await prisma.projectMember.findUnique({
        where: {
          projectId_userId: {
            projectId: project.id,
            userId: currentUserId,
          },
        },
        select: { role: true },
      });

      // 获取项目 Owner 名称（用于联系加入）
      const ownerMember = await prisma.projectMember.findFirst({
        where: {
          projectId: project.id,
          role: 'owner',
        },
        select: {
          user: { select: { name: true } },
        },
      });

      currentUserMembership = {
        isMember: !!membership,
        role: membership?.role,
        ownerName: ownerMember?.user?.name,
      };
    }

    return NextResponse.json({
      isValid: true,
      projectId: project.id,
      projectName: project.name,
      rowId: row.id,
      rowOrder: row.order,
      values,
      metadata, // 包含 highlights 等 metadata 信息
      fields: project.fields.map((field) => ({
        id: field.id,
        name: field.name,
        type: field.type,
        componentType: field.componentType,
        config: field.config,
        layoutX: field.layoutX,
        layoutY: field.layoutY,
        layoutW: field.layoutW,
        layoutH: field.layoutH,
      })),
      // 强制布局信息
      enforcedLayout: project.enforcedLayoutEnabled ? project.enforcedLayout : null,
      sharedBy: share.createdByName || 'Unknown',
      createdAt: share.createdAt,
      expiresAt: share.expiresAt,
      viewCount: share.viewCount + 1,
      // 当前用户的项目成员状态（已登录时返回）
      currentUserMembership,
    });
  } catch (error) {
    console.error('Failed to get share data:', error);
    return NextResponse.json({ error: 'Failed to get share data' }, { status: 500 });
  }
}

// 删除/禁用分享链接
export async function DELETE(request: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  try {
    const { token } = await params;
    const userId = getAuthenticatedUserId(request);
    if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const existing = await prisma.publicShare.findUnique({ where: { token } });
    if (!existing) return NextResponse.json({ error: 'Share not found' }, { status: 404 });
    if (existing.createdBy !== userId) {
      const { role } = await checkProjectAccess(userId, existing.projectId);
      if (role !== 'owner' && role !== 'admin') {
        return NextResponse.json({ error: 'Permission denied' }, { status: 403 });
      }
    }

    await prisma.publicShare.update({
      where: { token },
      data: { isActive: false },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Failed to delete share:', error);
    return NextResponse.json({ error: 'Failed to delete share' }, { status: 500 });
  }
}
