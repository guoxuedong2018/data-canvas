import { CreateProjectBodySchema } from '@/lib/openapi/schemas/project';
import {
  checkIdempotency,
  recordIdempotency,
  releaseIdempotencyReservation,
} from '@/lib/openapi/services/idempotency.service';
import { createProject, getProjectList } from '@/lib/openapi/services/project.service';
import { withOpenApiRoute } from '@/lib/openapi/withOpenApiRoute';
/**
 * POST /api/v1/projects  — 创建项目
 * GET  /api/v1/projects  — 项目列表
 */
import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { z } from 'zod';

// 导入 schemas 以确保 OpenAPI registry 注册
import '@/lib/openapi/schemas/project';

export const POST = async (req: NextRequest, rc: { params: Promise<Record<string, string>> }) => {
  return withOpenApiRoute({
    method: 'POST',
    path: '/v1/projects',
    summary: '创建项目',
    auth: 'apiKey',
    body: CreateProjectBodySchema,
    response: z.unknown(),
    handler: async ({ userId, apiKeyId, body }) => {
      const { name, owners, fields } = body as z.infer<typeof CreateProjectBodySchema>;

      // 幂等检查
      const idempotencyKey = req.headers.get('idempotency-key');
      let reservationId: string | undefined;
      if (idempotencyKey && apiKeyId) {
        const idempotency = await checkIdempotency({
          apiKeyId,
          idempotencyKey,
          endpoint: 'POST /v1/projects',
          requestBody: { name, owners, fields },
        });
        if (idempotency.hit) {
          return NextResponse.json(idempotency.responseBody, { status: idempotency.responseStatus });
        }
        reservationId = idempotency.reservationId;
      }

      // businessSucceeded 一旦置 true，任何后续错误都不能释放幂等占位
      // 否则客户端重试会触发第二次业务执行 → 双写
      let businessSucceeded = false;
      try {
        const project = await createProject({
          name,
          ownerEmails: owners,
          fields,
        });
        businessSucceeded = true;

        const responseBody = { success: true, data: project };

        // 落库幂等记录（UPDATE 占位记录为最终响应）
        // 这里失败不能回滚业务，也不能释放占位；占位留在 in_progress 状态防重试双写，24h 后自动过期
        if (idempotencyKey && apiKeyId && reservationId) {
          try {
            await recordIdempotency({
              reservationId,
              apiKeyId,
              idempotencyKey,
              endpoint: 'POST /v1/projects',
              requestBody: { name, owners, fields },
              responseStatus: 201,
              responseBody,
            });
          } catch (recordErr) {
            console.error(
              '[openapi] recordIdempotency failed after business succeeded; keeping reservation in_progress to prevent double-write',
              {
                apiKeyId,
                idempotencyKey,
                endpoint: 'POST /v1/projects',
                error: recordErr,
              },
            );
          }
        }

        return NextResponse.json(responseBody, { status: 201 });
      } catch (err) {
        // 仅在业务未执行成功时释放占位；业务成功后的 record 失败已在内层 catch 处理
        if (!businessSucceeded && idempotencyKey && apiKeyId && reservationId) {
          await releaseIdempotencyReservation({ reservationId, apiKeyId, idempotencyKey }).catch(() => {});
        }
        throw err;
      }
    },
  })(req, rc);
};

export const GET = withOpenApiRoute({
  method: 'GET',
  path: '/v1/projects',
  summary: '项目列表',
  auth: 'apiKey',
  query: z.object({
    status: z.enum(['active', 'completed']).optional(),
  }),
  response: z.unknown(),
  handler: async ({ userId, query }) => {
    const projects = await getProjectList(userId!, query.status);
    return NextResponse.json({ success: true, data: projects });
  },
});
