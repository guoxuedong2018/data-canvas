import { hashPassword, isStrongPassword, isValidEmail } from '@/lib/auth';
import { getLogger } from '@/lib/log/app-logger';
import prisma from '@/lib/prisma';
import { checkRateLimit, rateLimitResponse } from '@/lib/rateLimit';
import { VerificationStoreUnavailableError, verifyCode } from '@/lib/verificationCode';
import { type NextRequest, NextResponse } from 'next/server';

/**
 * Password reset (forgot password).
 * No auth required — identity is verified via an email verification code.
 */
export async function POST(request: NextRequest) {
  try {
    // Rate limit: 5 per minute (login bucket)
    const rateLimitResult = await checkRateLimit(request, 'login');
    if (!rateLimitResult.success) {
      return rateLimitResponse(rateLimitResult.retryAfter || 60);
    }

    const body = await request.json();
    const { email, verificationCode, newPassword } = body;

    // Validate params
    if (!email || !verificationCode || !newPassword) {
      return NextResponse.json({ error: '请填写完整信息' }, { status: 400 });
    }

    if (!isValidEmail(email)) {
      return NextResponse.json({ error: '邮箱格式不正确' }, { status: 400 });
    }

    // New password strength check
    const passwordCheck = isStrongPassword(newPassword);
    if (!passwordCheck.valid) {
      return NextResponse.json({ error: passwordCheck.message }, { status: 400 });
    }

    // Verification code check
    const codeResult = await verifyCode(email, verificationCode);
    if (codeResult !== true) {
      return NextResponse.json({ error: codeResult }, { status: 400 });
    }

    // Look up user (uniform error to avoid revealing existence)
    const user = await prisma.user.findUnique({
      where: { email: email.toLowerCase().trim() },
    });

    if (!user) {
      return NextResponse.json({ error: '验证码错误或已过期' }, { status: 400 });
    }

    // Hash and update password
    const hashedPassword = await hashPassword(newPassword);
    await prisma.user.update({
      where: { id: user.id },
      data: { password: hashedPassword },
    });

    return NextResponse.json({ message: '密码重置成功，请使用新密码登录' });
  } catch (error) {
    if (error instanceof VerificationStoreUnavailableError) {
      return NextResponse.json({ error: error.message }, { status: 503 });
    }
    getLogger().error('Reset password failed:', error);
    return NextResponse.json({ error: '密码重置失败' }, { status: 500 });
  }
}
