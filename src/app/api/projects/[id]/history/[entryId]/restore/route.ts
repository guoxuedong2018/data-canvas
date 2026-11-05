import { errorResponse, requestContext, restoreHistory } from '@/lib/operations';
import { type NextRequest, NextResponse } from 'next/server';

// Rolls the project back to a history entry, or recovers the rows or field it deleted.
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string; entryId: string }> }) {
  try {
    const { id, entryId } = await params;
    const kind = await restoreHistory(requestContext(request, id), entryId);
    return NextResponse.json({ success: true, kind });
  } catch (error) {
    return errorResponse(error);
  }
}
