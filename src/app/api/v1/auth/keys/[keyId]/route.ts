/**
 * DELETE /api/v1/auth/keys/:keyId — 删除 API Key（立即失效）
 */
import { NextResponse } from 'next/server';
import { withOpenApiRoute } from '@/lib/openapi/withOpenApiRoute';
import { deleteApiKey } from '@/lib/openapi/services/apiKey.service';
import { z } from 'zod';

export const DELETE = withOpenApiRoute({
  method: 'DELETE',
  path: '/v1/auth/keys/{keyId}',
  summary: '删除 API Key',
  auth: 'jwt',
  response: z.unknown(),
  handler: async ({ userId, params }) => {
    const result = await deleteApiKey(params.keyId, userId!);
    return NextResponse.json({ success: true, data: result });
  },
});
