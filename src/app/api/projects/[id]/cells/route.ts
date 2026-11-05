import { CellWrite } from '@/lib/contracts/cells';
import { errorResponse, parseBody, requestContext, writeCells } from '@/lib/operations';
import { type NextRequest, NextResponse } from 'next/server';

// Writes one cell through the operations core. Optional expectedVersion: 409 with the
// current value when someone else changed the cell first.
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id: projectId } = await params;
    const ctx = requestContext(request, projectId);
    const write = await parseBody(request, CellWrite);
    const { cells } = await writeCells(ctx, [write]);
    const cell = cells[0];
    return NextResponse.json(cell ? { success: true, cell } : { success: true, skipped: true });
  } catch (error) {
    return errorResponse(error);
  }
}
