import { ImportRequest } from '@/lib/contracts/imports';
import { errorResponse, importProject, parseBody, requestContext } from '@/lib/operations';
import { type NextRequest, NextResponse } from 'next/server';

// Replaces the project's fields and rows with an import the client parsed (D2); the
// project as it was is kept in history for rollback.
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = requestContext(request, (await params).id);
    const { rowCount, fieldCount } = await importProject(ctx, await parseBody(request, ImportRequest));
    return NextResponse.json({ success: true, rowCount, fieldCount });
  } catch (error) {
    return errorResponse(error);
  }
}
