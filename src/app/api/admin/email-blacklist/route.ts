import { getAuthenticatedUserId } from '@/lib/auth';
import { getLogger } from '@/lib/log/app-logger';
import prisma from '@/lib/prisma';
import { type NextRequest, NextResponse } from 'next/server';

/**
 * Email blacklist management API (admin only).
 *
 * Blacklisted emails are blocked from sending verification codes (send-code route)
 * and from registering (users POST route). Note: this OSS build does not perform
 * instant session revocation on blacklist — blocking takes effect on the next
 * code request / registration / login.
 */

// Shared admin check
async function requireAdmin(request: NextRequest) {
  const userId = getAuthenticatedUserId(request);
  if (!userId) return null;
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, isAdmin: true },
  });
  if (!user?.isAdmin) return null;
  return user.id;
}

// GET - list blacklist (with optional search)
export async function GET(request: NextRequest) {
  const adminId = await requireAdmin(request);
  if (!adminId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const search = searchParams.get('search') || '';

  const blacklist = await prisma.emailBlacklist.findMany({
    where: search ? { email: { contains: search, mode: 'insensitive' } } : undefined,
    orderBy: { createdAt: 'desc' },
  });

  // Also return non-admin users (so an admin can pick someone to blacklist)
  const externalUsers = await prisma.user.findMany({
    where: { isAdmin: false },
    select: {
      id: true,
      email: true,
      name: true,
      createdAt: true,
      _count: { select: { projectMembers: true } },
    },
    orderBy: { createdAt: 'desc' },
  });

  return NextResponse.json({
    blacklist,
    externalUsers: externalUsers.map((u) => ({
      ...u,
      projectCount: u._count.projectMembers,
    })),
  });
}

// POST - add email to blacklist
export async function POST(request: NextRequest) {
  const adminId = await requireAdmin(request);
  if (!adminId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const body = await request.json();
  const { email, reason } = body;

  if (!email) {
    return NextResponse.json({ error: '请提供邮箱地址' }, { status: 400 });
  }

  const normalizedEmail = email.toLowerCase().trim();

  // Already blacklisted?
  const existing = await prisma.emailBlacklist.findUnique({ where: { email: normalizedEmail } });
  if (existing) {
    return NextResponse.json({ error: '该邮箱已在黑名单中' }, { status: 409 });
  }

  const entry = await prisma.emailBlacklist.create({
    data: {
      email: normalizedEmail,
      reason: reason || null,
      blockedBy: adminId,
    },
  });

  const targetUser = await prisma.user.findUnique({
    where: { email: normalizedEmail },
    select: { id: true },
  });
  if (targetUser) {
    getLogger().info(`[Blacklist] User ${targetUser.id} (${normalizedEmail}) blocked by admin ${adminId}`);
  }

  return NextResponse.json(entry, { status: 201 });
}

// DELETE - remove email from blacklist
export async function DELETE(request: NextRequest) {
  const adminId = await requireAdmin(request);
  if (!adminId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const email = searchParams.get('email');

  if (!email) {
    return NextResponse.json({ error: '请提供邮箱地址' }, { status: 400 });
  }

  try {
    const normalizedEmail = email.toLowerCase().trim();
    await prisma.emailBlacklist.delete({
      where: { email: normalizedEmail },
    });

    const targetUser = await prisma.user.findUnique({
      where: { email: normalizedEmail },
      select: { id: true },
    });
    if (targetUser) {
      getLogger().info(`[Blacklist] User ${targetUser.id} (${normalizedEmail}) unblocked by admin ${adminId}`);
    }

    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ error: '该邮箱不在黑名单中' }, { status: 404 });
  }
}
