import { CellMetadataWriteRequest } from '@/lib/contracts/cells';
import {
  errorResponse,
  invalid,
  parseBody,
  readCellMetadata,
  requestContext,
  writeCellMetadata,
} from '@/lib/operations';
import { type NextRequest, NextResponse } from 'next/server';

// Reads a cell's metadata (members only, and only cells of this project).
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id: projectId } = await params;
    const ctx = requestContext(request, projectId);
    const { searchParams } = new URL(request.url);
    const rowId = searchParams.get('rowId');
    const fieldId = searchParams.get('fieldId');
    if (!rowId || !fieldId) throw invalid('rowId and fieldId are required');
    return NextResponse.json({ metadata: await readCellMetadata(ctx, { rowId, fieldId }) });
  } catch (error) {
    return errorResponse(error);
  }
}

// Replaces a cell's metadata (Markdown highlights). Editors and above; persistent locks apply.
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id: projectId } = await params;
    const ctx = requestContext(request, projectId);
    const input = await parseBody(request, CellMetadataWriteRequest);
    const { skipped, metadata } = await writeCellMetadata(ctx, input);
    return NextResponse.json(skipped ? { success: true, skipped: true } : { success: true, metadata });
  } catch (error) {
    return errorResponse(error);
  }
}
