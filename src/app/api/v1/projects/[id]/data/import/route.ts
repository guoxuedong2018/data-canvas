import { createHash } from 'crypto';
import { DEFAULT_MAX_IMPORT_ROWS } from '@/lib/constants/import';
import { getLogger } from '@/lib/log/app-logger';
import { OpenApiError } from '@/lib/openapi/errors';
import { checkMemoryPressure } from '@/lib/openapi/middleware/memoryGuard';
import { type ImportMode, importData } from '@/lib/openapi/services/dataImport.service';
import {
  checkIdempotency,
  recordIdempotency,
  releaseIdempotencyReservation,
} from '@/lib/openapi/services/idempotency.service';
import { withOpenApiRoute } from '@/lib/openapi/withOpenApiRoute';
import { prisma } from '@/lib/prisma';
import { invalidateProjectCache } from '@/lib/projectCache';
import { projectEventBus } from '@/lib/serverEvents';
/**
 * POST /api/v1/projects/:id/data/import — 数据导入（CSV / JSON / JSONL / XLSX）
 *
 * Idempotency-Key 必填（防重复导入）。
 * 文件通过 multipart/form-data 上传，handler 自行解析。
 */
import { type NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';

const IMPORT_MODES: ImportMode[] = ['append', 'upsert', 'replace'];

export const POST = async (req: NextRequest, rc: { params: Promise<Record<string, string>> }) => {
  return withOpenApiRoute({
    method: 'POST',
    path: '/v1/projects/{id}/data/import',
    summary: '导入数据',
    auth: 'apiKey',
    requiredRole: 'editor',
    response: z.unknown(),
    handler: async ({ userId, apiKeyId, maxImportRows, params }) => {
      if (!userId) {
        throw new OpenApiError({ code: 'UNAUTHORIZED' });
      }

      // 内存保护：堆使用率超 80% 时拒绝新导入
      checkMemoryPressure();

      // 必须提供 Idempotency-Key
      const idempotencyKey = req.headers.get('idempotency-key');
      if (!idempotencyKey) {
        throw new OpenApiError({ code: 'IDEMPOTENCY_KEY_REQUIRED' });
      }

      // 解析 multipart/form-data
      const formData = await req.formData();
      const file = formData.get('file') as File | null;
      const mode = (formData.get('mode') as string) || 'append';
      const keyFieldsRaw = (formData.get('keyFields') as string) || '';
      const createFields = (formData.get('createFields') as string) !== 'false'; // 默认 true

      if (!file) {
        throw new OpenApiError({ code: 'INVALID_PARAMS', details: 'file 字段必填' });
      }
      if (!IMPORT_MODES.includes(mode as ImportMode)) {
        throw new OpenApiError({ code: 'INVALID_IMPORT_MODE' });
      }
      const importMode = mode as ImportMode;

      const keyFields = keyFieldsRaw
        ? keyFieldsRaw
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
        : [];

      // 读取文件 buffer
      const arrayBuffer = await file.arrayBuffer();
      const buffer = Buffer.from(arrayBuffer);

      // 幂等检查（包含文件内容哈希，防止同名不同内容被静默回放）
      const fileContentHash = createHash('sha256').update(buffer).digest('hex');
      const idempotencyBody = { fileName: file.name, mode: importMode, keyFields, createFields, fileContentHash };
      let reservationId: string | undefined;
      if (apiKeyId) {
        const idempotency = await checkIdempotency({
          apiKeyId,
          idempotencyKey,
          endpoint: `POST /v1/projects/${params.id}/data/import`,
          requestBody: idempotencyBody,
        });
        if (idempotency.hit) {
          return NextResponse.json(idempotency.responseBody, { status: idempotency.responseStatus });
        }
        reservationId = idempotency.reservationId;
      }

      // 项目完成状态守卫：已完成项目拒绝导入，除非 ?force=true
      const force = req.nextUrl.searchParams.get('force') === 'true';
      const projectForGuard = await prisma.project.findUnique({
        where: { id: params.id },
        select: { status: true },
      });
      if (projectForGuard?.status === 'completed' && !force) {
        if (idempotencyKey && apiKeyId && reservationId) {
          await releaseIdempotencyReservation({ reservationId, apiKeyId, idempotencyKey }).catch(() => {});
        }
        throw new OpenApiError({ code: 'PROJECT_COMPLETED' });
      }
      if (projectForGuard?.status === 'completed' && force) {
        getLogger().info('Force import on completed project', {
          projectId: params.id,
          apiKeyId,
          userId,
          timestamp: new Date().toISOString(),
        });
      }

      let businessSucceeded = false;
      try {
        const result = await importData({
          projectId: params.id,
          fileBuffer: buffer,
          fileName: file.name,
          mode: importMode,
          keyFields: keyFields.length > 0 ? keyFields : undefined,
          maxRows: maxImportRows ?? DEFAULT_MAX_IMPORT_ROWS,
          createFields,
          userId,
        });
        businessSucceeded = true;

        const { historyEntryId, ...publicResult } = result;
        const responseBody = { success: true, data: publicResult };

        // 落库幂等记录
        if (apiKeyId && reservationId) {
          try {
            await recordIdempotency({
              reservationId,
              apiKeyId,
              idempotencyKey,
              endpoint: `POST /v1/projects/${params.id}/data/import`,
              requestBody: idempotencyBody,
              responseStatus: 201,
              responseBody,
            });
          } catch (recordErr) {
            console.error(
              '[openapi] recordIdempotency failed after business succeeded; keeping reservation in_progress to prevent double-write',
              {
                apiKeyId,
                idempotencyKey,
                endpoint: `POST /v1/projects/${params.id}/data/import`,
                error: recordErr,
              },
            );
          }
        }

        invalidateProjectCache(params.id);
        projectEventBus.emit(params.id, 'data-imported', {
          mode: importMode,
          rowCount: publicResult.imported,
        });
        if (historyEntryId) {
          projectEventBus.emit(params.id, 'history-updated', { id: historyEntryId });
        }

        return NextResponse.json(responseBody, { status: 201 });
      } catch (err) {
        if (!businessSucceeded && idempotencyKey && apiKeyId && reservationId) {
          await releaseIdempotencyReservation({ reservationId, apiKeyId, idempotencyKey }).catch(() => {});
        }
        throw err;
      }
    },
  })(req, rc);
};
