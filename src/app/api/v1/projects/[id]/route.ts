import { getProjectDetail } from '@/lib/openapi/services/project.service';
import { withOpenApiRoute } from '@/lib/openapi/withOpenApiRoute';
/**
 * GET /api/v1/projects/:id — 项目详情（含字段 + 成员）
 */
import { NextResponse } from 'next/server';
import { z } from 'zod';

export const GET = withOpenApiRoute({
  method: 'GET',
  path: '/v1/projects/{id}',
  summary: '项目详情',
  auth: 'apiKey',
  requiredRole: 'viewer',
  response: z.unknown(),
  handler: async ({ params }) => {
    const project = await getProjectDetail(params.id);
    return NextResponse.json({ success: true, data: project });
  },
});
