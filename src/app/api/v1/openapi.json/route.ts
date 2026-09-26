import { handleAndReturnErrorResponse } from '@/lib/openapi/errors';
import { generateSpec } from '@/lib/openapi/registry';
/**
 * GET /api/v1/openapi.json — OpenAPI Spec（公开可访问）
 *
 * 显式 import 所有 schema 文件以确保端点注册到 registry。
 * 禁止依赖 Next.js 自动加载路由模块的副作用。
 */
import { type NextRequest, NextResponse } from 'next/server';

// 显式 import 所有 schema 以注册端点
import '@/lib/openapi/schemas/apiKey';
import '@/lib/openapi/schemas/project';
import '@/lib/openapi/schemas/data';
import '@/lib/openapi/schemas/visualize';

export const dynamic = 'force-dynamic';

const RESPONSE_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Cache-Control': 'public, max-age=60',
};

export async function GET(req: NextRequest) {
  try {
    const spec = generateSpec();
    return NextResponse.json(spec, {
      headers: RESPONSE_HEADERS,
    });
  } catch (err) {
    const response = handleAndReturnErrorResponse(err, req.nextUrl.origin);
    response.headers.set('Access-Control-Allow-Origin', RESPONSE_HEADERS['Access-Control-Allow-Origin']);
    response.headers.set('Cache-Control', 'no-store');
    return response;
  }
}
