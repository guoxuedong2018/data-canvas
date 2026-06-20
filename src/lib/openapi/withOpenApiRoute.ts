/**
 * OpenAPI Platform — 核心 Route Wrapper
 *
 * 参照 Dub.co withWorkspace 模式；所有 /api/v1/** 端点必须通过此 wrapper 导出。
 * 禁止在 v1 目录内裸写 export async function GET/POST。
 *
 * 职责链（按顺序）：
 *   1. auth-resolver  — 按 auth 模式校验 JWT 或 API Key
 *   2. rate-limit     — 按 Key/userId 消耗配额
 *   3. zod 校验       — query / body
 *   4. handler        — 业务逻辑（services/**）
 *   5. error-envelope — 统一 Failure 响应 + 日志
 *   6. rate-limit headers — X-RateLimit-* 注入到成功响应
 */
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { verifyToken, checkProjectAccess } from '@/lib/auth';
import { OpenApiError, handleAndReturnErrorResponse } from './errors';
import { consumeRateLimit, type RateLimitResult } from './middleware/rateLimit';
import { createHash } from 'crypto';

// ============== 类型 ==============

export type AuthMode = 'public' | 'apiKey' | 'jwt';
export type RequiredRole = 'viewer' | 'editor' | 'owner';

export interface RouteContext {
  userId?: string;
  apiKeyId?: string;        // 仅 apiKey 模式
  maxImportRows?: number;   // 仅 apiKey 模式（来自 ApiKey.maxImportRows）
  query: unknown;
  body: unknown;
  params: Record<string, string>;
}

export interface RouteSpec<
  Q extends z.ZodTypeAny = z.ZodUndefined,
  B extends z.ZodTypeAny = z.ZodUndefined,
  R extends z.ZodTypeAny = z.ZodTypeAny,
> {
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  path: string;           // e.g. /v1/projects/{id}
  summary: string;
  auth: AuthMode;
  /** 如果端点需要访问特定项目，wrapper 会从 params.id 读取 projectId 并检查权限 */
  requiredRole?: RequiredRole;
  query?: Q;
  body?: B;
  response: R;
  handler: (ctx: {
    userId?: string;
    apiKeyId?: string;
    maxImportRows?: number;
    query: Q extends z.ZodTypeAny ? z.infer<Q> : undefined;
    body: B extends z.ZodTypeAny ? z.infer<B> : undefined;
    params: Record<string, string>;
  }) => Promise<NextResponse | z.infer<R>>;
}

// ============== API Key 鉴权 ==============

async function resolveApiKey(req: NextRequest): Promise<{
  userId: string;
  apiKeyId: string;
  maxImportRows: number;
}> {
  const authHeader = req.headers.get('authorization');
  if (!authHeader?.startsWith('Bearer ')) {
    throw new OpenApiError({ code: 'UNAUTHORIZED' });
  }
  const plaintext = authHeader.slice(7);

  // 基本格式校验：qj_ 前缀 + 64 hex chars = 67 chars total
  if (!plaintext.startsWith('qj_') || plaintext.length !== 67) {
    throw new OpenApiError({ code: 'API_KEY_INVALID' });
  }

  const keyHash = createHash('sha256').update(plaintext).digest('hex');
  const apiKey = await prisma.apiKey.findFirst({
    where: { keyHash },
    select: { id: true, userId: true, expiresAt: true, maxImportRows: true, isActive: true },
  });

  if (!apiKey) {
    throw new OpenApiError({ code: 'API_KEY_INVALID' });
  }

  // 区分"已停用"与"无效/过期"，便于调用方准确处理
  if (!apiKey.isActive) {
    throw new OpenApiError({ code: 'API_KEY_DISABLED' });
  }

  if (apiKey.expiresAt && apiKey.expiresAt < new Date()) {
    throw new OpenApiError({ code: 'API_KEY_INVALID' });
  }

  return {
    userId: apiKey.userId,
    apiKeyId: apiKey.id,
    maxImportRows: apiKey.maxImportRows,
  };
}

// ============== JWT 鉴权（Web 登录态，用于 /v1/auth/keys 管理页）==============

async function resolveJwt(req: NextRequest): Promise<{ userId: string }> {
  // 1. 尝试 Authorization Bearer（JWT token）
  const authHeader = req.headers.get('authorization');
  if (authHeader?.startsWith('Bearer ')) {
    const token = authHeader.slice(7);
    const payload = verifyToken(token);
    if (payload?.userId) return { userId: payload.userId };
  }

  // 2. 尝试 cookie（Web 端登录态）
  const cookieToken = req.cookies.get('auth-token')?.value || req.cookies.get('token')?.value;
  if (cookieToken) {
    const payload = verifyToken(cookieToken);
    if (payload?.userId) return { userId: payload.userId };
  }

  throw new OpenApiError({ code: 'UNAUTHORIZED' });
}

// ============== 项目权限校验 ==============

const ROLE_HIERARCHY: Record<string, number> = {
  viewer: 1,
  editor: 2,
  owner: 3,
  admin: 4,
};

async function assertProjectRole(
  userId: string,
  projectId: string,
  requiredRole: RequiredRole,
): Promise<void> {
  const { hasAccess, role } = await checkProjectAccess(userId, projectId);
  if (!hasAccess) {
    throw new OpenApiError({ code: 'PROJECT_NOT_FOUND' });
  }
  const userLevel = ROLE_HIERARCHY[role || 'viewer'] ?? 0;
  const requiredLevel = ROLE_HIERARCHY[requiredRole] ?? 1;
  if (userLevel < requiredLevel) {
    throw new OpenApiError({ code: 'FORBIDDEN' });
  }
}

// ============== Rate-Limit 响应头注入 ==============

function injectRateLimitHeaders(
  response: NextResponse,
  rl: RateLimitResult,
): NextResponse {
  response.headers.set('X-RateLimit-Limit', '5000');
  response.headers.set('X-RateLimit-Remaining', String(rl.remaining));
  response.headers.set('X-RateLimit-Reset', String(rl.resetEpochSeconds));
  return response;
}

// ============== 核心 wrapper ==============

export function withOpenApiRoute<
  Q extends z.ZodTypeAny = z.ZodUndefined,
  B extends z.ZodTypeAny = z.ZodUndefined,
  R extends z.ZodTypeAny = z.ZodTypeAny,
>(
  spec: RouteSpec<Q, B, R>,
): (req: NextRequest, rc: { params: Promise<Record<string, string>> }) => Promise<NextResponse> {
  return async (req: NextRequest, rc: { params: Promise<Record<string, string>> }) => {
    let rateLimitResult: RateLimitResult | undefined;

    try {
      const params = await rc.params;

      // --- 1. Auth ---
      let userId: string | undefined;
      let apiKeyId: string | undefined;
      let maxImportRows: number | undefined;

      if (spec.auth === 'apiKey') {
        const resolved = await resolveApiKey(req);
        userId = resolved.userId;
        apiKeyId = resolved.apiKeyId;
        maxImportRows = resolved.maxImportRows;
      } else if (spec.auth === 'jwt') {
        const resolved = await resolveJwt(req);
        userId = resolved.userId;
      }
      // 'public' → no auth

      // --- 2. Rate Limit ---
      if (spec.auth !== 'public' && (apiKeyId || userId)) {
        rateLimitResult = await consumeRateLimit(apiKeyId ?? userId!);
      }

      // --- 3. Project role check (if endpoint has projectId param) ---
      if (spec.requiredRole && params.id && userId) {
        await assertProjectRole(userId, params.id, spec.requiredRole);
      }

      // --- 4. Query validation ---
      let parsedQuery: unknown = undefined;
      if (spec.query) {
        const searchParams: Record<string, string | string[]> = {};
        req.nextUrl.searchParams.forEach((val, key) => {
          if (searchParams[key]) {
            searchParams[key] = Array.isArray(searchParams[key])
              ? [...(searchParams[key] as string[]), val]
              : [searchParams[key] as string, val];
          } else {
            searchParams[key] = val;
          }
        });
        const qResult = spec.query.safeParse(searchParams);
        if (!qResult.success) {
          throw new OpenApiError({
            code: 'INVALID_PARAMS',
            details: qResult.error.flatten(),
          });
        }
        parsedQuery = qResult.data;
      }

      // --- 5. Body validation ---
      let parsedBody: unknown = undefined;
      if (spec.body && req.method !== 'GET' && req.method !== 'DELETE') {
        const contentType = req.headers.get('content-type') || '';
        if (!contentType.includes('multipart/form-data')) {
          // JSON body
          let rawBody: unknown;
          try {
            rawBody = await req.json();
          } catch {
            throw new OpenApiError({ code: 'INVALID_PARAMS', details: 'Request body must be valid JSON' });
          }
          const bResult = spec.body.safeParse(rawBody);
          if (!bResult.success) {
            throw new OpenApiError({
              code: 'INVALID_PARAMS',
              details: bResult.error.flatten(),
            });
          }
          parsedBody = bResult.data;
        }
        // multipart/form-data 由 handler 自行解析
      }

      // --- 6. Handler ---
      const result = await spec.handler({
        userId,
        apiKeyId,
        maxImportRows,
        query: parsedQuery as Q extends z.ZodTypeAny ? z.infer<Q> : undefined,
        body: parsedBody as B extends z.ZodTypeAny ? z.infer<B> : undefined,
        params,
      });

      // Handler 可以直接返回 NextResponse / Response（如 export、streaming）
      let response: NextResponse;
      if (result instanceof NextResponse) {
        response = result;
      } else if (result instanceof Response) {
        // Wrap a plain Response into NextResponse so we can mutate headers
        response = new NextResponse(result.body, {
          status: result.status,
          statusText: result.statusText,
          headers: result.headers,
        });
      } else {
        response = NextResponse.json({ success: true, data: result }, { status: 200 });
      }

      if (rateLimitResult) {
        injectRateLimitHeaders(response, rateLimitResult);
      }
      return response;
    } catch (err) {
      const errResponse = handleAndReturnErrorResponse(err, req.nextUrl.origin);
      if (rateLimitResult) {
        injectRateLimitHeaders(errResponse, rateLimitResult);
      }
      return errResponse;
    }
  };
}
