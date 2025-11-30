/**
 * Store - 使用 SQLite 数据库持久化
 * 所有数据操作通过 API 与数据库交互
 */

import { create } from 'zustand'
import type { Project, ViewMode, DataRow, FieldDefinition, User, HistoryEntry, HistoryActionType } from '../types'
import type { WidgetFilter } from '../types/visualize'
import { projectApi, userApi, historyApi, memberApi, cellApi, rowApi, fieldApi } from './api'
import { collaborationManager } from './collaborationManager'

// ============= 跨标签页广播通道 =============
const SYNC_CHANNEL_NAME = 'data-canvas-sync'
const getSyncChannel = () => {
  try {
    if (typeof window === 'undefined') return null
    return new BroadcastChannel(SYNC_CHANNEL_NAME)
  } catch {
    return null
  }
}

const broadcast = (type: string, payload?: unknown) => {
  const ch = getSyncChannel()
  if (!ch) return
  try {
    ch.postMessage({ type, payload })
  } finally {
    try { ch.close() } catch {}
  }
}

// ============= 防抖历史记录机制 =============

let cellEditTimer: ReturnType<typeof setTimeout> | null = null
let pendingCellEdits = 0
const CELL_EDIT_DEBOUNCE_MS = 3000

const createDebouncedHistorySave = (saveFunc: () => void) => {
  if (cellEditTimer) {
    clearTimeout(cellEditTimer)
  }
  pendingCellEdits++
  
  cellEditTimer = setTimeout(() => {
    if (pendingCellEdits > 0) {
      saveFunc()
      pendingCellEdits = 0
    }
  }, CELL_EDIT_DEBOUNCE_MS)
}

// ============= 用户会话管理 =============
const USER_SESSION_KEY = 'data-canvas-user-session'

const saveUserSession = (user: User | null) => {
  if (typeof window === 'undefined') return
  if (user) {
    localStorage.setItem(USER_SESSION_KEY, JSON.stringify(user))
  } else {
    localStorage.removeItem(USER_SESSION_KEY)
  }
}

const loadUserSession = (): User | null => {
  if (typeof window === 'undefined') return null
  try {
    const stored = localStorage.getItem(USER_SESSION_KEY)
    return stored ? JSON.parse(stored) : null
  } catch {
    return null
  }
}

// ============= Store 接口 =============

interface AppState {
  // 状态
  projects: Project[]
  currentProjectId: string | null
  currentProject: Project | null
  viewMode: ViewMode
  selectedRowId: string | null
  selectedFieldId: string | null
  currentUser: User | null
  registeredUsers: User[]
  isLoading: boolean
  // UI 状态：回滚按钮局部 loading
  isRollingBack: boolean
  // 全局 Loading 覆盖层
  isGlobalLoading: boolean

  // 筛选状态
  filterState: Record<string, WidgetFilter[]>; // projectId -> filters
  setFilterState: (projectId: string, filters: WidgetFilter[]) => void;
  restoreFilters: () => void;

  // 基础操作
  setViewMode: (mode: ViewMode) => void
  setSelectedRow: (rowId: string | null) => void
  setSelectedField: (fieldId: string | null) => void
  switchProject: (projectId: string) => Promise<void>

  // 用户认证
  setCurrentUser: (user: User | null) => void
  registerUser: (email: string, name: string, password: string) => Promise<User>
  loginUser: (email: string, password: string) => Promise<User | null>
  logout: () => void
  restoreSession: () => Promise<void>

  // 项目管理
  loadProjects: () => Promise<void>
  createProject: (name: string, description?: string) => Promise<void>
  deleteProject: (projectId: string) => Promise<void>
  renameProject: (projectId: string, newName: string) => Promise<void>
  reloadCurrentProject: () => Promise<void>

  // 字段操作
  addField: (field: FieldDefinition) => Promise<void>
  updateFieldDefinition: (fieldId: string, updates: Partial<FieldDefinition>) => Promise<void>
  deleteField: (fieldId: string) => Promise<void>
  reorderFields: (startIndex: number, endIndex: number) => Promise<void>
  toggleFieldVisibility: (fieldId: string) => void

  // 数据操作
  updateRowData: (rowId: string, fieldId: string, value: unknown) => Promise<void>
  batchUpdateCells: (updates: Array<{ rowId: string; fieldId: string; value: unknown }>) => Promise<void>
  applyCellChanges: (changes: Array<{ rowId: string; fieldId: string; value: unknown }>) => void
  applyRowDelete: (rowId: string) => void
  applyRowAdd: (rowId: string) => void
  addRow: () => Promise<void>
  deleteRow: (rowId: string) => Promise<void>
  reorderRows: (startIndex: number, endIndex: number) => Promise<void>
  navigateRow: (direction: 'prev' | 'next') => void

  // 导入导出
  importData: (data: { fields: FieldDefinition[]; rows: DataRow[] }) => Promise<void>
  exportTableData: () => { fields: FieldDefinition[]; rows: DataRow[] }

  // 历史记录
  addHistoryEntry: (actionType: HistoryActionType, actionLabel: string) => Promise<void>
  getProjectHistory: () => HistoryEntry[]
  loadHistory: () => Promise<void>
  rollbackToHistory: (historyId: string) => Promise<void>

  // 成员管理
  addProjectMember: (userEmail: string, role: 'editor' | 'viewer') => Promise<boolean>
  removeProjectMember: (memberId: string) => Promise<boolean>
}

// ============= Store 创建 =============

export const useAppStore = create<AppState>((set, get) => ({
  // ========== 初始状态 ==========
  projects: [],
  currentProjectId: null,
  currentProject: null,
  viewMode: 'build',
  selectedRowId: null,
  selectedFieldId: null,
  currentUser: null,
  registeredUsers: [],
  isLoading: false,
  isRollingBack: false,
  isGlobalLoading: false,
  filterState: {},

  // ========== 基础操作 ==========

  setViewMode: (mode) => set({ viewMode: mode }),

  setSelectedRow: (rowId) => set({ selectedRowId: rowId }),

  setSelectedField: (fieldId) => set({ selectedFieldId: fieldId }),

  switchProject: async (projectId) => {
    const state = get()
    if (!state.currentUser) return

    try {
      set({ isLoading: true })
      const project = await projectApi.getById(projectId, state.currentUser.id)
      
      set({
        currentProjectId: projectId,
        currentProject: project,
        selectedRowId: null,
        selectedFieldId: null,
        isLoading: false
      })
    } catch (error) {
      console.error('Failed to switch project:', error)
      set({ isLoading: false })
    }
  },

  // ========== 用户认证 ==========

  setCurrentUser: (user) => {
    set({ currentUser: user })
    saveUserSession(user)
  },

  registerUser: async (email, name, password) => {
    try {
      const user = await userApi.create({ email, name, password })
      set({ currentUser: user })
      saveUserSession(user)
      return user
    } catch (error) {
      console.error('Failed to register user:', error)
      throw error
    }
  },

  loginUser: async (email, password) => {
    try {
      const user = await userApi.login(email, password)
      set({ currentUser: user })
      saveUserSession(user)
      
      // 登录后加载项目
      await get().loadProjects()
      
      return user
    } catch (error) {
      console.error('Failed to login:', error)
      return null
    }
  },

  logout: () => {
    set({ 
      currentUser: null,
      projects: [],
      currentProject: null,
      currentProjectId: null
    })
    saveUserSession(null)
  },

  restoreSession: async () => {
    const savedUser = loadUserSession()
    if (savedUser) {
      set({ currentUser: savedUser })
      await get().loadProjects()
    }
  },

  // ========== 项目管理 ==========

  loadProjects: async () => {
    const state = get()
    if (!state.currentUser) return

    try {
      set({ isLoading: true })
      const projects = await projectApi.getAll(state.currentUser.id)
      set({ projects, isLoading: false })
    } catch (error) {
      console.error('Failed to load projects:', error)
      set({ isLoading: false })
    }
  },

  createProject: async (name, description) => {
    const state = get()
    if (!state.currentUser) return

    try {
      set({ isLoading: true })
      const project = await projectApi.create({ name, description }, state.currentUser.id)
      
      set((s) => ({
        projects: [...s.projects, project],
        currentProjectId: project.id,
        currentProject: project,
        isLoading: false
      }))
    } catch (error) {
      console.error('Failed to create project:', error)
      set({ isLoading: false })
    }
  },

  deleteProject: async (projectId) => {
    const state = get()
    if (!state.currentUser) return

    try {
      await projectApi.delete(projectId, state.currentUser.id)
      
      set((s) => {
        const updatedProjects = s.projects.filter(p => p.id !== projectId)
        const nextProject = updatedProjects[0] || null

        return {
          projects: updatedProjects,
          currentProjectId: nextProject?.id || null,
          currentProject: nextProject,
        }
      })
    } catch (error) {
      console.error('Failed to delete project:', error)
    }
  },

  renameProject: async (projectId, newName) => {
    const state = get()
    if (!state.currentUser) return

    try {
      await projectApi.update(projectId, { name: newName }, state.currentUser.id)
      
      set((s) => ({
        projects: s.projects.map(p => 
          p.id === projectId ? { ...p, name: newName } : p
        ),
        currentProject: s.currentProject?.id === projectId 
          ? { ...s.currentProject, name: newName }
          : s.currentProject,
      }))
    } catch (error) {
      console.error('Failed to rename project:', error)
    }
  },

  reloadCurrentProject: async () => {
    const state = get()
    if (!state.currentUser || !state.currentProjectId) return

    try {
      const project = await projectApi.getById(state.currentProjectId, state.currentUser.id)
      
      set((s) => ({
        currentProject: project,
        projects: s.projects.map(p => p.id === project.id ? project : p)
      }))
    } catch (error) {
      console.error('Failed to reload project:', error)
    }
  },

  // ========== 字段操作 ==========

  addField: async (field) => {
    const state = get()
    if (!state.currentUser || !state.currentProject) return

    const projectId = state.currentProject.id
    const userId = state.currentUser.id
    const previousFields = [...state.currentProject.fields]
    const previousViews = state.currentProject.views.map(v => ({ ...v, visibleFields: [...v.visibleFields] }))
    const previousData = state.currentProject.data.map(row => ({ ...row }))

    // 立即更新本地状态（乐观更新）
    set((s) => {
      if (!s.currentProject) return s

      const updatedProject = {
        ...s.currentProject,
        fields: [...s.currentProject.fields, field],
        views: s.currentProject.views.map(view => ({
          ...view,
          visibleFields: [...view.visibleFields, field.id]
        })),
        // 为所有现有行添加新字段的空值
        data: s.currentProject.data.map(row => ({
          ...row,
          [field.id]: ''
        }))
      }

      return {
        currentProject: updatedProject,
        projects: s.projects.map(p => p.id === s.currentProjectId ? updatedProject : p)
      }
    })

    // 通过 WebSocket 广播添加字段给其他用户
    collaborationManager.broadcastProjectUpdate('add-field', { fieldId: field.id, field })

    // 广播给其他标签页
    broadcast('field-added', { projectId, fieldId: field.id })

    // 异步保存到数据库（使用专用 API）
    try {
      await fieldApi.add(projectId, {
        fieldId: field.id,
        name: field.name,
        type: field.type,
        componentType: field.componentType,
        width: field.width,
        config: field.config,
        layout: field.layout,
        isPinned: field.isPinned ?? false
      }, userId)
      await get().addHistoryEntry('add_field', `添加字段: ${field.name}`)
      try {
        const { notify } = await import('./notify')
        notify.success(`已添加字段: ${field.name}`)
      } catch {}
    } catch (error) {
      console.error('Failed to add field:', error)
      // 回滚本地状态
      set((s) => {
        if (!s.currentProject) return s
        return {
          currentProject: { ...s.currentProject, fields: previousFields, views: previousViews, data: previousData },
          projects: s.projects.map(p => p.id === s.currentProjectId ? { ...p, fields: previousFields, views: previousViews, data: previousData } : p)
        }
      })
      try {
        const { notify } = await import('./notify')
        notify.error('添加字段失败，已恢复')
      } catch {}
    }
  },

  updateFieldDefinition: async (fieldId, updates) => {
    const state = get()
    if (!state.currentUser || !state.currentProject) return

    const projectId = state.currentProject.id
    const userId = state.currentUser.id
    const fieldName = updates.name || state.currentProject.fields.find(f => f.id === fieldId)?.name || fieldId

    // 保存回滚所需的状态
    const previousFields = [...state.currentProject.fields]

    // 立即更新本地状态（乐观更新）
    set((s) => {
      if (!s.currentProject) return s

      const updatedFields = s.currentProject.fields.map(field =>
        field.id === fieldId ? { ...field, ...updates } : field
      )

      const updatedProject = {
        ...s.currentProject,
        fields: updatedFields
      }

      return {
        currentProject: updatedProject,
        projects: s.projects.map(p => p.id === s.currentProjectId ? updatedProject : p)
      }
    })

    // 通过 WebSocket 广播更新字段给其他用户
    collaborationManager.broadcastProjectUpdate('update-field', { fieldId, updates })

    // 广播给其他标签页
    broadcast('field-updated', { projectId, fieldId })

    // 异步保存到数据库（使用专用 API）
    fieldApi.update(projectId, fieldId, updates, userId)
      .then(() => {
        const importantUpdates = ['name', 'type', 'componentType', 'config', 'isPinned']
        const hasImportantUpdate = Object.keys(updates).some(k => importantUpdates.includes(k))
        
        if (hasImportantUpdate) {
          get().addHistoryEntry('update_field', `更新字段配置: ${fieldName}`).catch(console.error)
        }
      })
      .catch(async (error) => {
        console.error('Failed to update field:', error)
        // 回滚到之前的状态
        set((s) => {
          if (!s.currentProject || s.currentProject.id !== projectId) return s
          const rolledBackProject = {
            ...s.currentProject,
            fields: previousFields
          }
          return {
            currentProject: rolledBackProject,
            projects: s.projects.map(p => p.id === projectId ? rolledBackProject : p)
          }
        })
        try {
          const { notify } = await import('./notify')
          notify.error('更新字段失败，已恢复')
        } catch {}
      })

    const importantUpdates = ['name', 'type', 'componentType', 'config', 'isPinned']
    const hasImportantUpdate = Object.keys(updates).some(k => importantUpdates.includes(k))
    if (hasImportantUpdate) {
      try {
        const { notify } = await import('./notify')
        notify.success(`字段已更新: ${fieldName}`)
      } catch {}
    }
  },

  deleteField: async (fieldId) => {
    const state = get()
    if (!state.currentUser || !state.currentProject) return

    const projectId = state.currentProject.id
    const userId = state.currentUser.id
    const fieldName = state.currentProject.fields.find(f => f.id === fieldId)?.name || fieldId

    // 保存回滚所需的状态
    const previousFields = [...state.currentProject.fields]
    const previousData = [...state.currentProject.data]
    const previousViews = [...state.currentProject.views]

    // 立即更新本地状态（乐观更新）
    set((s) => {
      if (!s.currentProject) return s

      const updatedFields = s.currentProject.fields.filter(f => f.id !== fieldId)
      const updatedData = s.currentProject.data.map(row => {
        const { [fieldId]: _, ...rest } = row
        return rest as DataRow
      })
      const updatedViews = s.currentProject.views.map(view => ({
        ...view,
        visibleFields: view.visibleFields.filter(id => id !== fieldId)
      }))

      const updatedProject = {
        ...s.currentProject,
        fields: updatedFields,
        data: updatedData,
        views: updatedViews
      }

      return {
        currentProject: updatedProject,
        projects: s.projects.map(p => p.id === s.currentProjectId ? updatedProject : p)
      }
    })

    // 通过 WebSocket 广播删除字段给其他用户
    collaborationManager.broadcastProjectUpdate('delete-field', { fieldId })

    // 广播给其他标签页
    broadcast('field-deleted', { projectId, fieldId })

    // 异步保存到数据库（使用专用 API）
    fieldApi.delete(projectId, fieldId, userId)
      .then(() => {
        get().addHistoryEntry('delete_field', `删除字段: ${fieldName}`).catch(console.error)
      })
      .catch(async (error) => {
        console.error('Failed to delete field:', error)
        // 回滚到之前的状态
        set((s) => {
          if (!s.currentProject || s.currentProject.id !== projectId) return s
          const rolledBackProject = {
            ...s.currentProject,
            fields: previousFields,
            data: previousData,
            views: previousViews
          }
          return {
            currentProject: rolledBackProject,
            projects: s.projects.map(p => p.id === projectId ? rolledBackProject : p)
          }
        })
        try {
          const { notify } = await import('./notify')
          notify.error('删除字段失败，已恢复')
        } catch {}
      })

    try {
      const { notify } = await import('./notify')
      notify.success(`已删除字段: ${fieldName}`)
    } catch {}
  },

  reorderFields: async (startIndex, endIndex) => {
    const state = get()
    if (!state.currentUser || !state.currentProject) return

    try {
      const fields = [...state.currentProject.fields]
      const [removed] = fields.splice(startIndex, 1)
      fields.splice(endIndex, 0, removed)

      const updatedProject = {
        ...state.currentProject,
        fields
      }

      await projectApi.update(state.currentProject.id, updatedProject, state.currentUser.id)
      await get().reloadCurrentProject()
      broadcast('project-updated', { projectId: state.currentProject.id })
      try {
        const { notify } = await import('./notify')
        notify.success('导入成功')
      } catch {}
    } catch (error) {
      console.error('Failed to reorder fields:', error)
    }
  },

  toggleFieldVisibility: (fieldId) => {
    const state = get()
    if (!state.currentProject) return

    const currentView = state.currentProject.views.find(
      v => v.id === state.currentProject?.currentView
    )

    if (!currentView) {
      console.error('No current view found. currentView ID:', state.currentProject.currentView, 'Available views:', state.currentProject.views.map(v => v.id));
      return;
    }

    const isVisible = currentView.visibleFields.includes(fieldId)
    const updatedVisibleFields = isVisible
      ? currentView.visibleFields.filter(id => id !== fieldId)
      : [...currentView.visibleFields, fieldId]

    const updatedViews = state.currentProject.views.map(view =>
      view.id === currentView.id
        ? { ...view, visibleFields: updatedVisibleFields }
        : view
    )

    set((s) => {
      if (!s.currentProject) return s

      const updatedProject = {
        ...s.currentProject,
        views: updatedViews
      }

      return {
        currentProject: updatedProject,
        projects: s.projects.map(p => p.id === s.currentProjectId ? updatedProject : p)
      }
    })

    // 异步保存到数据库
    if (state.currentUser) {
      projectApi.update(state.currentProject.id, {
        ...state.currentProject,
        views: updatedViews
      }, state.currentUser.id).catch(console.error)
    }
  },

  // ========== 数据操作 ==========

  updateRowData: async (rowId, fieldId, value) => {
    const state = get()
    if (!state.currentUser || !state.currentProject) return

    // 立即更新本地状态
    set((s) => {
      if (!s.currentProject) return s

      const updatedData = s.currentProject.data.map(row =>
        row.id === rowId ? { ...row, [fieldId]: value } : row
      )

      const updatedProject = {
        ...s.currentProject,
        data: updatedData
      }

      return {
        currentProject: updatedProject,
        projects: s.projects.map(p => p.id === s.currentProjectId ? updatedProject : p)
      }
    })

    // 异步保存到数据库（不阻塞 UI）
    cellApi.update(state.currentProject.id, rowId, fieldId, value, state.currentUser.id)
      .then(() => {
        // 通过 WebSocket 广播单元格更新给其他用户
        collaborationManager.broadcastCellUpdate(rowId, fieldId, value)

        // 广播单元格更新（用于其他标签页同步）
        broadcast('cell-updated', { projectId: state.currentProject!.id, rowId, fieldId })

        // 防抖保存历史记录
        createDebouncedHistorySave(() => {
          get().addHistoryEntry('batch_update', `批量编辑单元格 (${pendingCellEdits} 次修改)`).catch(console.error)
        })
      })
      .catch((error) => {
        // 如果行不存在（可能被其他用户删除或项目正在同步），静默忽略
        // 因为下一次 reload 会同步最新数据
        const errorMsg = error?.message || ''
        if (errorMsg.includes('Foreign key') || errorMsg.includes('not found') || errorMsg.includes('does not exist')) {
          console.debug('Cell update skipped - row may have been deleted:', rowId)
        } else {
          console.error('Failed to update cell:', error)
        }
      })
  },

  // 批量更新单元格（优化批量操作性能）
  batchUpdateCells: async (updates) => {
    const state = get()
    if (!state.currentUser || !state.currentProject || updates.length === 0) return

    // 立即更新本地状态
    set((s) => {
      if (!s.currentProject) return s

      const dataMap = new Map(s.currentProject.data.map(r => [r.id, { ...r }]))
      for (const update of updates) {
        const row = dataMap.get(update.rowId)
        if (row) {
          row[update.fieldId] = update.value
        }
      }
      const newData = Array.from(dataMap.values())
      const updatedProject = { ...s.currentProject, data: newData }
      return {
        currentProject: updatedProject,
        projects: s.projects.map(p => p.id === s.currentProjectId ? updatedProject : p)
      }
    })

    // 异步批量保存到数据库
    cellApi.batchUpdate(state.currentProject.id, updates, state.currentUser.id)
      .then(() => {
        // 通过 WebSocket 广播更新
        for (const update of updates) {
          collaborationManager.broadcastCellUpdate(update.rowId, update.fieldId, update.value)
        }
      })
      .catch((error) => {
        console.error('Failed to batch update cells:', error)
      })
  },

  // 局部应用批量单元格变化（避免整页 reload）
  applyCellChanges: (changes) => {
    set((s) => {
      if (!s.currentProject || changes.length === 0) return s
      const dataMap = new Map(s.currentProject.data.map(r => [r.id, { ...r }]))
      for (const ch of changes) {
        const row = dataMap.get(ch.rowId)
        if (row) {
          row[ch.fieldId] = ch.value
        }
      }
      const newData = Array.from(dataMap.values())
      const updatedProject = { ...s.currentProject, data: newData }
      return {
        currentProject: updatedProject,
        projects: s.projects.map(p => p.id === s.currentProjectId ? updatedProject : p)
      }
    })
  },

  // 局部应用删除行（用于 WebSocket 同步）
  applyRowDelete: (rowId) => {
    set((s) => {
      if (!s.currentProject) return s
      const updatedData = s.currentProject.data.filter(row => row.id !== rowId)
      const updatedProject = { ...s.currentProject, data: updatedData }
      return {
        currentProject: updatedProject,
        projects: s.projects.map(p => p.id === s.currentProjectId ? updatedProject : p),
        selectedRowId: s.selectedRowId === rowId ? null : s.selectedRowId
      }
    })
  },

  // 局部应用添加行（用于 WebSocket 同步）
  applyRowAdd: (rowId) => {
    set((s) => {
      if (!s.currentProject) return s
      // 检查行是否已存在
      if (s.currentProject.data.some(row => row.id === rowId)) {
        return s
      }
      // 创建新行，所有字段初始化为空
      const newRow: DataRow = { id: rowId }
      s.currentProject.fields.forEach(field => {
        newRow[field.id] = ''
      })
      const updatedData = [...s.currentProject.data, newRow]
      const updatedProject = { ...s.currentProject, data: updatedData }
      return {
        currentProject: updatedProject,
        projects: s.projects.map(p => p.id === s.currentProjectId ? updatedProject : p)
      }
    })
  },

  addRow: async () => {
    const state = get()
    if (!state.currentUser || !state.currentProject) return

    const projectId = state.currentProject.id
    const userId = state.currentUser.id
    const fields = state.currentProject.fields
    const previousData = [...state.currentProject.data]

    const newRow: DataRow = {
      id: `row-${Date.now()}`
    }

    // 初始化所有字段为空字符串
    fields.forEach(field => {
      newRow[field.id] = ''
    })

    // 立即更新本地状态（乐观更新）
    set((s) => {
      if (!s.currentProject) return s

      const updatedProject = {
        ...s.currentProject,
        data: [...s.currentProject.data, newRow]
      }

      return {
        currentProject: updatedProject,
        projects: s.projects.map(p => p.id === s.currentProjectId ? updatedProject : p)
      }
    })

    // 通过 WebSocket 广播添加行给其他用户
    collaborationManager.broadcastRowUpdate('add', { rowId: newRow.id })

    // 广播给其他标签页
    broadcast('row-added', { projectId, rowId: newRow.id })

    // 异步保存到数据库（使用专用 API，更快）
    const cells = fields.map(field => ({
      fieldId: field.id,
      value: ''
    }))
    
    try {
      await rowApi.add(projectId, newRow.id, cells, userId)
    } catch (error) {
      console.error('Failed to add row:', error)
      // 回滚本地状态
      set((s) => {
        if (!s.currentProject) return s
        return {
          currentProject: { ...s.currentProject, data: previousData },
          projects: s.projects.map(p => p.id === s.currentProjectId ? { ...p, data: previousData } : p)
        }
      })
      // 通知用户
      try {
        const { notify } = await import('./notify')
        notify.error('添加行失败，已恢复')
      } catch {}
    }
  },

  deleteRow: async (rowId) => {
    const state = get()
    if (!state.currentUser || !state.currentProject) return

    const projectId = state.currentProject.id
    const userId = state.currentUser.id
    const previousData = [...state.currentProject.data]
    const previousSelectedRowId = state.selectedRowId

    // 立即更新本地状态（乐观更新）
    set((s) => {
      if (!s.currentProject) return s

      const updatedData = s.currentProject.data.filter(row => row.id !== rowId)
      const updatedProject = {
        ...s.currentProject,
        data: updatedData
      }

      return {
        currentProject: updatedProject,
        projects: s.projects.map(p => p.id === s.currentProjectId ? updatedProject : p),
        selectedRowId: s.selectedRowId === rowId ? null : s.selectedRowId
      }
    })

    // 通过 WebSocket 广播删除行给其他用户
    collaborationManager.broadcastRowUpdate('delete', { rowId })

    // 广播给其他标签页
    broadcast('row-deleted', { projectId, rowId })

    // 异步删除数据库中的行（使用专用 API，更快）
    try {
      await rowApi.delete(projectId, rowId, userId)
    } catch (error) {
      console.error('Failed to delete row:', error)
      // 回滚本地状态
      set((s) => {
        if (!s.currentProject) return s
        return {
          currentProject: { ...s.currentProject, data: previousData },
          projects: s.projects.map(p => p.id === s.currentProjectId ? { ...p, data: previousData } : p),
          selectedRowId: previousSelectedRowId
        }
      })
      // 通知用户
      try {
        const { notify } = await import('./notify')
        notify.error('删除行失败，已恢复')
      } catch {}
    }
  },

  reorderRows: async (startIndex, endIndex) => {
    const state = get()
    if (!state.currentUser || !state.currentProject) return

    try {
      const data = [...state.currentProject.data]
      const [removed] = data.splice(startIndex, 1)
      data.splice(endIndex, 0, removed)

      const updatedProject = {
        ...state.currentProject,
        data
      }

      await projectApi.update(state.currentProject.id, updatedProject, state.currentUser.id)
      await get().reloadCurrentProject()
      broadcast('project-updated', { projectId: state.currentProject.id })
    } catch (error) {
      console.error('Failed to reorder rows:', error)
    }
  },

  navigateRow: (direction) => {
    set((state) => {
      if (!state.currentProject || state.currentProject.data.length === 0) return state

      const currentIndex = state.selectedRowId
        ? state.currentProject.data.findIndex(row => row.id === state.selectedRowId)
        : 0

      let newIndex = currentIndex
      if (direction === 'prev') {
        newIndex = currentIndex > 0 ? currentIndex - 1 : state.currentProject.data.length - 1
      } else {
        newIndex = currentIndex < state.currentProject.data.length - 1 ? currentIndex + 1 : 0
      }

      return {
        selectedRowId: state.currentProject.data[newIndex].id
      }
    })
  },

  // ========== 导入导出 ==========

  importData: async (data) => {
    const state = get()
    if (!state.currentUser || !state.currentProject) return

    try {
      await get().addHistoryEntry('batch_update', `导入数据: ${data.rows.length} 行, ${data.fields.length} 列`)

      const updatedViews = state.currentProject.views.map(view => ({
        ...view,
        visibleFields: data.fields.map(f => f.id)
      }))

      const updatedProject = {
        ...state.currentProject,
        fields: data.fields,
        data: data.rows,
        views: updatedViews
      }

      await projectApi.update(state.currentProject.id, updatedProject, state.currentUser.id)
      await get().reloadCurrentProject()
      broadcast('project-updated', { projectId: state.currentProject.id })
    } catch (error) {
      console.error('Failed to import data:', error)
    }
  },

  exportTableData: () => {
    const state = get()
    if (!state.currentProject) {
      return { fields: [], rows: [] }
    }
    return {
      fields: state.currentProject.fields,
      rows: state.currentProject.data
    }
  },

  // ========== 历史记录 ==========

  addHistoryEntry: async (actionType, actionLabel) => {
    const state = get()
    if (!state.currentUser || !state.currentProject) return

    try {
      // 始终保存完整快照（配合后端支持更大的历史保留与快照）
      const snapshot = {
        fields: state.currentProject.fields,
        data: state.currentProject.data,
      }

      await historyApi.create(
        state.currentProject.id,
        actionType,
        actionLabel,
        snapshot,
        state.currentUser.id
      )

      // 重新加载历史记录
      await get().loadHistory()

      // 广播历史记录更新（用于其他标签页同步）
      broadcast('history-updated', { projectId: state.currentProject.id })
    } catch (error) {
      console.error('Failed to add history entry:', error)
    }
  },

  getProjectHistory: () => {
    const state = get()
    return state.currentProject?.history || []
  },

  loadHistory: async () => {
    const state = get()
    if (!state.currentUser || !state.currentProject) return

    try {
      const history = await historyApi.getAll(state.currentProject.id, state.currentUser.id)
      
      set((s) => {
        if (!s.currentProject) return s

        const updatedProject = {
          ...s.currentProject,
          history
        }

        return {
          currentProject: updatedProject,
          projects: s.projects.map(p => p.id === s.currentProjectId ? updatedProject : p)
        }
      })
    } catch (error) {
      console.error('Failed to load history:', error)
    }
  },

  rollbackToHistory: async (historyId) => {
    const state = get()
    if (!state.currentUser || !state.currentProject) return

    try {
      set({ isRollingBack: true, isGlobalLoading: true })
      const history = state.currentProject.history || []
      const targetEntry = history.find(h => h.id === historyId)
      
      if (!targetEntry || !targetEntry.snapshot) {
        try {
          const { notify } = await import('./notify')
          notify.error('无法回滚到此快照')
        } catch {}
        return
      }

      // 先保存当前状态（为回滚添加历史记录）
      await get().addHistoryEntry('batch_update', `回滚至: ${targetEntry.actionLabel}`)

      const updatedViews = state.currentProject.views.map(view => ({
        ...view,
        visibleFields: targetEntry.snapshot!.fields.map(f => f.id)
      }))

      const updatedProject = {
        ...state.currentProject,
        fields: targetEntry.snapshot.fields,
        data: targetEntry.snapshot.data,
        views: updatedViews
      }
      // 先乐观更新本地状态，确保 UI 立即生效
      set((s) => {
        const next = { ...updatedProject }
        const projects = s.projects.map(p => p.id === s.currentProjectId ? next : p)
        // 保留当前选中行，如果快照中依然存在该行；否则切到首行
        const currentSelected = s.selectedRowId
        const existsInSnapshot = currentSelected
          ? next.data.some(r => r.id === currentSelected)
          : false
        const selectedRowId = existsInSnapshot ? currentSelected : (next.data[0]?.id || null)
        return {
          currentProject: next,
          projects,
          selectedRowId,
        }
      })

      // 后端持久化并再加载校验
      await projectApi.update(state.currentProject.id, updatedProject, state.currentUser.id)
      await get().reloadCurrentProject()
      broadcast('project-updated', { projectId: state.currentProject.id })
      // 成功提示
      try {
        const { notify } = await import('./notify')
        notify.success(`已成功回滚到版本: ${targetEntry.actionLabel}`)
        // 广播 UI 事件：关闭历史抽屉
        const { uiBus } = await import('./uiBus')
        uiBus.closeHistoryDrawer()
      } catch {
        // fallback
      }
    } catch (error) {
      console.error('Failed to rollback:', error)
      try {
        const { notify } = await import('./notify')
        notify.error('回滚失败，请稍后重试')
      } catch {
        // fallback
      }
    } finally {
      set({ isRollingBack: false, isGlobalLoading: false })
    }
  },

  // ========== 成员管理 ==========

  addProjectMember: async (userEmail, role) => {
    const state = get()
    if (!state.currentUser || !state.currentProject) return false

    try {
      await memberApi.add(state.currentProject.id, userEmail, role, state.currentUser.id)
      await get().reloadCurrentProject()
      broadcast('project-updated', { projectId: state.currentProject.id })
      return true
    } catch (error) {
      console.error('Failed to add member:', error)
      return false
    }
  },

  removeProjectMember: async (memberId) => {
    const state = get()
    if (!state.currentUser || !state.currentProject) return false

    try {
      await memberApi.remove(state.currentProject.id, memberId, state.currentUser.id)
      await get().reloadCurrentProject()
      broadcast('project-updated', { projectId: state.currentProject.id })
      return true
    } catch (error) {
      console.error('Failed to remove member:', error)
      return false
    }
  },

  // 筛选状态
  setFilterState: (projectId, filters) => {
    set((state) => {
      const newState = {
        ...state.filterState,
        [projectId]: filters
      };
      // 持久化到 localStorage
      if (typeof window !== 'undefined') {
        localStorage.setItem('data-canvas-filters', JSON.stringify(newState));
      }
      return { filterState: newState };
    });
  },
  restoreFilters: () => {
    if (typeof window !== 'undefined') {
      try {
        const storedFilters = localStorage.getItem('data-canvas-filters');
        if (storedFilters) {
          set({ filterState: JSON.parse(storedFilters) });
        }
      } catch (e) {
        console.error('Failed to load filters', e);
      }
    }
  },
}))

// 向后兼容
export const useAppStoreWithBuilder = useAppStore
