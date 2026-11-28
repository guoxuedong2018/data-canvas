import { getLogger } from '@/lib/log/app-logger';
import { OperationError, duplicateProject, errorResponse, requestContext } from '@/lib/operations';
import { type NextRequest, NextResponse } from 'next/server';

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id: sourceProjectId } = await params;
    const ctx = requestContext(request, sourceProjectId);
    const body = (await request.json()) as { name?: string; includeData?: boolean };
    const result = await duplicateProject(ctx, body);
    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof OperationError) {
      return errorResponse(error);
    }
    getLogger().error('[duplicate] Error:', error);
    const message = error instanceof Error ? error.message : '创建副本失败';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
