// API Client for database operations

import type { Workflow, WorkflowJobAccepted } from '@/types';
import type { ImportRequest, ImportResponse, RestoreResponse } from './contracts/imports';
import type { ProjectUpdateRequest } from './contracts/projects';
import type { RowDeleteResponse, RowInsertResponse } from './contracts/rows';

type NewRowCell = { fieldId: string; value: string };

const BASE_URL = '/api';

// Token 存储 key
const TOKEN_KEY = 'data_canvas_token';
const REFRESH_TOKEN_KEY = 'data_canvas_refresh_token';

interface ApiOptions {
  userId?: string;
  skipAuth?: boolean; // 跳过认证（用于登录等接口）
}

// Token 管理
export const tokenManager = {
  getAccessToken: (): string | null => {
    if (typeof window === 'undefined') return null;
    return localStorage.getItem(TOKEN_KEY);
  },
  getRefreshToken: (): string | null => {
    if (typeof window === 'undefined') return null;
    return localStorage.getItem(REFRESH_TOKEN_KEY);
  },
  setTokens: (accessToken: string, refreshToken?: string) => {
    if (typeof window !== 'undefined') {
      localStorage.setItem(TOKEN_KEY, accessToken);
      if (refreshToken) {
        localStorage.setItem(REFRESH_TOKEN_KEY, refreshToken);
      }
    }
  },
  clear: () => {
    if (typeof window !== 'undefined') {
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(REFRESH_TOKEN_KEY);
    }
  },
  // 兼容旧版
  get: (): string | null => tokenManager.getAccessToken(),
  set: (token: string) => tokenManager.setTokens(token),
};

// Token 刷新锁，防止并发刷新
let isRefreshing = false;
let refreshPromise: Promise<boolean> | null = null;

// 刷新 Access Token
async function refreshAccessToken(): Promise<boolean> {
  const refreshToken = tokenManager.getRefreshToken();
  if (!refreshToken) return false;

  try {
    const response = await fetch(`${BASE_URL}/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken }),
    });

    if (!response.ok) {
      tokenManager.clear();
      return false;
    }

    const data = await response.json();
    if (data.accessToken) {
      tokenManager.setTokens(data.accessToken);
      return true;
    }
    return false;
  } catch {
    tokenManager.clear();
    return false;
  }
}

let pendingWrites = 0;

// Only actual project writes need an unload warning; joining a realtime room does not.
export const hasPendingWrites = () => pendingWrites > 0;

export function request<T>(path: string, options: RequestInit = {}, apiOptions: ApiOptions = {}): Promise<T> {
  const method = (options.method || 'GET').toUpperCase();
  const isWrite =
    path.startsWith('/projects') && !path.endsWith('/realtime-token') && !['GET', 'HEAD', 'OPTIONS'].includes(method);
  if (isWrite) pendingWrites++;
  return executeRequest<T>(path, options, apiOptions).finally(() => {
    if (isWrite) pendingWrites--;
  });
}

// 通用请求函数（带自动刷新 Token）
async function executeRequest<T>(path: string, options: RequestInit, apiOptions: ApiOptions): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string>),
  };

  // 使用 JWT token 认证
  const token = tokenManager.getAccessToken();
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const send = () => fetch(`${BASE_URL}${path}`, { ...options, headers });
  let response = await send();

  // Token 过期，尝试刷新
  if (response.status === 401 && token && !apiOptions.skipAuth) {
    // 使用锁防止并发刷新
    if (!isRefreshing) {
      isRefreshing = true;
      refreshPromise = refreshAccessToken();
    }

    const refreshed = await refreshPromise;
    isRefreshing = false;
    refreshPromise = null;

    if (refreshed) {
      // 用新 token 重试请求
      headers['Authorization'] = `Bearer ${tokenManager.getAccessToken()}`;
      response = await send();
    } else {
      tokenManager.clear();
      // 使用自定义错误类型，便于 error.tsx 识别
      const { AuthenticationError } = await import('./errors');
      throw new AuthenticationError('会话已过期，请重新登录');
    }
  }

  if (!response.ok) {
    let errorMsg = 'Request failed';
    try {
      const error = await response.json();
      errorMsg = error?.error || errorMsg;
    } catch {
      errorMsg = `${errorMsg} (${response.status})`;
    }
    // 附带 status，供调用方区分"无权限"与临时故障（如实时通道的重连逻辑）
    throw Object.assign(new Error(errorMsg), { status: response.status });
  }

  // Workbooks and other files come back as a Blob
  return (
    /json/.test(response.headers.get('content-type') ?? 'json') ? response.json() : response.blob()
  ) as Promise<T>;
}

// User API
export const userApi = {
  getAll: () => request<any[]>('/users'),

  // 修改当前用户昵称
  updateProfile: (name: string) =>
    request<{ id: string; email: string; name: string; avatar?: string; isAdmin?: boolean }>('/users/profile', {
      method: 'PATCH',
      body: JSON.stringify({ name }),
    }),

  // 修改密码（需验证旧密码）
  changePassword: (oldPassword: string, newPassword: string) =>
    request<{ message: string }>('/auth/change-password', {
      method: 'PUT',
      body: JSON.stringify({ oldPassword, newPassword }),
    }),

  // 发送邮箱验证码（注册 / 重置密码）
  sendCode: (email: string, purpose: 'register' | 'reset' = 'register') =>
    request<{ success: boolean; cooldown: number }>(
      '/auth/send-code',
      {
        method: 'POST',
        body: JSON.stringify({ email, purpose }),
      },
      { skipAuth: true },
    ),

  // 重置密码（忘记密码，凭邮箱验证码）
  resetPassword: (email: string, verificationCode: string, newPassword: string) =>
    request<{ message: string }>(
      '/auth/reset-password',
      {
        method: 'POST',
        body: JSON.stringify({ email, verificationCode, newPassword }),
      },
      { skipAuth: true },
    ),

  create: async (data: { email: string; name: string; password: string; verificationCode?: string }) => {
    // 先注册
    const user = await request<any>(
      '/users',
      {
        method: 'POST',
        body: JSON.stringify(data),
      },
      { skipAuth: true },
    );

    // 注册成功后自动登录获取 Token
    const loginResult = await request<any>(
      '/auth/login',
      {
        method: 'POST',
        body: JSON.stringify({ email: data.email, password: data.password }),
      },
      { skipAuth: true },
    );

    // 存储 Token
    if (loginResult.accessToken) {
      tokenManager.setTokens(loginResult.accessToken, loginResult.refreshToken);
    } else if (loginResult.token) {
      tokenManager.setTokens(loginResult.token);
    }

    return user;
  },

  login: async (email: string, password: string) => {
    const result = await request<any>(
      '/auth/login',
      {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      },
      { skipAuth: true },
    );

    // 存储 Token 对
    if (result.accessToken) {
      tokenManager.setTokens(result.accessToken, result.refreshToken);
    } else if (result.token) {
      // 兼容旧版
      tokenManager.setTokens(result.token);
    }
    return result;
  },

  logout: async () => {
    const accessToken = tokenManager.getAccessToken();
    const refreshToken = tokenManager.getRefreshToken();
    tokenManager.clear();
    if (!accessToken && !refreshToken) return;
    try {
      await fetch(`${BASE_URL}/auth/logout`, {
        method: 'POST',
        keepalive: true,
        headers: {
          'Content-Type': 'application/json',
          ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        },
        body: JSON.stringify(refreshToken ? { refreshToken } : {}),
      });
    } catch {}
  },
};

// Project API
export const projectApi = {
  // 获取所有项目（轻量模式：不含 rows/cells）
  // mode: 'minimal' - 仅 id/name/rowCount，用于侧边栏
  // mode: 'lite' - 含 fields/views/members，不含 rows
  // mode: 'full' - 完整数据
  getAll: (userId: string, mode: 'minimal' | 'lite' | 'full' = 'lite') => {
    const params = mode === 'minimal' ? '?minimal=true' : mode === 'lite' ? '?lite=true' : '';
    return request<any[]>(`/projects${params}`, {}, { userId });
  },

  // 获取单个项目完整数据（含 rows/cells）
  // nocache: 传 true 时绕过服务端缓存，用于实时同步场景
  getById: (projectId: string, userId: string, nocache = false) =>
    request<any>(`/projects/${projectId}${nocache ? `?nocache=${Date.now()}` : ''}`, {}, { userId }),

  create: (data: { name: string; description?: string }, userId: string) =>
    request<any>(
      '/projects',
      {
        method: 'POST',
        body: JSON.stringify(data),
      },
      { userId },
    ),

  /** Renames the project or changes its current view. */
  update: (projectId: string, data: ProjectUpdateRequest, userId: string) =>
    request<unknown>(`/projects/${projectId}`, { method: 'PATCH', body: JSON.stringify(data) }, { userId }),

  /** Replaces the project's fields and rows with a parsed import; the server keeps the old state in history. */
  importData: (projectId: string, data: ImportRequest, userId: string) =>
    request<ImportResponse>(
      `/projects/${projectId}/import`,
      { method: 'POST', body: JSON.stringify(data) },
      { userId },
    ),

  delete: (projectId: string, userId: string) =>
    request<void>(
      `/projects/${projectId}`,
      {
        method: 'DELETE',
      },
      { userId },
    ),

  // 实时同步兜底：拉取 since 之后的 cellData 变更（配合 useSyncFallback）
  syncCheck: (projectId: string, since: string, userId: string) =>
    request<{
      serverTime: string;
      cellChanges: Array<{ rowId: string; fieldId: string; value: string }>;
      truncated: boolean;
      stalled: boolean;
    }>(`/projects/${projectId}/sync-check?since=${encodeURIComponent(since)}`, {}, { userId }),

  // 切换项目状态 active <-> completed（仅 Owner/管理员）
  updateStatus: (projectId: string, status: 'active' | 'completed', userId: string) =>
    request<{ status: 'active' | 'completed'; completedAt: string | null; completedBy: string | null }>(
      `/projects/${projectId}/status`,
      { method: 'PATCH', body: JSON.stringify({ status }) },
      { userId },
    ),

  // 复制项目（含/不含数据行）。仅 Owner/管理员可用
  duplicate: (projectId: string, body: { name: string; includeData: boolean }, userId: string) =>
    request<{ newProjectId: string; fieldIdMap: Record<string, string>; newEnforcedLayout: unknown }>(
      `/projects/${projectId}/duplicate`,
      { method: 'POST', body: JSON.stringify(body) },
      { userId },
    ),

  // 强制布局 API
  getEnforcedLayout: (projectId: string, userId: string) =>
    request<{
      enforcedLayout: any;
      enforcedLayoutEnabled: boolean;
      isOwner: boolean;
    }>(`/projects/${projectId}/enforced-layout`, {}, { userId }),

  setEnforcedLayout: (
    projectId: string,
    data: {
      enabled: boolean;
      layout?: Record<string, { x: number; y: number; w: number; h: number }>;
      containers?: any[];
      fields?: any[];
      userName?: string;
    },
    userId: string,
  ) =>
    request<{
      success: boolean;
      enforcedLayout: any;
      enforcedLayoutEnabled: boolean;
    }>(
      `/projects/${projectId}/enforced-layout`,
      {
        method: 'PUT',
        body: JSON.stringify(data),
      },
      { userId },
    ),

  disableEnforcedLayout: (projectId: string, userId: string) =>
    request<{ success: boolean }>(
      `/projects/${projectId}/enforced-layout`,
      {
        method: 'DELETE',
      },
      { userId },
    ),
};

// Realtime API - 项目实时通道令牌（SSE 的 ?token= 与 WebSocket join 的 projectToken）
export const realtimeApi = {
  getToken: (projectId: string) =>
    request<{ token: string; expiresIn: number }>(`/projects/${projectId}/realtime-token`, {
      method: 'POST',
    }),
};

// View API - 轻量级视图配置更新
export const viewApi = {
  updateVisibleFields: (projectId: string, viewId: string, visibleFields: string[], userId: string) =>
    request<{ success: boolean; view: any }>(
      `/projects/${projectId}/views`,
      {
        method: 'PATCH',
        body: JSON.stringify({ viewId, visibleFields }),
      },
      { userId },
    ),
};

// Row API
export const rowApi = {
  /** Inserts rows after `afterRowId`, else at the end. */
  add: (projectId: string, rows: Array<{ id: string; cells: NewRowCell[] }>, userId: string, afterRowId?: string) =>
    request<RowInsertResponse>(
      `/projects/${projectId}/rows`,
      { method: 'POST', body: JSON.stringify({ rows, afterRowId }) },
      { userId },
    ),

  /** Deletes rows; the server records the history entry they can be recovered from. */
  delete: (projectId: string, rowIds: string[], userId: string) =>
    request<RowDeleteResponse>(
      `/projects/${projectId}/rows`,
      { method: 'DELETE', body: JSON.stringify({ rowIds }) },
      { userId },
    ),
};

// Field API
export const fieldApi = {
  add: (
    projectId: string,
    field: {
      fieldId: string;
      name: string;
      type?: string;
      componentType?: string;
      width?: number;
      config?: Record<string, unknown>;
      layout?: { x?: number; y?: number; w?: number; h?: number };
      isPinned?: boolean;
    },
    userId: string,
  ) =>
    request<any>(
      `/projects/${projectId}/fields`,
      {
        method: 'POST',
        body: JSON.stringify(field),
      },
      { userId },
    ),

  update: (
    projectId: string,
    fieldId: string,
    updates: {
      name?: string;
      type?: string;
      componentType?: string;
      width?: number;
      config?: Record<string, unknown>;
      layout?: { x?: number; y?: number; w?: number; h?: number };
      isPinned?: boolean;
    },
    userId: string,
  ) =>
    request<any>(
      `/projects/${projectId}/fields`,
      {
        method: 'PATCH',
        body: JSON.stringify({ fieldId, ...updates }),
      },
      { userId },
    ),

  /** Deletes a field; the server records the history entry it can be recovered from. */
  delete: (projectId: string, fieldId: string, userId: string) =>
    request<{ success: true }>(
      `/projects/${projectId}/fields`,
      { method: 'DELETE', body: JSON.stringify({ fieldId }) },
      { userId },
    ),

  // 重排序字段
  reorder: (projectId: string, fieldIds: string[], userId: string) =>
    request<{ success: boolean }>(
      `/projects/${projectId}/fields`,
      {
        method: 'PUT',
        body: JSON.stringify({ fieldIds }),
      },
      { userId },
    ),
};

// 单元格更新响应类型
export interface CellUpdateResponse {
  success: boolean;
  skipped?: boolean;
  message?: string;
}

// Cell API
export const cellApi = {
  /**
   * 更新单元格
   */
  update: (
    projectId: string,
    rowId: string,
    fieldId: string,
    value: unknown,
    _userId: string, // 保留参数以兼容调用方，但不再使用
  ): Promise<CellUpdateResponse> =>
    request<CellUpdateResponse>(`/projects/${projectId}/cells`, {
      method: 'PATCH',
      body: JSON.stringify({ rowId, fieldId, value }),
    }),

  // 批量更新单元格
  batchUpdate: (
    projectId: string,
    updates: Array<{ rowId: string; fieldId: string; value: unknown }>,
    userId: string,
  ) =>
    request<CellUpdateResponse>(
      `/projects/${projectId}/cells/batch`,
      {
        method: 'PATCH',
        body: JSON.stringify({ updates }),
      },
      { userId },
    ),

  // 更新单元格 metadata（如 Markdown 高亮）
  updateMetadata: (
    projectId: string,
    rowId: string,
    fieldId: string,
    metadata: Record<string, unknown>,
    userId: string,
  ) =>
    request<CellUpdateResponse>(
      `/projects/${projectId}/cells/metadata`,
      {
        method: 'PATCH',
        body: JSON.stringify({ rowId, fieldId, metadata }),
      },
      { userId },
    ),
};

// Member API
export const memberApi = {
  add: (projectId: string, userEmail: string, role: string, userId: string) =>
    request<any>(
      `/projects/${projectId}/members`,
      {
        method: 'POST',
        body: JSON.stringify({ userEmail, role }),
      },
      { userId },
    ),

  remove: (projectId: string, memberId: string, userId: string) =>
    request<void>(
      `/projects/${projectId}/members?memberId=${memberId}`,
      {
        method: 'DELETE',
      },
      { userId },
    ),

  updateRole: (projectId: string, memberId: string, role: string, userId: string) =>
    request<any>(
      `/projects/${projectId}/members`,
      {
        method: 'PATCH',
        body: JSON.stringify({ memberId, role }),
      },
      { userId },
    ),
};

// Lock API - 单元格锁定管理
export const lockApi = {
  // 获取项目所有锁定
  getAll: (projectId: string, userId: string) => request<any[]>(`/projects/${projectId}/locks`, {}, { userId }),

  // 创建单个锁定
  create: (projectId: string, lockType: string, targetId: string, reason: string | undefined, userId: string) =>
    request<any>(
      `/projects/${projectId}/locks`,
      {
        method: 'POST',
        body: JSON.stringify({ lockType, targetId, reason }),
      },
      { userId },
    ),

  // 删除单个锁定
  remove: (projectId: string, lockId: string, userId: string) =>
    request<void>(
      `/projects/${projectId}/locks/${lockId}`,
      {
        method: 'DELETE',
      },
      { userId },
    ),

  // 批量创建锁定
  batchCreate: (
    projectId: string,
    locks: Array<{ lockType: string; targetId: string }>,
    reason: string | undefined,
    userId: string,
  ) =>
    request<any>(
      `/projects/${projectId}/locks/batch`,
      {
        method: 'POST',
        body: JSON.stringify({ locks, reason }),
      },
      { userId },
    ),

  // 批量删除锁定
  batchRemove: (projectId: string, lockIds: string[], userId: string) =>
    request<any>(
      `/projects/${projectId}/locks/batch`,
      {
        method: 'DELETE',
        body: JSON.stringify({ lockIds }),
      },
      { userId },
    ),
};

// History API
export const historyApi = {
  // 获取历史列表（分页，不包含快照内容）
  getAll: (projectId: string, userId: string, cursor?: string, limit = 20) =>
    request<{ items: any[]; nextCursor: string | null; hasMore: boolean; total?: number }>(
      `/projects/${projectId}/history${cursor ? `?cursor=${cursor}&limit=${limit}` : `?limit=${limit}`}`,
      {},
      { userId },
    ),

  /** Rolls back to the entry, or recovers the rows or field it deleted, on the server. */
  restore: (projectId: string, historyId: string, userId: string) =>
    request<RestoreResponse>(`/projects/${projectId}/history/${historyId}/restore`, { method: 'POST' }, { userId }),
};

// Init API (for seeding test accounts)
export const initApi = {
  seedTestAccounts: () => request<any>('/init', { method: 'POST' }),

  getTestAccounts: () => request<any[]>('/init'),
};

// Public Share API
export interface PublicShareData {
  token: string;
  url: string;
  expiresAt: string | null;
}

export interface PublicShareView {
  isValid: boolean;
  invalidReason?: string;
  projectId?: string;
  projectName?: string;
  rowId?: string;
  rowOrder?: number;
  values?: Record<string, unknown>;
  metadata?: Record<string, { highlights?: unknown[] } | unknown>; // 包含 highlights 等 cell metadata
  fields?: Array<{
    id: string;
    name: string;
    type: string;
    componentType: string;
    config: unknown;
    layoutX: number;
    layoutY: number;
    layoutW: number;
    layoutH: number;
  }>;
  // 强制布局信息（如果项目启用了强制布局）
  enforcedLayout?: {
    layout: Record<string, { x: number; y: number; w: number; h: number }>;
    containers: Array<{
      id: string;
      name: string;
      layout: { x: number; y: number; w: number; h: number };
      fieldIds: string[];
      fieldLayouts?: Array<{ fieldId: string; x: number; y: number; w: number; h: number }>;
      scrollDirection?: string;
      innerLayout?: string;
      style?: Record<string, unknown>;
      // 嵌套容器相关
      childContainerIds?: string[];
      childContainerLayouts?: Array<{ containerId: string; x: number; y: number; w: number; h: number }>;
      parentContainerId?: string;
      syncChildScroll?: boolean;
    }>;
    fields: Array<{ id: string; name: string; type: string; componentType?: string; config?: unknown }>;
  } | null;
  sharedBy?: string;
  createdAt?: string;
  expiresAt?: string | null;
  viewCount?: number;
  // 当前用户的项目成员状态（已登录时返回）
  currentUserMembership?: {
    isMember: boolean;
    role?: string;
    ownerName?: string;
  } | null;
}

export const publicShareApi = {
  // 创建公开分享链接
  create: (projectId: string, rowId: string, expiresInDays?: number) =>
    request<PublicShareData>('/shares', {
      method: 'POST',
      body: JSON.stringify({ projectId, rowId, expiresInDays }),
    }),

  // 获取公开分享数据（无需登录）
  get: (token: string) => request<PublicShareView>(`/shares/${token}`, {}, { skipAuth: true }),

  // 获取用户创建的分享列表
  list: (projectId?: string) =>
    request<
      Array<{
        id: string;
        token: string;
        projectId: string;
        rowId: string;
        viewCount: number;
        createdAt: string;
        expiresAt: string | null;
        isActive: boolean;
      }>
    >(`/shares${projectId ? `?projectId=${projectId}` : ''}`),

  // 禁用分享链接
  disable: (token: string) => request<void>(`/shares/${token}`, { method: 'DELETE' }),
};

// ============= OpenAPI 开放平台：API Key 管理（Web 登录态） =============

interface V1Envelope<T> {
  success: boolean;
  data: T;
}

export const apiKeyApi = {
  create: async (data: { name: string; expiresInDays?: number }) => {
    const res = await request<
      V1Envelope<{
        id: string;
        name: string;
        keyPrefix: string;
        key: string;
        expiresAt: string | null;
        createdAt: string;
      }>
    >('/v1/auth/keys', { method: 'POST', body: JSON.stringify(data) });
    return res.data;
  },

  list: async () => {
    const res =
      await request<
        V1Envelope<
          Array<{
            id: string;
            name: string;
            keyPrefix: string;
            expiresAt: string | null;
            isActive: boolean;
            createdAt: string;
          }>
        >
      >('/v1/auth/keys');
    return res.data;
  },

  delete: (keyId: string) => request<void>(`/v1/auth/keys/${keyId}`, { method: 'DELETE' }),
};

// ============= 工作流 API =============
export const workflowApi = {
  getAll: (projectId: string) => request<Workflow[]>(`/projects/${projectId}/workflows`),

  getById: (projectId: string, workflowId: string) =>
    request<Workflow>(`/projects/${projectId}/workflows/${workflowId}`),

  create: (projectId: string, data: { name: string; description?: string; config?: Record<string, unknown> }) =>
    request<Workflow>(`/projects/${projectId}/workflows`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  update: (
    projectId: string,
    workflowId: string,
    data: { name?: string; description?: string; config?: Record<string, unknown>; status?: string },
  ) =>
    request<Workflow>(`/projects/${projectId}/workflows/${workflowId}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),

  delete: (projectId: string, workflowId: string) =>
    request<void>(`/projects/${projectId}/workflows/${workflowId}`, {
      method: 'DELETE',
    }),

  // 单行触发 —— 202 立即返回，结果经 SSE cells-batch-updated 推送
  executeRow: (projectId: string, workflowId: string, rowId: string, buttonFieldId: string) =>
    request<WorkflowJobAccepted>(`/projects/${projectId}/workflows/${workflowId}/execute-row`, {
      method: 'POST',
      body: JSON.stringify({ rowId, buttonFieldId }),
    }),

  cancelJob: (projectId: string, workflowId: string, rowId: string, buttonFieldId: string) =>
    request<{ cancelled: boolean; jobId: string }>(`/projects/${projectId}/workflows/${workflowId}/cancel-job`, {
      method: 'POST',
      body: JSON.stringify({ rowId, buttonFieldId }),
    }),

  // 批量执行：batchId 为本次请求关联 ID，以 total>0 判断是否实际入队
  batchExecuteRow: (projectId: string, workflowId: string, buttonFieldId: string, rowIds: string[]) =>
    request<{
      batchId: string;
      enqueued: string[];
      skipped: string[];
      invalid: string[];
      conflict: string[];
      total: number;
    }>(`/projects/${projectId}/workflows/${workflowId}/batch-execute-row`, {
      method: 'POST',
      body: JSON.stringify({ buttonFieldId, rowIds }),
    }),

  batchCancel: (projectId: string, workflowId: string, batchId: string) =>
    request<{ batchId: string; cancelled: number; stillRunning: number }>(
      `/projects/${projectId}/workflows/${workflowId}/batch-cancel`,
      {
        method: 'POST',
        body: JSON.stringify({ batchId }),
      },
    ),

  getActiveBatches: (projectId: string) =>
    request<{
      batches: Array<{
        batchId: string;
        buttonFieldId: string;
        workflowId: string;
        triggeredBy: string | null;
        startedAt: string;
        total: number;
        completed: number;
        failed: number;
        running: number;
      }>;
    }>(`/projects/${projectId}/workflow-batches?active=true`),
};

// ============= Python 调试 API（工作流调试面板）=============
export const pythonApi = {
  // 独立调试运行：原始 key-value 输入 → outputs（未配置执行器时走 mock）
  debugRun: (params: { code: string; inputs: Record<string, string>; timeout?: number }) =>
    request<{ success: boolean; outputs?: Record<string, unknown>; error?: string; duration?: number }>(
      '/execute/python/debug',
      { method: 'POST', body: JSON.stringify(params) },
    ),
};
