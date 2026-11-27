import { revokeToken } from '@/lib/auth';
import { checkRateLimit, rateLimitResponse } from '@/lib/rateLimit';
import { clearFileSession } from '@/lib/storage/fileAccess';
import { type NextRequest, NextResponse } from 'next/server';

/**
 * 用户登出（吊销 Token）
 * POST /api/auth/logout
 * Headers: Authorization: Bearer <token>
 */
export async function POST(request: NextRequest) {
  try {
    const rateLimitResult = await checkRateLimit(request, 'api');
    if (!rateLimitResult.success) {
      return rateLimitResponse(rateLimitResult.retryAfter || 60);
    }

    const authHeader = request.headers.get('Authorization');

    if (authHeader?.startsWith('Bearer ')) {
      const token = authHeader.slice(7);
      await revokeToken(token);
    }

    // 也可以从 body 中获取 refreshToken 并吊销
    try {
      const body = await request.json();
      if (typeof body?.refreshToken === 'string' && body.refreshToken) {
        await revokeToken(body.refreshToken);
      }
    } catch {
      // body 可能为空，忽略
    }

    return clearFileSession(NextResponse.json({ success: true, message: 'Logged out successfully' }), request);
  } catch (error) {
    console.error('Logout failed:', error);
    return NextResponse.json({ error: 'Logout failed' }, { status: 500 });
  }
}
