import { refreshAccessToken } from '@/lib/auth';
import { fileSession } from '@/lib/storage/fileAccess';
import { type NextRequest, NextResponse } from 'next/server';

/**
 * 刷新 Access Token
 * POST /api/auth/refresh
 * Body: { refreshToken: string }
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { refreshToken } = body;

    if (!refreshToken) {
      return NextResponse.json({ error: 'Refresh token is required' }, { status: 400 });
    }

    const result = await refreshAccessToken(refreshToken);

    if (!result.success) {
      return NextResponse.json({ error: result.error }, { status: 401 });
    }

    return fileSession(
      NextResponse.json({
        accessToken: result.accessToken,
      }),
      request,
      result.accessToken,
    );
  } catch (error) {
    console.error('Token refresh failed:', error);
    return NextResponse.json({ error: 'Token refresh failed' }, { status: 500 });
  }
}
