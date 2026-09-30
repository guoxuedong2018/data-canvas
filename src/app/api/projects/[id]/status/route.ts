import { ProjectStatusRequest } from '@/lib/contracts/projects';
import { errorResponse, parseBody, requestContext, setProjectStatus } from '@/lib/operations';
import { type NextRequest, NextResponse } from 'next/server';

// Marks the project completed or active again (owner); the client disables imports while completed.
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = requestContext(request, (await params).id);
    const { status } = await parseBody(request, ProjectStatusRequest);
    return NextResponse.json(await setProjectStatus(ctx, status));
  } catch (error) {
    return errorResponse(error);
  }
}
