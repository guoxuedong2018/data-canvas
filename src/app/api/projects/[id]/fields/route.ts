import { FieldAddRequest, FieldDeleteRequest, FieldReorderRequest, FieldUpdateRequest } from '@/lib/contracts/fields';
import {
  addField,
  deleteField,
  errorResponse,
  parseBody,
  reorderFields,
  requestContext,
  updateField,
} from '@/lib/operations';
import { type NextRequest, NextResponse } from 'next/server';

// Field writes through the operations core: add, update, delete (with history) and reorder.

type Params = { params: Promise<{ id: string }> };

export async function POST(request: NextRequest, { params }: Params) {
  try {
    const ctx = requestContext(request, (await params).id);
    const result = await addField(ctx, await parseBody(request, FieldAddRequest));
    return NextResponse.json({ success: true, ...result });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function PATCH(request: NextRequest, { params }: Params) {
  try {
    const ctx = requestContext(request, (await params).id);
    await updateField(ctx, await parseBody(request, FieldUpdateRequest));
    return NextResponse.json({ success: true });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function DELETE(request: NextRequest, { params }: Params) {
  try {
    const ctx = requestContext(request, (await params).id);
    const { fieldId } = await parseBody(request, FieldDeleteRequest);
    await deleteField(ctx, fieldId);
    return NextResponse.json({ success: true });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function PUT(request: NextRequest, { params }: Params) {
  try {
    const ctx = requestContext(request, (await params).id);
    const { fieldIds } = await parseBody(request, FieldReorderRequest);
    const order = await reorderFields(ctx, fieldIds);
    return NextResponse.json({ success: true, fieldIds: order });
  } catch (error) {
    return errorResponse(error);
  }
}
