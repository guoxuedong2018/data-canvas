import { extendZodWithOpenApi } from '@asteasolutions/zod-to-openapi';
/**
 * OpenAPI Schemas — API Key 管理端点
 */
import { z } from 'zod';
import { registry } from '../registry';
import { ErrorSchema, successResponse } from './common';

extendZodWithOpenApi(z);

// ============== 请求/响应 Schema ==============

export const CreateApiKeyBodySchema = z.object({
  name: z.string().min(1).max(100).openapi({ example: 'CI Pipeline', description: 'Key 名称（1-100 字符）' }),
  expiresInDays: z
    .number()
    .int()
    .min(1)
    .max(3650)
    .optional()
    .openapi({ example: 90, description: '有效期天数（1-3650）；不传表示永不过期' }),
});

export const ApiKeyItemSchema = z
  .object({
    id: z.string().openapi({ example: 'ckxxx...' }),
    name: z.string().openapi({ example: 'CI Pipeline' }),
    keyPrefix: z.string().openapi({ example: 'qj_a1b2c3d4', description: 'Key 前缀（仅供识别，不是完整 Key）' }),
    expiresAt: z.string().nullable().openapi({ example: '2026-08-11T10:00:00.000Z', format: 'date-time' }),
    isActive: z.boolean().openapi({ example: true }),
    createdAt: z.string().openapi({ example: '2026-05-13T10:00:00.000Z', format: 'date-time' }),
  })
  .openapi({ description: 'API Key 信息' });

export const CreateApiKeyResponseSchema = successResponse(
  ApiKeyItemSchema.extend({
    key: z.string().openapi({
      example: 'qj_a1b2c3d4e5f6789012345678901234567890abcdef1234567890abcdef12345678',
      description: '⚠️ 仅本次返回明文，之后不再可查；请立即保存',
    }),
  }),
);

export const ListApiKeysResponseSchema = successResponse(z.array(ApiKeyItemSchema));
export const DeleteApiKeyResponseSchema = successResponse(z.object({ id: z.string(), isActive: z.literal(false) }));

// ============== OpenAPI 注册 ==============

registry.registerPath({
  method: 'post',
  path: '/auth/keys',
  tags: ['API Keys'],
  summary: '新建 API Key',
  description:
    '**需要 Web 登录态（Cookie / JWT），不能用 API Key 调用。**\n\n新建成功后明文 Key 仅返回一次，请立即保存。',
  security: [], // 此端点用 JWT，不是 ApiKeyAuth
  request: {
    body: {
      content: { 'application/json': { schema: CreateApiKeyBodySchema } },
      required: true,
    },
  },
  responses: {
    201: {
      description: 'Key 创建成功',
      content: { 'application/json': { schema: CreateApiKeyResponseSchema } },
    },
    400: { description: '参数无效', content: { 'application/json': { schema: ErrorSchema } } },
    401: { description: '未登录', content: { 'application/json': { schema: ErrorSchema } } },
  },
});

registry.registerPath({
  method: 'get',
  path: '/auth/keys',
  tags: ['API Keys'],
  summary: '获取 API Key 列表',
  description: '**需要 Web 登录态。** 仅返回当前用户自己的 Key。',
  security: [],
  responses: {
    200: {
      description: 'Key 列表',
      content: { 'application/json': { schema: ListApiKeysResponseSchema } },
    },
    401: { description: '未登录', content: { 'application/json': { schema: ErrorSchema } } },
  },
});

registry.registerPath({
  method: 'delete',
  path: '/auth/keys/{keyId}',
  tags: ['API Keys'],
  summary: '删除 API Key（立即失效）',
  description: '**需要 Web 登录态。** 软删除（isActive=false），删除后立即生效。',
  security: [],
  request: {
    params: z.object({ keyId: z.string().openapi({ description: 'API Key ID' }) }),
  },
  responses: {
    200: {
      description: '删除成功',
      content: { 'application/json': { schema: DeleteApiKeyResponseSchema } },
    },
    403: { description: '只能删除自己的 Key', content: { 'application/json': { schema: ErrorSchema } } },
    404: { description: 'Key 不存在', content: { 'application/json': { schema: ErrorSchema } } },
  },
});
