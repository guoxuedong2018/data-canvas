import { extendZodWithOpenApi } from '@asteasolutions/zod-to-openapi';
/**
 * OpenAPI Schemas — 通用（响应信封、错误、分页）
 */
import { z } from 'zod';

extendZodWithOpenApi(z);

// ============== 成功响应泛型包装器 ==============

export function successResponse<T extends z.ZodTypeAny>(dataSchema: T) {
  return z.object({
    success: z.literal(true).openapi({ example: true }),
    data: dataSchema,
  });
}

// ============== 错误响应 ==============

export const ErrorSchema = z.object({
  success: z.literal(false).openapi({ example: false }),
  error: z.object({
    code: z.string().openapi({ example: 'INVALID_PARAMS', description: '机器可读错误码（大写下划线）' }),
    message: z.string().openapi({ example: '请求参数无效', description: '人类可读错误描述' }),
    doc_url: z.string().url().openapi({ example: 'https://qianji.example.com/api/v1/docs#err-invalid-params' }),
    details: z.any().optional().openapi({ description: '可选的补充信息（如 Zod 校验明细）' }),
  }),
});

// ============== 通用字段类型 ==============

/**
 * 平台真实支持的字段类型（与 `src/types/index.ts` 的 FieldType 严格对齐）。
 * 注意：历史 schema 曾使用 `select` / `multi_select` / `file` / `date` / `checkbox`
 * 等不存在的类型，会导致 service 直接把脏值写库、前端无法渲染。
 * 本枚举从「平台真实类型」出发，并在下方 `normalizeFieldType()` 提供 alias 兼容。
 */
export const FieldTypeSchema = z
  .enum([
    // 展示类
    'text',
    'url',
    'image',
    'images',
    'video',
    'audio',
    'iframe',
    'html',
    // 输入类
    'markdown',
    'json',
    'single-select',
    'multi-select',
    'number',
    'assignee',
    'attachment',
    // 执行类
    'button',
    // —— 以下为兼容别名（OpenAPI 调用方更易书写，service 入口会归一化）——
    'select',
    'multi_select',
    'multiselect',
    'file',
  ])
  .openapi({
    description: [
      '字段类型；调用方应优先使用 canonical 形式（共 16 种）。',
      '',
      '**展示类**：text · url · image · images · video · audio · iframe · html',
      '**输入类**：markdown · json · single-select · multi-select · number · assignee · attachment',
      '**执行类**：button',
      '',
      '**Alias 兼容**（落库前归一化）：',
      '- `select` → `single-select`',
      '- `multi_select` / `multiselect` → `multi-select`',
      '- `file` → `attachment`',
      '',
      '完整说明与 import 自动建字段约束见 API_REFERENCE.md §8。',
    ].join('\n'),
  });

/** OpenAPI 入参类型 → 平台 canonical FieldType */
export function normalizeFieldType(input: string | undefined): string {
  if (!input) return 'text';
  switch (input) {
    case 'select':
      return 'single-select';
    case 'multi_select':
    case 'multiselect':
      return 'multi-select';
    case 'file':
      return 'attachment';
    default:
      return input;
  }
}

export const FieldDefinitionSchema = z
  .object({
    name: z.string().min(1).max(100).openapi({ example: '模型名' }),
    type: FieldTypeSchema.optional().default('text'),
  })
  .openapi({ description: '字段定义' });
