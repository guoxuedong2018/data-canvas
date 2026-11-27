import { isValidEmail } from '@/lib/auth';
import { sendVerificationEmail } from '@/lib/emailService';
import { getLogger } from '@/lib/log/app-logger';
import prisma from '@/lib/prisma';
import { checkRateLimit } from '@/lib/rateLimit';
import { VerificationStoreUnavailableError, createVerificationCode } from '@/lib/verificationCode';
import { type NextRequest, NextResponse } from 'next/server';

/**
 * Send an email verification code for registration or password reset.
 *
 * When SMTP is not configured the email service falls back to a mock transport that
 * logs the code to the server console instead of sending — no 503 is returned.
 */
export async function POST(request: NextRequest) {
  try {
    // Rate limit (register bucket: limited sends per hour)
    const rateLimitResult = await checkRateLimit(request, 'register');
    if (!rateLimitResult.success) {
      return NextResponse.json(
        { error: '发送过于频繁，请稍后重试', retryAfter: rateLimitResult.retryAfter },
        { status: 429 },
      );
    }

    const body = await request.json();
    const { email, purpose = 'register' } = body;

    if (!email || !isValidEmail(email)) {
      return NextResponse.json({ error: '邮箱格式不正确' }, { status: 400 });
    }

    const normalizedEmail = email.toLowerCase().trim();

    // Blacklist check
    const blocked = await prisma.emailBlacklist.findUnique({
      where: { email: normalizedEmail },
    });
    if (blocked) {
      return NextResponse.json({ error: '该邮箱已被封禁' }, { status: 403 });
    }

    // Check user state depending on purpose
    const existingUser = await prisma.user.findUnique({
      where: { email: normalizedEmail },
    });

    if (purpose === 'register' && existingUser) {
      return NextResponse.json({ error: '该邮箱已注册，请直接登录' }, { status: 409 });
    }

    if (purpose === 'reset' && !existingUser) {
      // Security: do not reveal whether a user exists; always report "sent".
      return NextResponse.json({ success: true, cooldown: 60 });
    }

    // Generate code (includes cooldown check)
    const codeResult = await createVerificationCode(email);
    if ('error' in codeResult) {
      return NextResponse.json({ error: codeResult.error, retryAfter: codeResult.retryAfter }, { status: 429 });
    }

    // Send email (mock transport logs to console when SMTP is unconfigured)
    const sent = await sendVerificationEmail(email, codeResult.code);
    if (!sent) {
      return NextResponse.json({ error: '邮件发送失败，请稍后重试' }, { status: 500 });
    }

    return NextResponse.json({ success: true, cooldown: codeResult.cooldown });
  } catch (error) {
    if (error instanceof VerificationStoreUnavailableError) {
      return NextResponse.json({ error: error.message }, { status: 503 });
    }
    const errMsg = error instanceof Error ? error.message : String(error);
    getLogger().error('[send-code] Error:', errMsg, error);
    return NextResponse.json({ error: `发送验证码失败: ${errMsg}` }, { status: 500 });
  }
}
