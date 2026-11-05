import { MemberAddRequest, MemberRemoveRequest, MemberRoleRequest } from '@/lib/contracts/projects';
import { addMembers, changeMemberRole, errorResponse, parseBody, removeMember, requestContext } from '@/lib/operations';
import { type NextRequest, NextResponse } from 'next/server';

// Project members through the operations core (owner only).

type Params = { params: Promise<{ id: string }> };

export async function POST(request: NextRequest, { params }: Params) {
  try {
    const ctx = requestContext(request, (await params).id);
    const { userEmail, role } = await parseBody(request, MemberAddRequest);
    const { added } = await addMembers(ctx, [{ email: userEmail, role }], { existing: 'refuse' });
    return NextResponse.json(added[0], { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function DELETE(request: NextRequest, { params }: Params) {
  try {
    const ctx = requestContext(request, (await params).id);
    const { memberId } = MemberRemoveRequest.parse({ memberId: request.nextUrl.searchParams.get('memberId') });
    await removeMember(ctx, memberId);
    return NextResponse.json({ success: true });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function PATCH(request: NextRequest, { params }: Params) {
  try {
    const ctx = requestContext(request, (await params).id);
    const { memberId, role } = await parseBody(request, MemberRoleRequest);
    return NextResponse.json(await changeMemberRole(ctx, memberId, role));
  } catch (error) {
    return errorResponse(error);
  }
}
