import { OpenApiError } from '@/lib/openapi/errors';
import { VisualizeConfigSchema } from '@/lib/openapi/schemas/visualize';
import { flattenVisualizeConfig } from '@/lib/openapi/services/visualize.service';
import { withOpenApiRoute } from '@/lib/openapi/withOpenApiRoute';
import { prisma } from '@/lib/prisma';
/**
 * GET /api/v1/projects/:id/visualize — 获取看板配置（只读）
 */
import { NextResponse } from 'next/server';

// 导入 schemas 以确保 OpenAPI registry 注册
import '@/lib/openapi/schemas/visualize';

export const GET = withOpenApiRoute({
  method: 'GET',
  path: '/v1/projects/{id}/visualize',
  summary: '获取看板配置',
  auth: 'apiKey',
  requiredRole: 'viewer',
  response: VisualizeConfigSchema,
  handler: async ({ params }) => {
    const project = await prisma.project.findUnique({
      where: { id: params.id },
      select: { visualizeConfig: true },
    });

    if (!project) {
      throw new OpenApiError({ code: 'PROJECT_NOT_FOUND' });
    }

    const { widgets, layouts } = flattenVisualizeConfig(project.visualizeConfig);

    return NextResponse.json({
      success: true,
      data: { widgets, layouts },
    });
  },
});
