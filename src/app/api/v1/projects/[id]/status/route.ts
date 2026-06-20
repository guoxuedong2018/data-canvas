/**
 * PATCH /api/v1/projects/:id/status — 切换项目状态（active / completed）
 */
import { withOpenApiRoute } from '@/lib/openapi/withOpenApiRoute';
import { setProjectStatus } from '@/lib/openapi/services/project.service';
import { z } from 'zod';

export const PATCH = withOpenApiRoute({
  method: 'PATCH',
  path: '/v1/projects/{id}/status',
  summary: '切换项目状态',
  auth: 'apiKey',
  requiredRole: 'owner',
  body: z.object({
    status: z.enum(['active', 'completed']),
  }),
  response: z.unknown(),
  handler: async ({ userId, params, body }) => {
    const result = await setProjectStatus(params.id, userId!, body.status);
    return result;
  },
});
