import { getAuthenticatedUserId } from '@/lib/auth';
import prisma from '@/lib/prisma';
import { projectEventBus } from '@/lib/serverEvents';
import { type NextRequest, NextResponse } from 'next/server';

// GET: 获取单元格的 metadata
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id: projectId } = await params;
    const userId = getAuthenticatedUserId(request);

    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const rowId = searchParams.get('rowId');
    const fieldId = searchParams.get('fieldId');

    if (!rowId || !fieldId) {
      return NextResponse.json({ error: 'rowId and fieldId are required' }, { status: 400 });
    }

    const cell = await prisma.cellData.findUnique({
      where: {
        rowId_fieldId: { rowId, fieldId },
      },
      select: { metadata: true },
    });

    return NextResponse.json({ metadata: cell?.metadata || null });
  } catch (error) {
    console.error('Failed to get cell metadata:', error);
    return NextResponse.json({ error: 'Failed to get cell metadata' }, { status: 500 });
  }
}

// PATCH: 更新单元格的 metadata (用于 Markdown 高亮等)
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id: projectId } = await params;
    const userId = getAuthenticatedUserId(request);

    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const { rowId, fieldId, metadata } = body;

    if (!rowId || !fieldId) {
      return NextResponse.json({ error: 'rowId and fieldId are required' }, { status: 400 });
    }

    // 确保 cell 存在，如果不存在则创建
    await prisma.cellData.upsert({
      where: {
        rowId_fieldId: { rowId, fieldId },
      },
      update: { metadata },
      create: {
        rowId,
        fieldId,
        value: '',
        metadata,
      },
    });

    // 广播 metadata 更新事件（用于实时同步高亮）
    projectEventBus.emit(projectId, 'cell-metadata-updated', { rowId, fieldId, metadata });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Failed to update cell metadata:', error);
    return NextResponse.json({ error: 'Failed to update cell metadata' }, { status: 500 });
  }
}
