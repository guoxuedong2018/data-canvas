import prisma from '@/lib/prisma';
import { NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * 健康检查 API
 *
 * GET /api/health
 * GET /api/health?full=true  (包含数据库检查)
 *
 * 返回应用和数据库连接状态
 */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const fullCheck = searchParams.get('full') === 'true';

  // 基础健康检查（不检查数据库，用于容器启动探针）
  if (!fullCheck) {
    return NextResponse.json({
      status: 'healthy',
      timestamp: new Date().toISOString(),
    });
  }

  // 完整健康检查（包含数据库）
  try {
    // 检查数据库连接
    await prisma.$queryRaw`SELECT 1`;

    return NextResponse.json({
      status: 'healthy',
      timestamp: new Date().toISOString(),
      database: 'connected',
    });
  } catch (error) {
    console.error('Health check failed:', error);
    return NextResponse.json(
      {
        status: 'unhealthy',
        timestamp: new Date().toISOString(),
        database: 'disconnected',
        error: error instanceof Error ? error.message : 'Unknown error',
      },
      { status: 503 },
    );
  }
}
