import { CreateApiKeyBodySchema } from '@/lib/openapi/schemas/apiKey';
import { createApiKey, listApiKeys } from '@/lib/openapi/services/apiKey.service';
import { withOpenApiRoute } from '@/lib/openapi/withOpenApiRoute';
/**
 * POST  /api/v1/auth/keys  — 新建 API Key
 * GET   /api/v1/auth/keys  — 获取 Key 列表
 *
 * 鉴权：Web 登录态（JWT/Cookie），不能用 API Key 调用。
 */
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';

// 导入 schemas 以确保 OpenAPI registry 注册
import '@/lib/openapi/schemas/apiKey';

export const POST = withOpenApiRoute({
  method: 'POST',
  path: '/v1/auth/keys',
  summary: '新建 API Key',
  auth: 'jwt',
  body: CreateApiKeyBodySchema,
  response: z.unknown(),
  handler: async ({ userId, body }) => {
    const { name, expiresInDays } = body as z.infer<typeof CreateApiKeyBodySchema>;
    const result = await createApiKey({ userId: userId!, name, expiresInDays });
    return NextResponse.json({ success: true, data: result }, { status: 201 });
  },
});

export const GET = withOpenApiRoute({
  method: 'GET',
  path: '/v1/auth/keys',
  summary: 'API Key 列表',
  auth: 'jwt',
  response: z.unknown(),
  handler: async ({ userId }) => {
    const keys = await listApiKeys(userId!);
    return NextResponse.json({ success: true, data: keys });
  },
});
