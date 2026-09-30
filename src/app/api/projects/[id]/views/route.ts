import { ViewFieldsRequest } from '@/lib/contracts/projects';
import { errorResponse, parseBody, requestContext, updateViewFields } from '@/lib/operations';
import { type NextRequest, NextResponse } from 'next/server';

// Sets a view's visible fields through the operations core.
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = requestContext(request, (await params).id);
    const { viewId, visibleFields } = await parseBody(request, ViewFieldsRequest);
    const view = await updateViewFields(ctx, viewId, visibleFields);
    return NextResponse.json({ success: true, view });
  } catch (error) {
    return errorResponse(error);
  }
}
