import { checkEditPermission, checkProjectAccess, getAuthenticatedUserId } from '@/lib/auth';
import prisma from '@/lib/prisma';
import { projectEventBus } from '@/lib/serverEvents';
import { type NextRequest, NextResponse } from 'next/server';

// 快照大小阈值（字段数 * 行数）
// v0.2.47: 提高阈值以支持更大数据集的完整回滚
// 假设 50 字段 * 2000 行 = 100,000 单元格，每单元格平均 500 字节 ≈ 50MB
// PostgreSQL 的 JSONB 字段支持最大 1GB，所以这个阈值是安全的
const SNAPSHOT_SIZE_THRESHOLD = 100000; // 超过 100,000 个单元格时才截断

// 获取项目历史记录（不包含快照，按需加载）
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  let projectId: string | null = null;
  try {
    const userId = getAuthenticatedUserId(request);

    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const resolved = await params;
    projectId = resolved?.id || null;
    if (!projectId) {
      return NextResponse.json({ error: 'projectId is required' }, { status: 400 });
    }

    // IDOR 防护：验证用户是否有权访问此项目
    const { hasAccess } = await checkProjectAccess(userId, projectId);
    if (!hasAccess) {
      return NextResponse.json({ error: 'Access denied' }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const historyId = searchParams.get('historyId');

    // 如果指定了 historyId，则返回该条记录的完整快照
    if (historyId) {
      const entry = await prisma.historyEntry.findUnique({
        where: { id: historyId },
        include: {
          user: { select: { id: true, name: true } },
        },
      });

      if (!entry || entry.projectId !== projectId) {
        return NextResponse.json({ error: 'History entry not found' }, { status: 404 });
      }

      return NextResponse.json({
        id: entry.id,
        timestamp: entry.timestamp.toISOString(),
        actionType: entry.actionType,
        actionLabel: entry.actionLabel,
        userId: entry.userId,
        userName: entry.user.name,
        snapshot: entry.snapshot || { fields: [], data: [] },
      });
    }

    // 分页参数：支持游标分页，默认每页 20 条
    const cursor = searchParams.get('cursor');
    const limit = Math.min(Number.parseInt(searchParams.get('limit') || '20', 10), 100);

    // 获取总数（仅首次加载时查询，cursor 存在时跳过以提升性能）
    let total: number | undefined;
    if (!cursor) {
      total = await prisma.historyEntry.count({ where: { projectId } });
    }

    // 列表查询：不返回快照内容，只返回元数据
    // 注意：部分历史快照数据可能包含无效字符串（导致 rust String -> napi string 转换失败）
    // 为避免拉取损坏的快照，这里列表查询不再选择 snapshot 字段，只返回元数据
    const history = await prisma.historyEntry.findMany({
      where: { projectId },
      orderBy: { timestamp: 'desc' },
      take: limit + 1, // 多取一条用于判断是否还有更多
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      select: {
        id: true,
        timestamp: true,
        actionType: true,
        actionLabel: true,
        userId: true,
        user: { select: { name: true } },
      },
    });

    // 判断是否还有更多数据
    const hasMore = history.length > limit;
    const items = hasMore ? history.slice(0, limit) : history;
    const nextCursor = hasMore ? items[items.length - 1]?.id : null;

    // 返回列表时只包含摘要信息
    return NextResponse.json({
      items: items.map((h) => ({
        id: h.id,
        timestamp: h.timestamp.toISOString(),
        actionType: h.actionType,
        actionLabel: h.actionLabel,
        userId: h.userId,
        userName: h.user.name,
        // 列表查询不返回快照摘要，避免读取损坏的 snapshot 数据
        snapshotSummary: {
          fieldsCount: 0,
          rowsCount: 0,
        },
      })),
      nextCursor,
      hasMore,
      ...(total !== undefined ? { total } : {}),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    console.error('Failed to fetch history:', message);

    // 针对 Prisma 字符串转换异常的降级方案：使用原生 SQL 查询元数据，绕过有问题的行
    if (message.includes('convert rust `String` into napi `string`') && projectId) {
      // NOTE: projectId 在 try 中已解析，确保可用
      try {
        const history = await prisma.$queryRawUnsafe<
          {
            id: string;
            timestamp: Date;
            actionType: string;
            actionLabel: string;
            userId: string;
            userName: string | null;
          }[]
        >(
          `SELECT h.id, h."timestamp", h."actionType", h."actionLabel", h."userId", u."name" AS "userName"
           FROM "HistoryEntry" h
           LEFT JOIN "User" u ON u.id = h."userId"
           WHERE h."projectId" = $1
           ORDER BY h."timestamp" DESC
           LIMIT 100`,
          projectId,
        );

        return NextResponse.json(
          history.map((h) => ({
            id: h.id,
            timestamp: new Date(h.timestamp).toISOString(),
            actionType: h.actionType ?? '',
            actionLabel: h.actionLabel ?? '',
            userId: h.userId,
            userName: h.userName || '',
            snapshotSummary: {
              fieldsCount: 0,
              rowsCount: 0,
            },
          })),
        );
      } catch (rawError) {
        const rawMsg = rawError instanceof Error ? rawError.message : 'Unknown error';
        console.error('Fallback raw query for history failed:', rawMsg);
      }
    }

    return NextResponse.json({ error: `Failed to fetch history: ${message}` }, { status: 500 });
  }
}

// 添加历史记录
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
    const { actionType, actionLabel, snapshot } = body;

    // B: 限制快照大小 - 超过阈值时只保存摘要
    let snapshotData = snapshot;
    const fieldsCount = snapshot?.fields?.length || 0;
    const rowsCount = snapshot?.data?.length || 0;
    const totalCells = fieldsCount * rowsCount;

    if (totalCells > SNAPSHOT_SIZE_THRESHOLD) {
      // 超过阈值：只保存字段定义和前 1000 行数据作为预览
      // 相比之前的 50 行，这能覆盖大部分常见场景
      const maxRows = 1000;
      snapshotData = {
        fields: snapshot.fields,
        data: snapshot.data?.slice(0, maxRows) || [],
        _truncated: true,
        _originalRowCount: rowsCount,
      };
      console.log(
        `History snapshot truncated: ${rowsCount} rows -> ${maxRows} rows (threshold: ${SNAPSHOT_SIZE_THRESHOLD} cells)`,
      );
    }

    const entry = await prisma.historyEntry.create({
      data: {
        projectId,
        userId,
        actionType,
        actionLabel,
        snapshot: snapshotData,
      },
      include: {
        user: { select: { id: true, name: true } },
      },
    });

    // 清理旧历史记录，只保留最近100条
    const oldEntries = await prisma.historyEntry.findMany({
      where: { projectId },
      orderBy: { timestamp: 'desc' },
      skip: 100,
      select: { id: true },
    });

    if (oldEntries.length > 0) {
      await prisma.historyEntry.deleteMany({
        where: {
          id: { in: oldEntries.map((e) => e.id) },
        },
      });
    }

    // C: 修复 broadcast 位置 - 在 return 之前执行
    projectEventBus.emit(projectId, 'history-updated', { id: entry.id });

    return NextResponse.json(
      {
        id: entry.id,
        timestamp: entry.timestamp.toISOString(),
        actionType: entry.actionType,
        actionLabel: entry.actionLabel,
        userId: entry.userId,
        userName: entry.user.name,
        snapshotSummary: {
          fieldsCount,
          rowsCount,
          truncated: totalCells > SNAPSHOT_SIZE_THRESHOLD,
        },
      },
      { status: 201 },
    );
  } catch (error) {
    console.error('Failed to add history:', error);
    return NextResponse.json({ error: 'Failed to add history' }, { status: 500 });
  }
}
