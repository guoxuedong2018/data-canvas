import { ExportQuerySchema } from '@/lib/openapi/schemas/data';
import { exportData } from '@/lib/openapi/services/dataExport.service';
import { withOpenApiRoute } from '@/lib/openapi/withOpenApiRoute';
/**
 * GET /api/v1/projects/:id/data/export — 数据导出（CSV / JSON / JSONL / XLSX）
 */
import { type NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';

export const GET = async (req: NextRequest, rc: { params: Promise<Record<string, string>> }) => {
  return withOpenApiRoute({
    method: 'GET',
    path: '/v1/projects/{id}/data/export',
    summary: '导出数据',
    auth: 'apiKey',
    requiredRole: 'viewer',
    query: ExportQuerySchema,
    response: z.unknown(),
    handler: async ({ params, query }) => {
      const { format, filter, fields } = query as z.infer<typeof ExportQuerySchema>;
      return exportData({ projectId: params.id, format, filter, fields });
    },
  })(req, rc);
};
