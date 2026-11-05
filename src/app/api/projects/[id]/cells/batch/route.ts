import { CellBatchWriteRequest } from '@/lib/contracts/cells';
import { errorResponse, parseBody, requestContext, writeCells } from '@/lib/operations';
import { type NextRequest, NextResponse } from 'next/server';

// Writes several cells in one transaction through the operations core: all or nothing.
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id: projectId } = await params;
    const ctx = requestContext(request, projectId);
    const { updates } = await parseBody(request, CellBatchWriteRequest);
    const { cells, skipped } = await writeCells(ctx, updates);
    return NextResponse.json({ success: true, updated: cells.length, skipped, cells });
  } catch (error) {
    return errorResponse(error);
  }
}
