import { OpenApiError } from '@/lib/openapi/errors';
import { AddMembersBodySchema } from '@/lib/openapi/schemas/project';
import {
  checkIdempotency,
  recordIdempotency,
  releaseIdempotencyReservation,
} from '@/lib/openapi/services/idempotency.service';
import { addProjectMembers } from '@/lib/openapi/services/member.service';
import { withOpenApiRoute } from '@/lib/openapi/withOpenApiRoute';
/**
 * POST /api/v1/projects/:id/members — 追加项目成员（单次 ≤ 50 人）
 */
import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { z } from 'zod';

export const POST = async (req: NextRequest, rc: { params: Promise<Record<string, string>> }) => {
  return withOpenApiRoute({
    method: 'POST',
    path: '/v1/projects/{id}/members',
    summary: '追加项目成员',
    auth: 'apiKey',
    requiredRole: 'owner',
    body: AddMembersBodySchema,
    response: z.unknown(),
    handler: async ({ userId, apiKeyId, body, params }) => {
      const { members } = body as z.infer<typeof AddMembersBodySchema>;

      // README F7：单次 ≤ 50 人；超过返回 BATCH_TOO_LARGE（业务错误码，区别于通用 INVALID_PARAMS）
      if (members.length > 50) {
        throw new OpenApiError({ code: 'BATCH_TOO_LARGE', details: { received: members.length, max: 50 } });
      }

      // 幂等检查
      const idempotencyKey = req.headers.get('idempotency-key');
      let reservationId: string | undefined;
      if (idempotencyKey && apiKeyId) {
        const idempotency = await checkIdempotency({
          apiKeyId,
          idempotencyKey,
          endpoint: `POST /v1/projects/${params.id}/members`,
          requestBody: { members },
        });
        if (idempotency.hit) {
          return NextResponse.json(idempotency.responseBody, { status: idempotency.responseStatus });
        }
        reservationId = idempotency.reservationId;
      }

      let businessSucceeded = false;
      try {
        const result = await addProjectMembers({
          projectId: params.id,
          callerUserId: userId!,
          members,
        });
        businessSucceeded = true;

        const responseBody = { success: true, data: result };

        if (idempotencyKey && apiKeyId && reservationId) {
          try {
            await recordIdempotency({
              reservationId,
              apiKeyId,
              idempotencyKey,
              endpoint: `POST /v1/projects/${params.id}/members`,
              requestBody: { members },
              responseStatus: 200,
              responseBody,
            });
          } catch (recordErr) {
            console.error(
              '[openapi] recordIdempotency failed after business succeeded; keeping reservation in_progress to prevent double-write',
              {
                apiKeyId,
                idempotencyKey,
                endpoint: `POST /v1/projects/${params.id}/members`,
                error: recordErr,
              },
            );
          }
        }

        return NextResponse.json(responseBody);
      } catch (err) {
        if (!businessSucceeded && idempotencyKey && apiKeyId && reservationId) {
          await releaseIdempotencyReservation({ reservationId, apiKeyId, idempotencyKey }).catch(() => {});
        }
        throw err;
      }
    },
  })(req, rc);
};
