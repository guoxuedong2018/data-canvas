/**
 * OpenAPI Platform — 错误类 + 错误码常量 + 统一响应信封
 *
 * 参照 Dub.co errors.ts 的 errorSchemaFactory 模式：
 * - 每个 code 有 message 和 doc_url 锚点
 * - handler 内 throw new OpenApiError(...)，wrapper 捕获并转为标准 Failure 信封
 */
import { NextResponse } from 'next/server';

// ============== 错误码表（Phase 1 完整清单）==============

export const ERROR_CODES = {
  // 通用
  INVALID_PARAMS: { status: 400, message: '请求参数无效' },
  UNAUTHORIZED: { status: 401, message: '未提供有效的鉴权凭证' },
  FORBIDDEN: { status: 403, message: '权限不足' },
  NOT_FOUND: { status: 404, message: '资源不存在' },
  CONFLICT: { status: 409, message: '资源冲突' },
  RATE_LIMIT_EXCEEDED: { status: 429, message: '请求频率超出限制，请稍后重试' },
  INTERNAL_ERROR: { status: 500, message: '服务器内部错误' },

  // API Key
  API_KEY_INVALID: { status: 401, message: 'API Key 无效或已过期' },
  API_KEY_DISABLED: { status: 401, message: 'API Key 已被停用' },
  API_KEY_NOT_FOUND: { status: 404, message: 'API Key 不存在' },
  API_KEY_FORBIDDEN: { status: 403, message: '只能操作自己的 API Key' },

  // 项目
  PROJECT_NOT_FOUND: { status: 404, message: '项目不存在或无权访问' },
  OWNERS_REQUIRED: { status: 400, message: 'owners 字段必填，至少提供 1 个 owner 邮箱' },
  USER_NOT_FOUND: { status: 400, message: '邮箱对应的用户不存在，请该用户先注册账号' },
  INVALID_OWNER_TYPE: { status: 400, message: '邮箱对应的用户不符合项目成员要求' },

  // 成员
  BATCH_TOO_LARGE: { status: 413, message: '单次操作人数超过上限（50 人）' },

  // 幂等
  IDEMPOTENCY_CONFLICT: { status: 409, message: '相同 Idempotency-Key 已用于不同请求体，请换用新的 Key' },
  IDEMPOTENCY_KEY_REQUIRED: { status: 400, message: 'POST 数据导入端点必须携带 Idempotency-Key 请求头' },

  // 数据导入
  FILE_TOO_LARGE: { status: 400, message: '文件超过 300MB 限制' },
  IMPORT_MEMORY_PRESSURE: { status: 503, message: '服务器内存压力过大，导入请求暂时无法处理，请稍后重试' },
  IMPORT_ROW_LIMIT: { status: 400, message: '导入行数超过当前 Key 的上限（maxImportRows）' },
  INVALID_IMPORT_MODE: { status: 400, message: 'mode 必须是 append、upsert 或 replace' },
  UPSERT_KEY_FIELDS_REQUIRED: { status: 400, message: 'mode=upsert 时 keyFields 必填' },
  AMBIGUOUS_KEY: { status: 400, message: '导入文件中存在相同 keyFields 的多行数据（歧义）' },
  UNSUPPORTED_FILE_FORMAT: { status: 400, message: '不支持的文件格式，仅支持 csv / json / jsonl / xlsx / xls' },
  INVALID_FILE_CONTENT: { status: 400, message: '文件内容解析失败，请检查格式是否合法' },
  INVALID_FILTER: { status: 400, message: 'filter 参数语法无效' },

  // 项目生命周期
  PROJECT_COMPLETED: {
    status: 409,
    message: '项目已标记为已完成，导入被拒绝。如需强制覆盖，请添加 ?force=true 参数。',
  },

  // 看板
  WIDGET_NOT_FOUND: { status: 404, message: '指定的 Widget 不存在' },
  UNSUPPORTED_WIDGET_TYPE: {
    status: 400,
    message: 'API 仅支持基础图表的数据导出（kpi / bar / line / pie / table），请在 Web UI「分析」Tab 中查看该 Widget',
  },
} as const;

export type ErrorCode = keyof typeof ERROR_CODES;

// ============== 文档基础 URL（可通过环境变量覆盖）==============

function normalizeBaseUrl(url: string | undefined): string | undefined {
  const normalized = url?.trim().replace(/\/+$/, '');
  return normalized || undefined;
}

function getDocBaseUrl(origin?: string): string | undefined {
  return (
    normalizeBaseUrl(process.env.NEXT_PUBLIC_APP_URL) ??
    normalizeBaseUrl(process.env.APP_URL) ??
    normalizeBaseUrl(origin)
  );
}

export function buildDocUrl(code: ErrorCode, origin?: string): string {
  const path = `/api/v1/docs#err-${code.toLowerCase().replace(/_/g, '-')}`;
  const baseUrl = getDocBaseUrl(origin);
  return baseUrl ? `${baseUrl}${path}` : path;
}

// ============== OpenApiError 类 ==============

export class OpenApiError extends Error {
  public readonly code: ErrorCode;
  public readonly status: number;
  public readonly details?: unknown;
  public readonly docUrl: string;

  constructor(opts: {
    code: ErrorCode;
    message?: string;
    details?: unknown;
  }) {
    const def = ERROR_CODES[opts.code];
    super(opts.message || def.message);
    this.name = 'OpenApiError';
    this.code = opts.code;
    this.status = def.status;
    this.details = opts.details;
    this.docUrl = buildDocUrl(opts.code);
  }
}

// ============== 标准 Failure 响应生成 ==============

export interface FailureResponse {
  success: false;
  error: {
    code: string;
    message: string;
    doc_url: string;
    details?: unknown;
  };
}

export function handleAndReturnErrorResponse(err: unknown, origin?: string): NextResponse<FailureResponse> {
  if (err instanceof OpenApiError) {
    const headers: Record<string, string> = {};
    // retryAfterSeconds 是内部信号：只用于注入 Retry-After header，不透传进响应体
    let publicDetails = err.details;
    if (err.status === 503 && err.details && typeof err.details === 'object' && 'retryAfterSeconds' in err.details) {
      const { retryAfterSeconds, ...rest } = err.details as { retryAfterSeconds: number } & Record<string, unknown>;
      headers['Retry-After'] = String(retryAfterSeconds);
      publicDetails = Object.keys(rest).length > 0 ? rest : undefined;
    }
    return NextResponse.json(
      {
        success: false,
        error: {
          code: err.code,
          message: err.message,
          doc_url: buildDocUrl(err.code, origin),
          ...(publicDetails !== undefined ? { details: publicDetails } : {}),
        },
      } satisfies FailureResponse,
      { status: err.status, headers },
    );
  }

  // Unexpected error — do not leak internals
  console.error('[OpenAPI] Unexpected error:', err);
  const def = ERROR_CODES.INTERNAL_ERROR;
  return NextResponse.json(
    {
      success: false,
      error: {
        code: 'INTERNAL_ERROR',
        message: def.message,
        doc_url: buildDocUrl('INTERNAL_ERROR', origin),
      },
    } satisfies FailureResponse,
    { status: def.status },
  );
}
