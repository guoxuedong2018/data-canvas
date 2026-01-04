// API Client for database operations

const BASE_URL = '/api'

// Token 存储 key
const TOKEN_KEY = 'data_canvas_token'
const REFRESH_TOKEN_KEY = 'data_canvas_refresh_token'

interface ApiOptions {
  userId?: string
  skipAuth?: boolean  // 跳过认证（用于登录等接口）
}

// Token 管理
export const tokenManager = {
  getAccessToken: (): string | null => {
    if (typeof window === 'undefined') return null
    return localStorage.getItem(TOKEN_KEY)
  },
  getRefreshToken: (): string | null => {
    if (typeof window === 'undefined') return null
    return localStorage.getItem(REFRESH_TOKEN_KEY)
  },
  setTokens: (accessToken: string, refreshToken?: string) => {
    if (typeof window !== 'undefined') {
      localStorage.setItem(TOKEN_KEY, accessToken)
      if (refreshToken) {
        localStorage.setItem(REFRESH_TOKEN_KEY, refreshToken)
      }
    }
  },
  clear: () => {
    if (typeof window !== 'undefined') {
      localStorage.removeItem(TOKEN_KEY)
      localStorage.removeItem(REFRESH_TOKEN_KEY)
    }
  },
  // 兼容旧版
  get: (): string | null => tokenManager.getAccessToken(),
  set: (token: string) => tokenManager.setTokens(token),
}

// Token 刷新锁，防止并发刷新
let isRefreshing = false
let refreshPromise: Promise<boolean> | null = null

// 刷新 Access Token
async function refreshAccessToken(): Promise<boolean> {
  const refreshToken = tokenManager.getRefreshToken()
  if (!refreshToken) return false
  
  try {
    const response = await fetch(`${BASE_URL}/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken }),
    })
    
    if (!response.ok) {
      tokenManager.clear()
      return false
    }
    
    const data = await response.json()
    if (data.accessToken) {
      tokenManager.setTokens(data.accessToken)
      return true
    }
    return false
  } catch {
    tokenManager.clear()
    return false
  }
}

// 通用请求函数（带自动刷新 Token）
async function request<T>(
  path: string,
  options: RequestInit = {},
  apiOptions: ApiOptions = {}
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string>),
  }

  // 优先使用 JWT token
  const token = tokenManager.getAccessToken()
  if (token && !apiOptions.skipAuth) {
    headers['Authorization'] = `Bearer ${token}`
  }
  
  // 兼容旧版 x-user-id（过渡期间）
  if (apiOptions.userId) {
    headers['x-user-id'] = apiOptions.userId
  }

  let response = await fetch(`${BASE_URL}${path}`, {
    ...options,
    headers,
  })

  // Token 过期，尝试刷新
  if (response.status === 401 && token && !apiOptions.skipAuth) {
    // 使用锁防止并发刷新
    if (!isRefreshing) {
      isRefreshing = true
      refreshPromise = refreshAccessToken()
    }
    
    const refreshed = await refreshPromise
    isRefreshing = false
    refreshPromise = null
    
    if (refreshed) {
      // 用新 token 重试请求
      headers['Authorization'] = `Bearer ${tokenManager.getAccessToken()}`
      response = await fetch(`${BASE_URL}${path}`, {
        ...options,
        headers,
      })
    } else {
      tokenManager.clear()
      throw new Error('Session expired, please login again')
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
    throw new Error(errorMsg);
  }

  return response.json()
}

// User API
export const userApi = {
  getAll: () => request<any[]>('/users'),
  
  create: (data: { email: string; name: string; password: string }) =>
    request<any>('/users', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  
  login: async (email: string, password: string) => {
    const result = await request<any>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }, { skipAuth: true })
    
    // 存储 Token 对
    if (result.accessToken) {
      tokenManager.setTokens(result.accessToken, result.refreshToken)
    } else if (result.token) {
      // 兼容旧版
      tokenManager.setTokens(result.token)
    }
    return result
  },
  
  logout: async () => {
    try {
      // 通知服务端吊销 token
      const refreshToken = tokenManager.getRefreshToken()
      await fetch(`${BASE_URL}/auth/logout`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${tokenManager.getAccessToken()}`,
        },
        body: JSON.stringify({ refreshToken }),
      })
    } catch {
      // 忽略错误
    }
    tokenManager.clear()
  },
}

// Project API
export const projectApi = {
  // 获取所有项目（轻量模式：不含 rows/cells）
  // mode: 'minimal' - 仅 id/name/rowCount，用于侧边栏
  // mode: 'lite' - 含 fields/views/members，不含 rows
  // mode: 'full' - 完整数据
  getAll: (userId: string, mode: 'minimal' | 'lite' | 'full' = 'lite') => {
    const params = mode === 'minimal' ? '?minimal=true' : mode === 'lite' ? '?lite=true' : ''
    return request<any[]>(`/projects${params}`, {}, { userId })
  },
  
  // 获取单个项目完整数据（含 rows/cells）
  // nocache: 传 true 时绕过服务端缓存，用于实时同步场景
  getById: (projectId: string, userId: string, nocache = false) =>
    request<any>(`/projects/${projectId}${nocache ? `?nocache=${Date.now()}` : ''}`, {}, { userId }),
  
  create: (data: { name: string; description?: string }, userId: string) =>
    request<any>('/projects', {
      method: 'POST',
      body: JSON.stringify(data),
    }, { userId }),
  
  update: (projectId: string, data: any, userId: string) =>
    request<any>(`/projects/${projectId}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }, { userId }),
  
  delete: (projectId: string, userId: string) =>
    request<void>(`/projects/${projectId}`, {
      method: 'DELETE',
    }, { userId }),
}

// View API - 轻量级视图配置更新
export const viewApi = {
  updateVisibleFields: (projectId: string, viewId: string, visibleFields: string[], userId: string) =>
    request<{ success: boolean; view: any }>(`/projects/${projectId}/views`, {
      method: 'PATCH',
      body: JSON.stringify({ viewId, visibleFields }),
    }, { userId }),
}

// Row API
export const rowApi = {
  add: (projectId: string, rowId: string, cells: Array<{ fieldId: string; value: string }>, userId: string, afterRowId?: string) =>
    request<any>(`/projects/${projectId}/rows`, {
      method: 'POST',
      body: JSON.stringify({ rowId, cells, afterRowId }),
    }, { userId }),
  
  delete: (projectId: string, rowId: string, userId: string) =>
    request<any>(`/projects/${projectId}/rows?rowId=${rowId}`, {
      method: 'DELETE',
    }, { userId }),
}

// Field API
export const fieldApi = {
  add: (projectId: string, field: {
    fieldId: string
    name: string
    type?: string
    componentType?: string
    width?: number
    config?: Record<string, unknown>
    layout?: { x?: number; y?: number; w?: number; h?: number }
    isPinned?: boolean
  }, userId: string) =>
    request<any>(`/projects/${projectId}/fields`, {
      method: 'POST',
      body: JSON.stringify(field),
    }, { userId }),
  
  update: (projectId: string, fieldId: string, updates: {
    name?: string
    type?: string
    componentType?: string
    width?: number
    config?: Record<string, unknown>
    layout?: { x?: number; y?: number; w?: number; h?: number }
    isPinned?: boolean
  }, userId: string) =>
    request<any>(`/projects/${projectId}/fields`, {
      method: 'PATCH',
      body: JSON.stringify({ fieldId, ...updates }),
    }, { userId }),
  
  delete: (projectId: string, fieldId: string, userId: string) =>
    request<any>(`/projects/${projectId}/fields?fieldId=${fieldId}`, {
      method: 'DELETE',
    }, { userId }),
}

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
  update: async (
    projectId: string, 
    rowId: string, 
    fieldId: string, 
    value: unknown, 
    userId: string
  ): Promise<CellUpdateResponse> => {
    const body: Record<string, unknown> = { rowId, fieldId, value };
    
    const response = await fetch(`/api/projects/${projectId}/cells`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'x-user-id': userId,
      },
      body: JSON.stringify(body),
    });
    
    const data = await response.json() as CellUpdateResponse;
    
    if (!response.ok) {
      throw new Error((data as { error?: string }).error || 'Failed to update cell');
    }
    
    return data;
  },
  
  // 批量更新单元格
  batchUpdate: (projectId: string, updates: Array<{ rowId: string; fieldId: string; value: unknown }>, userId: string) =>
    request<CellUpdateResponse>(`/projects/${projectId}/cells/batch`, {
      method: 'PATCH',
      body: JSON.stringify({ updates }),
    }, { userId }),
  
  // 更新单元格 metadata（如 Markdown 高亮）
  updateMetadata: (projectId: string, rowId: string, fieldId: string, metadata: Record<string, unknown>, userId: string) =>
    request<CellUpdateResponse>(`/projects/${projectId}/cells/metadata`, {
      method: 'PATCH',
      body: JSON.stringify({ rowId, fieldId, metadata }),
    }, { userId }),
}

// Member API
export const memberApi = {
  add: (projectId: string, userEmail: string, role: string, userId: string) =>
    request<any>(`/projects/${projectId}/members`, {
      method: 'POST',
      body: JSON.stringify({ userEmail, role }),
    }, { userId }),
  
  remove: (projectId: string, memberId: string, userId: string) =>
    request<void>(`/projects/${projectId}/members?memberId=${memberId}`, {
      method: 'DELETE',
    }, { userId }),
  
  updateRole: (projectId: string, memberId: string, role: string, userId: string) =>
    request<any>(`/projects/${projectId}/members`, {
      method: 'PATCH',
      body: JSON.stringify({ memberId, role }),
    }, { userId }),
}

// Lock API - 单元格锁定管理
export const lockApi = {
  // 获取项目所有锁定
  getAll: (projectId: string, userId: string) =>
    request<any[]>(`/projects/${projectId}/locks`, {}, { userId }),
  
  // 创建单个锁定
  create: (projectId: string, lockType: string, targetId: string, reason: string | undefined, userId: string) =>
    request<any>(`/projects/${projectId}/locks`, {
      method: 'POST',
      body: JSON.stringify({ lockType, targetId, reason }),
    }, { userId }),
  
  // 删除单个锁定
  remove: (projectId: string, lockId: string, userId: string) =>
    request<void>(`/projects/${projectId}/locks/${lockId}`, {
      method: 'DELETE',
    }, { userId }),
  
  // 批量创建锁定
  batchCreate: (projectId: string, locks: Array<{ lockType: string; targetId: string }>, reason: string | undefined, userId: string) =>
    request<any>(`/projects/${projectId}/locks/batch`, {
      method: 'POST',
      body: JSON.stringify({ locks, reason }),
    }, { userId }),
  
  // 批量删除锁定
  batchRemove: (projectId: string, lockIds: string[], userId: string) =>
    request<any>(`/projects/${projectId}/locks/batch`, {
      method: 'DELETE',
      body: JSON.stringify({ lockIds }),
    }, { userId }),
}

// History API
export const historyApi = {
  // 获取历史列表（分页，不包含快照内容）
  getAll: (projectId: string, userId: string, cursor?: string, limit = 20) =>
    request<{ items: any[]; nextCursor: string | null; hasMore: boolean; total?: number }>(
      `/projects/${projectId}/history${cursor ? `?cursor=${cursor}&limit=${limit}` : `?limit=${limit}`}`,
      {},
      { userId }
    ),
  
  // 获取单条历史记录的完整快照
  getSnapshot: (projectId: string, historyId: string, userId: string) =>
    request<any>(`/projects/${projectId}/history?historyId=${historyId}`, {}, { userId }),
  
  create: (projectId: string, type: string, description: string, snapshot: any | null, userId: string) =>
    request<any>(`/projects/${projectId}/history`, {
      method: 'POST',
      body: JSON.stringify({ actionType: type, actionLabel: description, snapshot }),
    }, { userId }),
}

// Init API (for seeding test accounts)
export const initApi = {
  seedTestAccounts: () =>
    request<any>('/init', { method: 'POST' }),
  
  getTestAccounts: () =>
    request<any[]>('/init'),
}
