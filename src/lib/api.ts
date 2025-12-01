// API Client for database operations

const BASE_URL = '/api'

interface ApiOptions {
  userId?: string
}

// 通用请求函数
async function request<T>(
  path: string,
  options: RequestInit = {},
  apiOptions: ApiOptions = {}
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string>),
  }

  if (apiOptions.userId) {
    headers['x-user-id'] = apiOptions.userId
  }

  const response = await fetch(`${BASE_URL}${path}`, {
    ...options,
    headers,
  })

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
  
  login: (email: string, password: string) =>
    request<any>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),
}

// Project API
export const projectApi = {
  getAll: (userId: string) =>
    request<any[]>('/projects', {}, { userId }),
  
  getById: (projectId: string, userId: string) =>
    request<any>(`/projects/${projectId}`, {}, { userId }),
  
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

// Row API
export const rowApi = {
  add: (projectId: string, rowId: string, cells: Array<{ fieldId: string; value: string }>, userId: string) =>
    request<any>(`/projects/${projectId}/rows`, {
      method: 'POST',
      body: JSON.stringify({ rowId, cells }),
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

// Cell API
export const cellApi = {
  update: (projectId: string, rowId: string, fieldId: string, value: any, userId: string) =>
    request<any>(`/projects/${projectId}/cells`, {
      method: 'PATCH',
      body: JSON.stringify({ rowId, fieldId, value }),
    }, { userId }),
  
  // 批量更新单元格
  batchUpdate: (projectId: string, updates: Array<{ rowId: string; fieldId: string; value: any }>, userId: string) =>
    request<any>(`/projects/${projectId}/cells/batch`, {
      method: 'PATCH',
      body: JSON.stringify({ updates }),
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
}

// History API
export const historyApi = {
  // 获取历史列表（不包含快照内容）
  getAll: (projectId: string, userId: string) =>
    request<any[]>(`/projects/${projectId}/history`, {}, { userId }),
  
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
