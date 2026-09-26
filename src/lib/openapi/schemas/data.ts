import { DEFAULT_MAX_IMPORT_ROWS } from '@/lib/constants/import';
import { extendZodWithOpenApi } from '@asteasolutions/zod-to-openapi';
/**
 * OpenAPI Schemas — 数据查询 / 导入 / 导出端点
 */
import { z } from 'zod';
import { registry } from '../registry';
import { ErrorSchema, successResponse } from './common';

extendZodWithOpenApi(z);

// ============== 查询参数 Schema ==============

export const DataQuerySchema = z.object({
  filter: z.string().optional().openapi({
    example: '[{"field":"评分","operator":"gt","value":80}]',
    description:
      'JSON 序列化的过滤规则数组。每条规则形如 `{field: 字段名, operator, value, logic?: "and"|"or"}`，与 Web UI filterRules 算子完全兼容（eq/ne/gt/lt/gte/lte/contains/not_contains/is_empty/is_not_empty/array_count_*）',
  }),
  sort: z.string().optional().openapi({
    example: '评分:desc,模型名:asc',
    description:
      '排序规则。支持两种格式：(1) 简洁字符串 `字段:asc|desc`（多条用逗号分隔，或 `-字段` 表示降序）；(2) JSON 数组 `[{"field":"评分","direction":"desc"}]`',
  }),
  fields: z.string().optional().openapi({
    example: '模型名,评分',
    description: '逗号分隔的字段名列表；不传则返回所有字段',
  }),
});

export const ExportQuerySchema = z.object({
  format: z.enum(['csv', 'json', 'jsonl', 'xlsx']).default('json').openapi({ description: '导出格式' }),
  filter: z.string().optional().openapi({ description: '同 GET /data 的 filter 参数' }),
  fields: z.string().optional().openapi({ description: '同 GET /data 的 fields 参数' }),
});

// ============== 导入 Schema ==============

export const ImportMode = z.enum(['append', 'upsert', 'replace']).openapi({
  description: 'append：追加新行；upsert：按 keyFields 匹配更新或插入；replace：以文件表头同步字段集合并替换全部数据行',
});

// ============== 响应 Schema ==============

const DataFieldSchema = z
  .object({
    id: z.string().openapi({ description: '字段 ID' }),
    name: z.string().openapi({ description: '字段名' }),
    type: z.string().openapi({ description: '字段类型' }),
  })
  .openapi({
    example: { id: 'fldA', name: '模型名', type: 'text' },
  });

const DataCellSchema = z
  .object({
    value: z.string().openapi({ description: '单元格值；与平台 CellData.value 存储一致' }),
    version: z.number().int().openapi({ description: '单元格版本号' }),
  })
  .openapi({
    example: { value: 'GPT-4', version: 3 },
  });

export const DataRowSchema = z
  .object({
    id: z.string().openapi({ description: '行 ID' }),
    order: z.number().openapi({ description: '行排序值' }),
    cells: z.record(z.string(), DataCellSchema).openapi({
      description: '按 fieldId 索引的单元格数据；仅包含本次查询选中的字段',
      example: {
        fldA: { value: 'GPT-4', version: 3 },
        fldB: { value: '92', version: 1 },
      },
    }),
  })
  .openapi({
    example: {
      id: 'rowA',
      order: 1,
      cells: {
        fldA: { value: 'GPT-4', version: 3 },
        fldB: { value: '92', version: 1 },
      },
    },
  });

export const DataResponseSchema = successResponse(
  z.object({
    fields: z.array(DataFieldSchema),
    rows: z.array(DataRowSchema),
    total: z.number().int().openapi({ description: '过滤后的行数' }),
  }),
);

export const ImportResponseSchema = successResponse(
  z.object({
    imported: z.number().int().openapi({ description: '文件中读取到的总行数' }),
    inserted: z.number().int().openapi({ description: '新插入的行数' }),
    updated: z.number().int().openapi({ description: 'upsert 模式下更新的行数' }),
    skipped: z.number().int().openapi({ description: '跳过的行数（upsert no-op）' }),
    fieldsCreated: z.array(z.string()).openapi({ description: '本次创建的字段名列表' }),
    deletedRows: z.number().int().openapi({ description: 'replace 模式下被替换前的数据行数；其他模式为 0' }),
    deletedFields: z
      .number()
      .int()
      .openapi({ description: 'replace 模式下因文件表头缺失而删除的旧字段数；其他模式为 0' }),
    errors: z
      .array(
        z.object({
          row: z.number().int(),
          message: z.string(),
        }),
      )
      .openapi({ description: '前 100 条行级错误' }),
    errorsTruncated: z.boolean().openapi({ description: '错误列表是否被截断（超过 100 条）' }),
    totalErrors: z.number().int(),
  }),
);

// ============== OpenAPI 注册 ==============

registry.registerPath({
  method: 'get',
  path: '/projects/{id}/data',
  tags: ['Data'],
  summary: '查询项目数据',
  description: 'Phase 1 不分页（返回全量过滤结果）。大批量消费建议使用 `/data/export?format=jsonl`。',
  request: {
    params: z.object({ id: z.string() }),
    query: DataQuerySchema,
  },
  responses: {
    200: {
      description: '数据查询结果',
      content: { 'application/json': { schema: DataResponseSchema } },
    },
    400: { description: '过滤语法无效', content: { 'application/json': { schema: ErrorSchema } } },
    401: { description: '未鉴权', content: { 'application/json': { schema: ErrorSchema } } },
    404: { description: '项目不存在', content: { 'application/json': { schema: ErrorSchema } } },
  },
});

registry.registerPath({
  method: 'post',
  path: '/projects/{id}/data/import',
  tags: ['Data'],
  summary: '导入数据（CSV / JSON / JSONL / XLSX）',
  description: `\`Idempotency-Key\` 必填（防重复导入）。同 Key + 同文件内容 + 同导入参数会回放；同 Key 仍在处理中会返回 409 IDEMPOTENCY_CONFLICT(reason=in_progress)，请稍后用同 Key 重试。文件 ≤ 50MB，行数 ≤ \`maxImportRows\`（默认 ${DEFAULT_MAX_IMPORT_ROWS}）。`,
  request: {
    params: z.object({ id: z.string() }),
    query: z.object({
      force: z.coerce.boolean().optional().openapi({
        description: '项目状态为 completed 时，传 true 可强制导入',
      }),
    }),
    headers: z.object({
      'Idempotency-Key': z.string().openapi({
        description:
          '必填，防止重试导致重复入库（推荐使用 UUID）。同 Key 仍在处理中时返回 409 IDEMPOTENCY_CONFLICT(reason=in_progress)，请稍后用同 Key 重试。',
        format: 'uuid',
      }),
    }),
    body: {
      content: {
        'multipart/form-data': {
          schema: z.object({
            file: z.string().openapi({
              type: 'string',
              format: 'binary',
              description: '要导入的文件（CSV / JSON / JSONL / XLSX），≤ 50MB',
            }),
            mode: ImportMode,
            keyFields: z
              .string()
              .optional()
              .openapi({ description: 'mode=upsert 时必填；逗号分隔的字段名，用于匹配已有行' }),
            createFields: z
              .boolean()
              .optional()
              .default(true)
              .openapi({ description: 'append/upsert 中是否自动创建缺失字段；replace 中表头始终作为字段集合事实源' }),
          }),
        },
      },
      required: true,
    },
  },
  responses: {
    201: {
      description: '导入完成',
      content: { 'application/json': { schema: ImportResponseSchema } },
    },
    400: {
      description: '参数无效 / 文件过大 / 行数超限 / 歧义 key',
      content: { 'application/json': { schema: ErrorSchema } },
    },
    401: { description: '未鉴权', content: { 'application/json': { schema: ErrorSchema } } },
    403: { description: '角色不足（需要 editor/owner）', content: { 'application/json': { schema: ErrorSchema } } },
    409: { description: '幂等冲突', content: { 'application/json': { schema: ErrorSchema } } },
  },
});

registry.registerPath({
  method: 'get',
  path: '/projects/{id}/data/export',
  tags: ['Data'],
  summary: '导出数据（CSV / JSON / JSONL / XLSX）',
  request: {
    params: z.object({ id: z.string() }),
    query: ExportQuerySchema,
  },
  responses: {
    200: {
      description: '文件流',
      content: {
        'text/csv': { schema: z.string().openapi({ description: 'CSV 文件' }) },
        'application/json': { schema: z.array(DataRowSchema).openapi({ description: 'JSON 数组' }) },
        'application/x-ndjson': { schema: z.string().openapi({ description: 'JSONL，每行一个 JSON 对象' }) },
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': {
          schema: z.string().openapi({ description: 'XLSX 二进制' }),
        },
      },
    },
    400: { description: '参数无效', content: { 'application/json': { schema: ErrorSchema } } },
    401: { description: '未鉴权', content: { 'application/json': { schema: ErrorSchema } } },
    404: { description: '项目不存在', content: { 'application/json': { schema: ErrorSchema } } },
  },
});
