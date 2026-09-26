import { extendZodWithOpenApi } from '@asteasolutions/zod-to-openapi';
/**
 * OpenAPI Schemas — 项目相关端点
 */
import { z } from 'zod';
import { registry } from '../registry';
import { ErrorSchema, FieldDefinitionSchema, successResponse } from './common';

extendZodWithOpenApi(z);

// ============== Schema 定义 ==============

export const FieldSchema = z
  .object({
    id: z.string(),
    name: z.string(),
    type: z.string(),
    order: z.number().int(),
  })
  .openapi({ description: '字段信息' });

export const ProjectMemberSchema = z
  .object({
    userId: z.string(),
    name: z.string(),
    email: z.string().nullable().openapi({ description: '成员邮箱' }),
    role: z.enum(['owner', 'editor', 'viewer']),
  })
  .openapi({ description: '项目成员信息' });

export const ProjectSchema = z
  .object({
    id: z.string().openapi({ example: 'ckxxx...' }),
    name: z.string().openapi({ example: '模型评测' }),
    status: z.string().openapi({ example: 'active', description: '项目状态：active | completed' }),
    completedAt: z.string().nullable().openapi({ format: 'date-time', description: '完成时间' }),
    completedBy: z.string().nullable().openapi({ description: '标记完成的用户 ID' }),
    source: z.string().openapi({ example: 'manual', description: '项目来源：manual | openapi' }),
    createdAt: z.string().openapi({ format: 'date-time' }),
    updatedAt: z.string().openapi({ format: 'date-time' }),
    fields: z.array(FieldSchema),
    members: z.array(ProjectMemberSchema),
    stats: z.object({
      rowCount: z.number().int().openapi({ example: 120 }),
      fieldCount: z.number().int().openapi({ example: 8 }),
      memberCount: z.number().int().openapi({ example: 3 }),
    }),
  })
  .openapi({ description: '项目详情' });

export const ProjectListItemSchema = z
  .object({
    id: z.string(),
    name: z.string(),
    isCollaborative: z.boolean(),
    status: z.string().openapi({ example: 'active', description: '项目状态：active | completed' }),
    source: z.string().openapi({ example: 'manual', description: '项目来源：manual | openapi' }),
    rowCount: z.number().int(),
    fieldCount: z.number().int(),
    memberCount: z.number().int(),
    createdAt: z.string().openapi({ format: 'date-time' }),
    updatedAt: z.string().openapi({ format: 'date-time' }),
  })
  .openapi({ description: '项目列表条目' });

// --- Request schemas ---

export const CreateProjectBodySchema = z.object({
  name: z.string().min(1).max(100).openapi({ example: '模型评测' }),
  owners: z
    .array(z.string().email())
    .min(1)
    .max(50)
    .openapi({
      example: ['alice@example.com', 'bob@example.com'],
      description: '项目 owner 邮箱数组，至少 1 人；每个邮箱必须已在系统中注册',
    }),
  fields: z.array(FieldDefinitionSchema).optional().openapi({ description: '初始字段列表；不传则建空项目' }),
});

export const AddMembersBodySchema = z.object({
  members: z
    .array(
      z.object({
        email: z
          .string()
          .email()
          .openapi({ example: 'carol@example.com', description: '成员邮箱，必须已在系统中注册' }),
        role: z
          .enum(['editor', 'viewer'])
          .default('editor')
          .openapi({ description: '成员角色（owner 不可通过此接口赋予）' }),
      }),
    )
    .min(1)
    .openapi({
      description:
        '最多 50 人；同工号已存在则 no-op；不允许降权或移除（超过 50 人由 handler 抛 BATCH_TOO_LARGE，对齐 README F7）',
    }),
});

// ============== OpenAPI 注册 ==============

registry.registerPath({
  method: 'post',
  path: '/projects',
  tags: ['Projects'],
  summary: '创建项目',
  description: '创建新项目。`owners` 必填，至少指定 1 个已注册用户的邮箱；Key 持有者**不**自动加入 owners。',
  request: {
    headers: z.object({
      'Idempotency-Key': z.string().optional().openapi({
        description:
          '推荐提供以防重复创建。若同 Key 请求仍在处理中，将返回 409 IDEMPOTENCY_CONFLICT(reason=in_progress)，请稍后用同 Key 重试。',
        format: 'uuid',
      }),
    }),
    body: {
      content: { 'application/json': { schema: CreateProjectBodySchema } },
      required: true,
    },
  },
  responses: {
    201: {
      description: '项目创建成功',
      content: { 'application/json': { schema: successResponse(ProjectSchema) } },
    },
    400: { description: '参数无效', content: { 'application/json': { schema: ErrorSchema } } },
    401: { description: '未鉴权', content: { 'application/json': { schema: ErrorSchema } } },
    409: { description: '幂等冲突', content: { 'application/json': { schema: ErrorSchema } } },
  },
});

registry.registerPath({
  method: 'get',
  path: '/projects',
  tags: ['Projects'],
  summary: '获取项目列表',
  description: '返回当前 API Key 所属用户有权限访问的所有项目。Phase 1 不分页。',
  request: {
    query: z.object({
      status: z.enum(['active', 'completed']).optional().openapi({
        description: '按项目状态筛选；不传则返回所有状态',
      }),
    }),
  },
  responses: {
    200: {
      description: '项目列表',
      content: { 'application/json': { schema: successResponse(z.array(ProjectListItemSchema)) } },
    },
    401: { description: '未鉴权', content: { 'application/json': { schema: ErrorSchema } } },
  },
});

registry.registerPath({
  method: 'get',
  path: '/projects/{id}',
  tags: ['Projects'],
  summary: '获取项目详情（含字段 + 成员）',
  request: {
    params: z.object({ id: z.string().openapi({ description: '项目 ID' }) }),
  },
  responses: {
    200: {
      description: '项目详情',
      content: { 'application/json': { schema: successResponse(ProjectSchema) } },
    },
    401: { description: '未鉴权', content: { 'application/json': { schema: ErrorSchema } } },
    404: { description: '项目不存在', content: { 'application/json': { schema: ErrorSchema } } },
  },
});

registry.registerPath({
  method: 'patch',
  path: '/projects/{id}/status',
  tags: ['Projects'],
  summary: '切换项目状态（active / completed）',
  description: '仅 owner 角色可调用。标记为 completed 后，数据导入将被拒绝（除非 ?force=true）。',
  request: {
    params: z.object({ id: z.string().openapi({ description: '项目 ID' }) }),
    body: {
      content: {
        'application/json': {
          schema: z.object({
            status: z.enum(['active', 'completed']).openapi({ description: '目标状态' }),
          }),
        },
      },
      required: true,
    },
  },
  responses: {
    200: {
      description: '状态切换成功',
      content: {
        'application/json': {
          schema: successResponse(
            z.object({
              id: z.string(),
              status: z.string(),
              completedAt: z.string().nullable(),
              completedBy: z.string().nullable(),
            }),
          ),
        },
      },
    },
    400: { description: '参数无效', content: { 'application/json': { schema: ErrorSchema } } },
    401: { description: '未鉴权', content: { 'application/json': { schema: ErrorSchema } } },
    403: { description: '权限不足（需要 owner）', content: { 'application/json': { schema: ErrorSchema } } },
  },
});

registry.registerPath({
  method: 'post',
  path: '/projects/{id}/members',
  tags: ['Projects'],
  summary: '追加项目成员（单次 ≤ 50 人）',
  description: '仅 owner 角色可调用。已存在的成员为 no-op；不允许降权或移除。',
  request: {
    params: z.object({ id: z.string() }),
    headers: z.object({
      'Idempotency-Key': z.string().optional().openapi({
        description:
          '推荐提供以防重复追加成员。若同 Key 请求仍在处理中，将返回 409 IDEMPOTENCY_CONFLICT(reason=in_progress)，请稍后用同 Key 重试。',
        format: 'uuid',
      }),
    }),
    body: {
      content: { 'application/json': { schema: AddMembersBodySchema } },
      required: true,
    },
  },
  responses: {
    200: {
      description: '操作成功',
      content: {
        'application/json': {
          schema: successResponse(
            z.object({
              added: z.number().int().openapi({ description: '新增人数' }),
              skipped: z.number().int().openapi({ description: '已存在（no-op）人数' }),
            }),
          ),
        },
      },
    },
    400: { description: '参数无效', content: { 'application/json': { schema: ErrorSchema } } },
    403: { description: '权限不足（需要 owner）', content: { 'application/json': { schema: ErrorSchema } } },
    404: { description: '项目不存在', content: { 'application/json': { schema: ErrorSchema } } },
  },
});
