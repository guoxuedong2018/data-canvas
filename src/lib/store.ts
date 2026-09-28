/**
 * 所有数据操作通过 API 与数据库交互
 */

import { create } from 'zustand';
import type {
  CellLock,
  DataRow,
  FieldDefinition,
  HistoryActionType,
  HistoryEntry,
  LockType,
  Project,
  User,
  ViewMode,
} from '../types';
import type { WidgetFilter } from '../types/visualize';
import {
  cellApi,
  fieldApi,
  historyApi,
  lockApi,
  memberApi,
  projectApi,
  rowApi,
  tokenManager,
  userApi,
  viewApi,
} from './api';
import { collaborationManager } from './collaborationManager';

// ============= 项目列表排序工具函数 =============

/**
 * 按创建时间倒序排列项目列表（最新的在前面）
 *
 * 排序规则：
 * 1. 主排序：按 createdAt 倒序（新 → 旧）
 * 2. 次排序：当 createdAt 相同或缺失时，按 id 字典序倒序（保证稳定性）
 *
 * 设计考量：
 * - 兼容旧数据：createdAt 可能为 undefined/null
 * - 稳定排序：相同时间的项目按 id 排序，避免 JS sort 不稳定问题
 * - 统一入口：所有项目列表更新都经过此函数，确保一致性
 */
function sortProjectsByTime<T extends { id: string; createdAt?: string | null }>(projects: T[]): T[] {
  return [...projects].sort((a, b) => {
    const timeA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
    const timeB = b.createdAt ? new Date(b.createdAt).getTime() : 0;

    // 主排序：按创建时间倒序
    if (timeA !== timeB) {
      return timeB - timeA;
    }
    // 次排序：按 id 倒序（确保稳定性，新建项目 id 通常更大）
    return b.id.localeCompare(a.id);
  });
}

// ============= 单元格撤销栈 (支持 10 步) =============

interface CellUndoEntry {
  rowId: string;
  fieldId: string;
  oldValue: unknown;
  newValue: unknown;
  timestamp: number;
  userId: string; // 记录操作者
}

const createCellUndoStack = () => {
  const MAX_UNDO_STEPS = 10;
  // 按用户隔离的撤销栈
  const userStacks = new Map<string, CellUndoEntry[]>();
  const userRedoStacks = new Map<string, CellUndoEntry[]>();

  const getStack = (userId: string): CellUndoEntry[] => {
    if (!userStacks.has(userId)) {
      userStacks.set(userId, []);
    }
    return userStacks.get(userId)!;
  };

  const getRedoStack = (userId: string): CellUndoEntry[] => {
    if (!userRedoStacks.has(userId)) {
      userRedoStacks.set(userId, []);
    }
    return userRedoStacks.get(userId)!;
  };

  return {
    // 记录单元格修改（需要传入 userId）
    push: (rowId: string, fieldId: string, oldValue: unknown, newValue: unknown, userId?: string) => {
      if (!userId) return; // 必须有用户ID

      const stack = getStack(userId);
      stack.push({ rowId, fieldId, oldValue, newValue, timestamp: Date.now(), userId });
      // 限制栈大小
      if (stack.length > MAX_UNDO_STEPS) {
        userStacks.set(userId, stack.slice(-MAX_UNDO_STEPS));
      }
      // 新操作清空该用户的 redo 栈
      userRedoStacks.set(userId, []);
    },
    // 撤销：只撤销当前用户的操作
    undo: (userId?: string): CellUndoEntry | null => {
      if (!userId) return null;

      const stack = getStack(userId);
      const redoStack = getRedoStack(userId);
      const entry = stack.pop();
      if (entry) {
        redoStack.push(entry);
      }
      return entry || null;
    },
    // 重做：只重做当前用户的操作
    redo: (userId?: string): CellUndoEntry | null => {
      if (!userId) return null;

      const stack = getStack(userId);
      const redoStack = getRedoStack(userId);
      const entry = redoStack.pop();
      if (entry) {
        stack.push(entry);
      }
      return entry || null;
    },
    // 检查当前用户是否可撤销/重做
    canUndo: (userId?: string) => (userId ? getStack(userId).length > 0 : false),
    canRedo: (userId?: string) => (userId ? getRedoStack(userId).length > 0 : false),
    // 获取当前用户的栈大小
    getUndoCount: (userId?: string) => (userId ? getStack(userId).length : 0),
    getRedoCount: (userId?: string) => (userId ? getRedoStack(userId).length : 0),
    // 清空所有用户的栈（切换项目时）
    clear: () => {
      userStacks.clear();
      userRedoStacks.clear();
    },
    // 清空特定用户的栈
    clearUser: (userId: string) => {
      userStacks.delete(userId);
      userRedoStacks.delete(userId);
    },
  };
};

export const cellUndoStack = createCellUndoStack();

// ============= 防抖历史记录机制（优化版） =============

// D: 使用闭包封装防抖状态，避免全局变量竞态问题
const createHistoryDebouncer = () => {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let editCount = 0;
  const DEBOUNCE_MS = 3000;

  return {
    // 记录一次编辑并触发防抖保存
    recordEdit: (saveFunc: () => void) => {
      if (timer) {
        clearTimeout(timer);
      }
      editCount++;
      const currentCount = editCount; // 捕获当前计数

      timer = setTimeout(() => {
        if (currentCount === editCount && editCount > 0) {
          // 只有当没有新的编辑时才保存
          const count = editCount;
          editCount = 0;
          timer = null;
          saveFunc();
        }
      }, DEBOUNCE_MS);
    },
    // 获取当前待保存的编辑数量
    getPendingCount: () => editCount,
    // 立即保存并重置（用于页面卸载等场景）
    flushNow: (saveFunc: () => void) => {
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      if (editCount > 0) {
        const count = editCount;
        editCount = 0;
        saveFunc();
      }
    },
  };
};

const historyDebouncer = createHistoryDebouncer();

// 兼容旧接口（已废弃，单元格编辑不再触发历史保存）
const createDebouncedHistorySave = (_saveFunc: () => void) => {
  // 单元格编辑改用撤销栈，不再保存历史快照
  // historyDebouncer.recordEdit(saveFunc)
};

// ============= 用户会话管理 =============
const USER_SESSION_KEY = 'data-canvas-user-session';

const saveUserSession = (user: User | null) => {
  if (typeof window === 'undefined') return;
  if (user) {
    localStorage.setItem(USER_SESSION_KEY, JSON.stringify(user));
  } else {
    localStorage.removeItem(USER_SESSION_KEY);
  }
};

const loadUserSession = (): User | null => {
  if (typeof window === 'undefined') return null;
  try {
    const stored = localStorage.getItem(USER_SESSION_KEY);
    return stored ? JSON.parse(stored) : null;
  } catch {
    return null;
  }
};

// ============= Store 接口 =============

interface AppState {
  // 状态
  projects: Project[];
  currentProjectId: string | null;
  currentProject: Project | null;
  viewMode: ViewMode;
  importDialogOpen: boolean;
  selectedRowId: string | null;
  selectedFieldId: string | null;
  currentUser: User | null;
  registeredUsers: User[];
  isLoading: boolean;
  // 标记是否已加载过项目数据（用于区分首次加载和切换项目）
  hasLoadedProject: boolean;
  // UI 状态：回滚按钮局部 loading
  isRollingBack: boolean;
  // 全局 Loading 覆盖层
  isGlobalLoading: boolean;

  // 无限滚动分页状态
  rowsPagination: {
    nextCursor: string | null;
    hasMore: boolean;
    total: number;
    isLoadingMore: boolean;
  };

  // 批量执行状态
  executingCells: Record<string, boolean>; // 正在执行的单元格 key: `${rowId}-${fieldId}`
  pendingCells: Record<string, boolean>; // 等待执行的单元格
  fieldExecutionProgress: Record<string, { current: number; total: number }>; // 字段执行进度
  setExecutingCells: (cells: Record<string, boolean>) => void;
  setPendingCells: (cells: Record<string, boolean>) => void;
  setFieldExecutionProgress: (fieldId: string, current: number, total: number) => void;
  clearFieldExecutionProgress: (fieldId: string) => void;
  markCellExecuting: (rowId: string, fieldId: string) => void;
  markCellComplete: (rowId: string, fieldId: string) => void;
  clearExecutionState: () => void;

  // 筛选状态
  filterState: Record<string, WidgetFilter[]>; // projectId -> filters
  setFilterState: (projectId: string, filters: WidgetFilter[]) => void;
  restoreFilters: () => void;

  // 基础操作
  setViewMode: (mode: ViewMode) => void;
  setImportDialogOpen: (open: boolean) => void;
  setProjectStatus: (status: 'active' | 'completed') => Promise<void>;
  setSelectedRow: (rowId: string | null) => void;
  setSelectedField: (fieldId: string | null) => void;
  switchProject: (projectId: string) => Promise<void>;

  // 用户认证
  setCurrentUser: (user: User | null) => void;
  registerUser: (email: string, name: string, password: string, verificationCode?: string) => Promise<User>;
  loginUser: (email: string, password: string) => Promise<User | null>;
  updateUserProfile: (name: string) => Promise<void>;
  logout: () => void;
  restoreSession: () => Promise<void>;

  // 项目管理
  loadProjects: () => Promise<void>;
  createProject: (name: string, description?: string) => Promise<string | null>;
  duplicateProject: (projectId: string, name: string, includeData: boolean) => Promise<string | null>;
  deleteProject: (projectId: string) => Promise<string | null>;
  renameProject: (projectId: string, newName: string) => Promise<void>;
  reloadCurrentProject: () => Promise<void>;

  // 字段操作
  addField: (field: FieldDefinition) => Promise<void>;
  updateFieldDefinition: (fieldId: string, updates: Partial<FieldDefinition>) => Promise<void>;
  deleteField: (fieldId: string) => Promise<void>;
  reorderFields: (startIndex: number, endIndex: number) => Promise<void>;
  toggleFieldVisibility: (fieldId: string) => void;
  setFieldsVisibility: (fieldIds: string[]) => void;
  // 增量更新视图配置（用于跨用户同步，不触发全量重载）
  applyViewConfigChange: (viewId: string, config: { visibleFields?: string[] }) => void;
  // 增量更新字段顺序（用于接收其他用户的同步消息，避免全量重载导致闪回）
  applyFieldsReorder: (fieldIds: string[]) => void;

  // 数据操作
  updateRowData: (rowId: string, fieldId: string, value: unknown) => Promise<void>;
  updateCellMetadata: (rowId: string, fieldId: string, metadata: Record<string, unknown>) => Promise<void>;
  batchUpdateCells: (updates: Array<{ rowId: string; fieldId: string; value: unknown }>) => Promise<void>;
  applyCellChanges: (changes: Array<{ rowId: string; fieldId: string; value: unknown }>) => void;
  applyRowDelete: (rowId: string) => void;
  applyRowAdd: (rowId: string) => void;
  addRow: () => Promise<void>;
  addRows: (count: number) => Promise<void>;
  addRowAfter: (afterRowId: string) => Promise<void>;
  deleteRow: (rowId: string) => Promise<void>;
  deleteRows: (rowIds: string[]) => Promise<void>;
  reorderRows: (startIndex: number, endIndex: number) => Promise<void>;
  navigateRow: (direction: 'prev' | 'next') => void;

  // 单元格撤销/重做 (支持 10 步)
  undoCellChange: () => Promise<boolean>;
  redoCellChange: () => Promise<boolean>;
  canUndoCell: () => boolean;
  canRedoCell: () => boolean;

  // 无限滚动：加载更多行
  loadMoreRows: () => Promise<void>;
  // 加载全量数据（用于导出、可视化、历史快照等需要完整数据的场景）
  // showLoading: 是否显示全局 loading，默认 true
  loadAllRows: (showLoading?: boolean) => Promise<void>;

  // 导入导出
  importData: (data: { fields: FieldDefinition[]; rows: DataRow[] }) => Promise<void>;
  exportTableData: () => { fields: FieldDefinition[]; rows: DataRow[] };

  // 历史记录（仅用于危险操作：删除行/字段、导入数据）
  addHistoryEntry: (actionType: HistoryActionType, actionLabel: string, affectedData?: unknown) => Promise<void>;
  getProjectHistory: () => HistoryEntry[];
  loadHistory: (page?: number) => Promise<void>;
  loadPrevHistory: () => Promise<void>;
  loadNextHistory: () => Promise<void>;
  historyPagination: {
    currentPage: number;
    nextCursor: string | null;
    hasMore: boolean;
    isLoading: boolean;
    total: number; // 历史记录总数
    cursors: string[]; // 保存每页的起始 cursor，用于分页导航
  };
  rollbackToHistory: (historyId: string) => Promise<void>;

  // 成员管理
  addProjectMember: (userEmail: string, role: 'editor' | 'viewer') => Promise<boolean>;
  removeProjectMember: (memberId: string) => Promise<boolean>;
  updateMemberRole: (memberId: string, role: 'owner' | 'editor' | 'viewer') => Promise<boolean>;

  // 单元格锁定
  cellLocks: CellLock[];
  loadCellLocks: () => Promise<void>;
  addCellLock: (lockType: LockType, targetId: string, reason?: string) => Promise<boolean>;
  removeCellLock: (lockId: string) => Promise<boolean>;
  batchAddCellLocks: (locks: Array<{ lockType: LockType; targetId: string }>, reason?: string) => Promise<boolean>;
  batchRemoveCellLocks: (lockIds: string[]) => Promise<boolean>;
  // 锁定相关实时同步
  applyCellLockAdd: (lock: CellLock) => void;
  applyCellLockRemove: (lockId: string) => void;

  // 权限判断辅助
  canEditCell: (rowId: string, fieldId: string) => boolean;
  isCellLocked: (rowId: string, fieldId: string) => boolean;
  isLockedByMe: (rowId: string, fieldId: string) => boolean; // 新增：判断是否由当前用户锁定
  isOwner: () => boolean;
  isViewer: () => boolean; // 新增：判断是否为只读用户
  getUserRole: () => 'owner' | 'editor' | 'viewer' | null;
}

// ============= Store 创建 =============

export const useAppStore = create<AppState>((set, get) => ({
  // ========== 初始状态 ==========
  projects: [],
  currentProjectId: null,
  currentProject: null,
  viewMode: 'build',
  importDialogOpen: false,
  selectedRowId: null,
  selectedFieldId: null,
  currentUser: null,
  registeredUsers: [],
  isLoading: false,
  hasLoadedProject: false,
  isRollingBack: false,
  isGlobalLoading: false,
  filterState: {},
  cellLocks: [], // 单元格锁定列表
  rowsPagination: {
    nextCursor: null,
    hasMore: false,
    total: 0,
    isLoadingMore: false,
  },
  historyPagination: {
    currentPage: 1,
    nextCursor: null,
    hasMore: false,
    isLoading: false,
    total: 0,
    cursors: [''], // 第一页 cursor 为空
  },
  executingCells: {},
  pendingCells: {},
  fieldExecutionProgress: {},

  // 批量执行状态管理
  setExecutingCells: (cells) => set({ executingCells: cells }),
  setPendingCells: (cells) => set({ pendingCells: cells }),
  setFieldExecutionProgress: (fieldId, current, total) =>
    set((state) => ({
      fieldExecutionProgress: { ...state.fieldExecutionProgress, [fieldId]: { current, total } },
    })),
  clearFieldExecutionProgress: (fieldId) =>
    set((state) => {
      const { [fieldId]: _, ...rest } = state.fieldExecutionProgress;
      return { fieldExecutionProgress: rest };
    }),
  markCellExecuting: (rowId, fieldId) => {
    const key = `${rowId}-${fieldId}`;
    set((state) => {
      const { [key]: _, ...restPending } = state.pendingCells;
      return {
        executingCells: { ...state.executingCells, [key]: true },
        pendingCells: restPending,
      };
    });
  },
  markCellComplete: (rowId, fieldId) => {
    const key = `${rowId}-${fieldId}`;
    set((state) => {
      const { [key]: _, ...restExecuting } = state.executingCells;
      // 更新字段进度
      const progress = state.fieldExecutionProgress[fieldId];
      const newProgress = progress
        ? { ...state.fieldExecutionProgress, [fieldId]: { ...progress, current: progress.current + 1 } }
        : state.fieldExecutionProgress;
      return { executingCells: restExecuting, fieldExecutionProgress: newProgress };
    });
  },
  clearExecutionState: () =>
    set({
      executingCells: {},
      pendingCells: {},
      fieldExecutionProgress: {},
    }),

  // ========== 基础操作 ==========

  setViewMode: (mode) => set({ viewMode: mode }),

  setImportDialogOpen: (open) => set({ importDialogOpen: open }),

  setProjectStatus: async (status) => {
    const state = get();
    if (!state.currentUser || !state.currentProject) return;
    const projectId = state.currentProject.id;
    const result = await projectApi.updateStatus(projectId, status, state.currentUser.id);
    set((s) => ({
      currentProject:
        s.currentProject?.id === projectId
          ? {
              ...s.currentProject,
              status: result.status,
              completedAt: result.completedAt ?? undefined,
              completedBy: result.completedBy ?? undefined,
            }
          : s.currentProject,
    }));
  },

  setSelectedRow: (rowId) => set({ selectedRowId: rowId }),

  setSelectedField: (fieldId) => set({ selectedFieldId: fieldId }),

  switchProject: async (projectId) => {
    const state = get();
    if (!state.currentUser) return;

    // 防止重复点击：如果目标项目已经是当前项目，直接返回
    if (state.currentProjectId === projectId) {
      return;
    }

    // 防止并发切换：如果正在加载中，忽略新的切换请求
    if (state.isLoading) {
      return;
    }

    // 3秒超时：如果数据加载过慢，先让 PageLoading 消失，显示 TableView 的骨架屏
    let timeoutId: ReturnType<typeof setTimeout> | null = null;

    try {
      // 从本地 projects 列表中获取项目基础信息，立即显示项目名称
      const cachedProject = state.projects.find((p) => p.id === projectId);

      // 立即更新 projectId 和 loading 状态，避免竞态条件
      set({
        isLoading: true,
        hasLoadedProject: false,
        currentProjectId: projectId,
        // 仅保留名称用于 TopBar 显示，其他数据待 API 返回后填充
        currentProject: cachedProject
          ? {
              id: cachedProject.id,
              name: cachedProject.name,
              owner: '',
              currentView: '',
              isCollaborative: false,
              data: [],
              fields: [],
              views: [],
              members: [],
              history: [],
            }
          : null,
        selectedRowId: null,
        selectedFieldId: null,
        // 清空旧项目的锁记录
        cellLocks: [],
      });

      // 设置 3 秒超时：如果数据加载过慢，先让 PageLoading 消失
      timeoutId = setTimeout(() => {
        const currentState = get();
        if (currentState.isLoading && !currentState.hasLoadedProject && currentState.currentProjectId === projectId) {
          set({ hasLoadedProject: true });
        }
        timeoutId = null;
      }, 3000);

      // 并行获取项目基础信息 + 行数据
      const [project, rowsResponse] = await Promise.all([
        projectApi.getById(projectId, state.currentUser.id),
        fetch(`/api/projects/${projectId}/rows`, {
          headers: { Authorization: `Bearer ${tokenManager.getAccessToken()}` },
        }),
      ]);

      // 数据返回，清除超时
      if (timeoutId) {
        clearTimeout(timeoutId);
        timeoutId = null;
      }

      if (rowsResponse.ok) {
        const { rows, total } = await rowsResponse.json();
        project.data = rows;

        // 设置数据和项目信息，同时让 PageLoading 消失
        set({
          currentProject: project,
          hasLoadedProject: true,
          rowsPagination: {
            nextCursor: null,
            hasMore: false,
            total,
            isLoadingMore: false,
          },
        });

        // 延迟隐藏 isLoading，给予大数据量足够的渲染时间
        const delayMs = rows.length > 1000 ? 800 : rows.length > 500 ? 500 : 300;
        requestAnimationFrame(() => {
          setTimeout(() => {
            set({ isLoading: false });
          }, delayMs);
        });
      } else {
        // API 失败，使用空数据
        set({
          currentProject: project,
          hasLoadedProject: true,
          rowsPagination: {
            nextCursor: null,
            hasMore: false,
            total: 0,
            isLoadingMore: false,
          },
        });
        setTimeout(() => {
          set({ isLoading: false });
        }, 100);
      }
    } catch (error) {
      // 清除超时
      if (timeoutId) {
        clearTimeout(timeoutId);
      }
      console.error('Failed to switch project:', error);
      // 出错时重置状态，允许用户重试
      set({
        isLoading: false,
        hasLoadedProject: true,
        currentProject: null,
        currentProjectId: null,
      });
    }
  },

  // ========== 用户认证 ==========

  setCurrentUser: (user) => {
    set({ currentUser: user });
    saveUserSession(user);
  },

  registerUser: async (email, name, password, verificationCode) => {
    try {
      const user = await userApi.create({ email, name, password, verificationCode });
      set({ currentUser: user });
      saveUserSession(user);
      return user;
    } catch (error) {
      console.error('Failed to register user:', error);
      throw error;
    }
  },

  loginUser: async (email, password) => {
    try {
      const user = await userApi.login(email, password);
      set({ currentUser: user });
      saveUserSession(user);

      // 登录后加载项目
      await get().loadProjects();

      return user;
    } catch (error) {
      console.error('Failed to login:', error);
      return null;
    }
  },

  updateUserProfile: async (name) => {
    const updated = await userApi.updateProfile(name);
    const current = get().currentUser;
    if (!current) return;
    const newUser = { ...current, ...updated };
    set({ currentUser: newUser });
    saveUserSession(newUser);
  },

  logout: () => {
    set({
      currentUser: null,
      projects: [],
      currentProject: null,
      currentProjectId: null,
    });
    saveUserSession(null);
  },

  restoreSession: async () => {
    const savedUser = loadUserSession();
    if (savedUser) {
      set({ currentUser: savedUser });
      await get().loadProjects();
    }
  },

  // ========== 项目管理 ==========

  loadProjects: async () => {
    const state = get();
    if (!state.currentUser) return;

    try {
      set({ isLoading: true });
      // 使用极简模式加载项目列表（仅 id/name/rowCount，用于侧边栏）
      const projects = await projectApi.getAll(state.currentUser.id, 'minimal');
      // 服务端已按 createdAt desc 排序，但为了健壮性在客户端再次确保排序
      const sortedProjects = sortProjectsByTime(projects);
      set({ projects: sortedProjects, isLoading: false });
    } catch (error) {
      console.error('Failed to load projects:', error);
      set({ isLoading: false });
    }
  },

  createProject: async (name, description) => {
    const state = get();
    if (!state.currentUser) return null;

    try {
      set({ isLoading: true });
      const project = await projectApi.create({ name, description }, state.currentUser.id);

      set((s) => {
        // 新项目插入列表后重新排序，确保顺序一致性
        const updatedProjects = sortProjectsByTime([project, ...s.projects]);
        return {
          projects: updatedProjects,
          // 不要在这里设置 currentProjectId 和 currentProject
          // 让路由导航后由页面 useEffect 通过 switchProject 处理
          // 避免与 URL 参数产生竞态条件
          isLoading: false,
        };
      });

      return project.id;
    } catch (error) {
      console.error('Failed to create project:', error);
      set({ isLoading: false });
      return null;
    }
  },

  duplicateProject: async (projectId, name, includeData) => {
    const state = get();
    if (!state.currentUser) return null;

    try {
      const result = await projectApi.duplicate(projectId, { name, includeData }, state.currentUser.id);
      const { newProjectId, fieldIdMap, newEnforcedLayout } = result;
      const userId = state.currentUser.id;

      // 重映射 localStorage canvas 布局（key 格式：data_canvas_layout-{id}-{userId}）
      if (typeof window !== 'undefined') {
        const el = newEnforcedLayout as { layout?: Record<string, unknown>; containers?: unknown[] } | null;

        // 1. 布局：优先从 API 返回的 enforcedLayout 初始化（源项目启用"发布布局"时 localStorage 为空）
        if (el?.layout && Object.keys(el.layout).length > 0) {
          localStorage.setItem(`data_canvas_layout-${newProjectId}-${userId}`, JSON.stringify(el.layout));
        } else {
          // 降级：从源项目 localStorage 复制并重映射 fieldId
          const rawLayout = localStorage.getItem(`data_canvas_layout-${projectId}-${userId}`);
          if (rawLayout) {
            try {
              const oldLayout = JSON.parse(rawLayout) as Record<string, unknown>;
              const newLayout: Record<string, unknown> = {};
              for (const [oldFieldId, pos] of Object.entries(oldLayout)) {
                newLayout[fieldIdMap[oldFieldId] ?? oldFieldId] = pos;
              }
              localStorage.setItem(`data_canvas_layout-${newProjectId}-${userId}`, JSON.stringify(newLayout));
            } catch {
              /* ignore */
            }
          }
        }

        // 2. 容器：优先从 API 返回的 enforcedLayout 初始化
        if (el?.containers && (el.containers as unknown[]).length > 0) {
          localStorage.setItem(`data_canvas_containers-${newProjectId}-${userId}`, JSON.stringify(el.containers));
        } else {
          // 降级：从源项目 localStorage 复制并重映射 container.id + fieldIds
          const rawContainers = localStorage.getItem(`data_canvas_containers-${projectId}-${userId}`);
          if (rawContainers) {
            try {
              const oldContainers = JSON.parse(rawContainers) as Array<Record<string, unknown>>;
              const containerIdMap: Record<string, string> = {};
              for (const c of oldContainers) {
                if (c.id) containerIdMap[c.id as string] = crypto.randomUUID();
              }
              const newContainers = oldContainers.map((c) => ({
                ...c,
                id: containerIdMap[c.id as string] ?? c.id,
                fieldIds: Array.isArray(c.fieldIds)
                  ? (c.fieldIds as string[]).map((id) => fieldIdMap[id] ?? id)
                  : c.fieldIds,
              }));
              localStorage.setItem(`data_canvas_containers-${newProjectId}-${userId}`, JSON.stringify(newContainers));
            } catch {
              /* ignore */
            }
          }
        }

        // 3. data_canvas_widget_settings（直接原样复制）
        const rawWidget = localStorage.getItem(`data_canvas_widget_settings-${projectId}-${userId}`);
        if (rawWidget) {
          localStorage.setItem(`data_canvas_widget_settings-${newProjectId}-${userId}`, rawWidget);
        }
      }

      // 更新项目列表（本地构建 minimal 形状，与 loadProjects minimal 模式一致）
      const minimalProject = {
        id: result.newProjectId,
        name: name.trim(),
        owner: state.currentUser.id,
        createdAt: new Date().toISOString(),
        members: [{ userId: state.currentUser.id }],
      } as unknown as Project;
      set((s) => ({
        projects: sortProjectsByTime([minimalProject, ...s.projects]),
      }));

      // 切换到新项目
      await get().switchProject(newProjectId);
      return newProjectId;
    } catch (error) {
      console.error('Failed to duplicate project:', error);
      return null;
    }
  },

  deleteProject: async (projectId) => {
    const state = get();
    if (!state.currentUser) return null;

    try {
      await projectApi.delete(projectId, state.currentUser.id);

      let nextProjectId: string | null = null;
      set((s) => {
        const updatedProjects = s.projects.filter((p) => p.id !== projectId);
        const nextProject = updatedProjects[0] || null;
        nextProjectId = nextProject?.id || null;

        return {
          projects: updatedProjects,
          // 不在这里设置 currentProjectId 和 currentProject
          // 让路由导航后由 switchProject 加载完整项目数据
          // 避免使用 minimal 模式的不完整项目数据
          currentProjectId: null,
          currentProject: null,
        };
      });
      return nextProjectId;
    } catch (error) {
      console.error('Failed to delete project:', error);
      return null;
    }
  },

  renameProject: async (projectId, newName) => {
    const state = get();
    if (!state.currentUser) return;

    try {
      await projectApi.update(projectId, { name: newName }, state.currentUser.id);

      set((s) => ({
        projects: s.projects.map((p) => (p.id === projectId ? { ...p, name: newName } : p)),
        currentProject: s.currentProject?.id === projectId ? { ...s.currentProject, name: newName } : s.currentProject,
      }));
    } catch (error) {
      console.error('Failed to rename project:', error);
    }
  },

  reloadCurrentProject: async () => {
    const state = get();
    if (!state.currentUser || !state.currentProjectId) return;

    // 网络离线时跳过
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return;
    }

    // 防抖：如果正在加载中，跳过
    if (state.rowsPagination?.isLoadingMore) {
      return;
    }

    // 标记正在加载 - 使用 isLoadingMore，不用 isLoading（避免触发 PageLoading）
    set((s) => ({
      rowsPagination: { ...s.rowsPagination, isLoadingMore: true },
    }));

    try {
      // 并行获取项目基础信息 + 行数据
      const [project, rowsResponse] = await Promise.all([
        // 添加 nocache 参数绕过服务端缓存
        projectApi.getById(state.currentProjectId, state.currentUser.id, true),
        fetch(`/api/projects/${state.currentProjectId}/rows`, {
          headers: { Authorization: `Bearer ${tokenManager.getAccessToken()}` },
        }),
      ]);

      if (rowsResponse.ok) {
        const { rows, total } = await rowsResponse.json();
        project.data = rows;

        set((s) => ({
          currentProject: project,
          projects: s.projects.map((p) => (p.id === project.id ? project : p)),
          rowsPagination: {
            nextCursor: null,
            hasMore: false,
            total,
            isLoadingMore: false,
          },
        }));
      } else {
        // API 失败，使用项目返回的数据（可能是空数组）
        set((s) => ({
          currentProject: project,
          projects: s.projects.map((p) => (p.id === project.id ? project : p)),
          rowsPagination: { ...s.rowsPagination, isLoadingMore: false },
        }));
      }
    } catch (error) {
      console.error('Failed to reload project:', error);
      set((s) => ({
        rowsPagination: { ...s.rowsPagination, isLoadingMore: false },
      }));
    }
  },

  // ========== 字段操作 ==========

  addField: async (field) => {
    const state = get();
    if (!state.currentUser || !state.currentProject) return;

    // 只有 owner 可以添加字段
    const role = state.getUserRole();
    if (role !== 'owner' && !state.currentUser.isAdmin) {
      const { notify } = await import('./notify');
      notify.warning('只有项目所有者可以添加字段');
      return;
    }

    const projectId = state.currentProject.id;
    const userId = state.currentUser.id;
    const previousFields = [...state.currentProject.fields];
    const previousViews = state.currentProject.views.map((v) => ({ ...v, visibleFields: [...v.visibleFields] }));
    const previousData = state.currentProject.data.map((row) => ({ ...row }));

    // 立即更新本地状态（乐观更新）
    set((s) => {
      if (!s.currentProject) return s;

      const updatedProject = {
        ...s.currentProject,
        fields: [...s.currentProject.fields, field],
        views: s.currentProject.views.map((view) => ({
          ...view,
          visibleFields: [...view.visibleFields, field.id],
        })),
        // 为所有现有行添加新字段的空值
        data: s.currentProject.data.map((row) => ({
          ...row,
          [field.id]: '',
        })),
      };

      return {
        currentProject: updatedProject,
        projects: s.projects.map((p) => (p.id === s.currentProjectId ? updatedProject : p)),
      };
    });

    // 通过 WebSocket 广播添加字段给其他用户
    collaborationManager.broadcastProjectUpdate('add-field', { fieldId: field.id, field });

    // 异步保存到数据库（使用专用 API）
    try {
      await fieldApi.add(
        projectId,
        {
          fieldId: field.id,
          name: field.name,
          type: field.type,
          componentType: field.componentType,
          width: field.width,
          config: field.config,
          layout: field.layout,
          isPinned: field.isPinned ?? false,
        },
        userId,
      );
      // 添加字段不保存历史快照（非危险操作，不会丢失数据）
      try {
        const { notify } = await import('./notify');
        notify.success(`已添加字段: ${field.name}`);
      } catch {}
    } catch (error) {
      console.error('Failed to add field:', error);
      // 回滚本地状态
      set((s) => {
        if (!s.currentProject) return s;
        return {
          currentProject: { ...s.currentProject, fields: previousFields, views: previousViews, data: previousData },
          projects: s.projects.map((p) =>
            p.id === s.currentProjectId
              ? { ...p, fields: previousFields, views: previousViews, data: previousData }
              : p,
          ),
        };
      });
      try {
        const { notify } = await import('./notify');
        notify.error('添加字段失败，已恢复');
      } catch {}
    }
  },

  updateFieldDefinition: async (fieldId, updates) => {
    const state = get();
    if (!state.currentUser || !state.currentProject) return;

    // owner 和 editor 可以修改字段配置（viewer 不可以）
    const role = state.getUserRole();
    if (role !== 'owner' && role !== 'editor' && !state.currentUser.isAdmin) {
      const { notify } = await import('./notify');
      notify.warning('没有修改字段配置的权限');
      return;
    }

    const projectId = state.currentProject.id;
    const userId = state.currentUser.id;
    const fieldName = updates.name || state.currentProject.fields.find((f) => f.id === fieldId)?.name || fieldId;

    // 保存回滚所需的状态
    const previousFields = [...state.currentProject.fields];

    // 立即更新本地状态（乐观更新）
    set((s) => {
      if (!s.currentProject) return s;

      const updatedFields = s.currentProject.fields.map((field) =>
        field.id === fieldId ? { ...field, ...updates } : field,
      );

      const updatedProject = {
        ...s.currentProject,
        fields: updatedFields,
      };

      return {
        currentProject: updatedProject,
        projects: s.projects.map((p) => (p.id === s.currentProjectId ? updatedProject : p)),
      };
    });

    // 通过 WebSocket 广播更新字段给其他用户
    collaborationManager.broadcastProjectUpdate('update-field', { fieldId, updates });

    // 异步保存到数据库（使用专用 API）
    fieldApi
      .update(projectId, fieldId, updates, userId)
      .then(() => {
        // 字段配置修改不再保存历史快照（非危险操作）
        // 只记录日志便于调试
        console.debug('Field updated:', fieldId, Object.keys(updates));
      })
      .catch(async (error) => {
        const errorMsg = error?.message || '';
        // 如果字段已被删除（404），静默忽略，不需要回滚
        if (errorMsg.includes('404') || errorMsg.includes('not found') || errorMsg.includes('already deleted')) {
          console.debug('Field update skipped - field may have been deleted:', fieldId);
          return;
        }

        console.error('Failed to update field:', error);
        // 回滚到之前的状态
        set((s) => {
          if (!s.currentProject || s.currentProject.id !== projectId) return s;
          const rolledBackProject = {
            ...s.currentProject,
            fields: previousFields,
          };
          return {
            currentProject: rolledBackProject,
            projects: s.projects.map((p) => (p.id === projectId ? rolledBackProject : p)),
          };
        });
        try {
          const { notify } = await import('./notify');
          notify.error('更新字段失败，已恢复');
        } catch {}
      });

    const importantUpdates = ['name', 'type', 'componentType', 'config', 'isPinned'];
    const hasImportantUpdate = Object.keys(updates).some((k) => importantUpdates.includes(k));
    if (hasImportantUpdate) {
      try {
        const { notify } = await import('./notify');
        notify.success(`字段已更新: ${fieldName}`);
      } catch {}
    }
  },

  deleteField: async (fieldId) => {
    const state = get();
    if (!state.currentUser || !state.currentProject) return;

    // 只有 owner 可以删除字段
    const role = state.getUserRole();
    if (role !== 'owner' && !state.currentUser.isAdmin) {
      const { notify } = await import('./notify');
      notify.warning('只有项目所有者可以删除字段');
      return;
    }

    const projectId = state.currentProject.id;
    const userId = state.currentUser.id;
    const fieldName = state.currentProject.fields.find((f) => f.id === fieldId)?.name || fieldId;

    // 保存回滚所需的状态
    const previousFields = [...state.currentProject.fields];
    const previousData = [...state.currentProject.data];
    const previousViews = [...state.currentProject.views];

    // 保存被删除字段的数据用于历史快照
    const deletedField = state.currentProject.fields.find((f) => f.id === fieldId);
    const deletedColumnData = state.currentProject.data.map((row) => ({
      rowId: row.id,
      value: row[fieldId],
    }));

    // 立即更新本地状态（乐观更新）
    set((s) => {
      if (!s.currentProject) return s;

      const updatedFields = s.currentProject.fields.filter((f) => f.id !== fieldId);
      const updatedData = s.currentProject.data.map((row) => {
        const { [fieldId]: _, ...rest } = row;
        return rest as DataRow;
      });
      const updatedViews = s.currentProject.views.map((view) => ({
        ...view,
        visibleFields: view.visibleFields.filter((id) => id !== fieldId),
      }));

      const updatedProject = {
        ...s.currentProject,
        fields: updatedFields,
        data: updatedData,
        views: updatedViews,
      };

      return {
        currentProject: updatedProject,
        projects: s.projects.map((p) => (p.id === s.currentProjectId ? updatedProject : p)),
      };
    });

    // 通过 WebSocket 广播删除字段给其他用户
    collaborationManager.broadcastProjectUpdate('delete-field', { fieldId });

    // 异步保存到数据库（使用专用 API）
    fieldApi
      .delete(projectId, fieldId, userId)
      .then(() => {
        // 保存历史快照（只保存被删除字段的定义和数据）
        get()
          .addHistoryEntry('delete_field', `删除字段: ${fieldName}`, {
            field: deletedField,
            columnData: deletedColumnData,
          })
          .catch(console.error);
      })
      .catch(async (error) => {
        console.error('Failed to delete field:', error);
        // 回滚到之前的状态
        set((s) => {
          if (!s.currentProject || s.currentProject.id !== projectId) return s;
          const rolledBackProject = {
            ...s.currentProject,
            fields: previousFields,
            data: previousData,
            views: previousViews,
          };
          return {
            currentProject: rolledBackProject,
            projects: s.projects.map((p) => (p.id === projectId ? rolledBackProject : p)),
          };
        });
        try {
          const { notify } = await import('./notify');
          notify.error('删除字段失败，已恢复');
        } catch {}
      });

    try {
      const { notify } = await import('./notify');
      notify.success(`已删除字段: ${fieldName}`);
    } catch {}
  },

  reorderFields: async (startIndex, endIndex) => {
    const state = get();
    if (!state.currentUser || !state.currentProject) return;

    // 只有 owner 可以调整字段顺序
    const role = state.getUserRole();
    if (role !== 'owner' && !state.currentUser.isAdmin) {
      const { notify } = await import('./notify');
      notify.warning('只有项目所有者可以调整字段顺序');
      return;
    }

    // 乐观更新：立即更新本地状态
    const fields = [...state.currentProject.fields];
    const [removed] = fields.splice(startIndex, 1);
    fields.splice(endIndex, 0, removed);

    const updatedProject = {
      ...state.currentProject,
      fields,
    };

    // 立即更新 UI
    set((s) => ({
      currentProject: updatedProject,
      projects: s.projects.map((p) => (p.id === updatedProject.id ? updatedProject : p)),
    }));

    try {
      // 使用轻量级 API 仅更新字段顺序（而非整个项目）
      const fieldIds = fields.map((f) => f.id);
      await fieldApi.reorder(state.currentProject.id, fieldIds, state.currentUser.id);

      // 广播字段重排序事件，通知其他用户
      collaborationManager.broadcastProjectUpdate('reorder-fields', { fieldIds });
    } catch (error) {
      console.error('Failed to reorder fields:', error);
      // 保存失败，回滚状态
      set((s) => ({
        currentProject: state.currentProject,
        projects: s.projects.map((p) => (p.id === state.currentProject!.id ? state.currentProject! : p)),
      }));
      try {
        const { notify } = await import('./notify');
        notify.error('字段排序保存失败');
      } catch {}
    }
  },

  toggleFieldVisibility: (fieldId) => {
    // 使用函数式更新确保读取最新状态，避免快速连续操作时的竞态条件
    let updatedVisibleFields: string[] = [];
    let viewId = '';
    let projectId = '';
    let userId: string | undefined;

    set((s) => {
      if (!s.currentProject) return s;

      const currentView = s.currentProject.views.find((v) => v.id === s.currentProject?.currentView);

      if (!currentView) {
        console.error('No current view found.');
        return s;
      }

      const isVisible = currentView.visibleFields.includes(fieldId);
      updatedVisibleFields = isVisible
        ? currentView.visibleFields.filter((id) => id !== fieldId)
        : [...currentView.visibleFields, fieldId];

      viewId = currentView.id;
      projectId = s.currentProject.id;
      userId = s.currentUser?.id;

      const updatedViews = s.currentProject.views.map((view) =>
        view.id === currentView.id ? { ...view, visibleFields: updatedVisibleFields } : view,
      );

      const updatedProject = {
        ...s.currentProject,
        views: updatedViews,
      };

      return {
        currentProject: updatedProject,
        projects: s.projects.map((p) => (p.id === s.currentProjectId ? updatedProject : p)),
      };
    });

    // set() 完成后执行副作用
    if (!viewId || !projectId) return;

    // 异步保存到数据库（使用轻量级 API，只更新视图配置）
    if (userId) {
      viewApi.updateVisibleFields(projectId, viewId, updatedVisibleFields, userId).catch(console.error);
    }

    // 广播视图变更通知其他用户（跨用户 WebSocket）
    collaborationManager.broadcastProjectUpdate('update-view', {
      viewId,
      visibleFields: updatedVisibleFields,
    });
  },

  setFieldsVisibility: (fieldIds) => {
    // 使用函数式更新确保读取最新状态
    let viewId = '';
    let projectId = '';
    let userId: string | undefined;

    set((s) => {
      if (!s.currentProject) return s;

      const currentView = s.currentProject.views.find((v) => v.id === s.currentProject?.currentView);

      if (!currentView) {
        console.error('No current view found.');
        return s;
      }

      viewId = currentView.id;
      projectId = s.currentProject.id;
      userId = s.currentUser?.id;

      const updatedViews = s.currentProject.views.map((view) =>
        view.id === currentView.id ? { ...view, visibleFields: fieldIds } : view,
      );

      const updatedProject = {
        ...s.currentProject,
        views: updatedViews,
      };

      return {
        currentProject: updatedProject,
        projects: s.projects.map((p) => (p.id === s.currentProjectId ? updatedProject : p)),
      };
    });

    // set() 完成后执行副作用
    if (!viewId || !projectId) return;

    // 异步保存到数据库（使用轻量级 API，只更新视图配置）
    if (userId) {
      viewApi.updateVisibleFields(projectId, viewId, fieldIds, userId).catch(console.error);
    }

    // 广播视图变更通知其他用户（跨用户 WebSocket）
    collaborationManager.broadcastProjectUpdate('update-view', {
      viewId,
      visibleFields: fieldIds,
    });
  },

  // 增量更新视图配置（用于接收其他用户的同步消息，不触发广播和API保存）
  applyViewConfigChange: (viewId, config) => {
    set((s) => {
      if (!s.currentProject) return s;

      const updatedViews = s.currentProject.views.map((view) => (view.id === viewId ? { ...view, ...config } : view));

      const updatedProject = {
        ...s.currentProject,
        views: updatedViews,
      };

      return {
        currentProject: updatedProject,
        projects: s.projects.map((p) => (p.id === s.currentProjectId ? updatedProject : p)),
      };
    });
  },

  // 增量更新字段顺序（用于接收其他用户的同步消息，避免全量重载导致闪回）
  applyFieldsReorder: (fieldIds) => {
    set((s) => {
      if (!s.currentProject) return s;

      // 根据 fieldIds 顺序重排字段
      const fieldMap = new Map(s.currentProject.fields.map((f) => [f.id, f]));
      const reorderedFields = fieldIds
        .map((id) => fieldMap.get(id))
        .filter((f): f is FieldDefinition => f !== undefined);

      // 如果有字段未匹配（可能是并发新增），保留在末尾
      const remainingFields = s.currentProject.fields.filter((f) => !fieldIds.includes(f.id));

      const updatedProject = {
        ...s.currentProject,
        fields: [...reorderedFields, ...remainingFields],
      };

      return {
        currentProject: updatedProject,
        projects: s.projects.map((p) => (p.id === s.currentProjectId ? updatedProject : p)),
      };
    });
  },

  // ========== 数据操作 ==========

  updateRowData: async (rowId, fieldId, value) => {
    const state = get();
    if (!state.currentUser || !state.currentProject) {
      return;
    }

    // 保存原值用于失败回滚
    const originalRow = state.currentProject.data.find((r) => r.id === rowId);
    const originalValue = originalRow?.[fieldId];

    // 立即更新本地状态
    set((s) => {
      if (!s.currentProject) return s;

      const updatedData = s.currentProject.data.map((row) => (row.id === rowId ? { ...row, [fieldId]: value } : row));

      const updatedProject = {
        ...s.currentProject,
        data: updatedData,
      };

      return {
        currentProject: updatedProject,
        projects: s.projects.map((p) => (p.id === s.currentProjectId ? updatedProject : p)),
      };
    });

    // 检查网络状态，离线时加入队列
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      const { offlineQueue } = await import('./offlineQueue');
      offlineQueue.enqueue(state.currentProject.id, rowId, fieldId, value);
      try {
        const { notify } = await import('./notify');
        notify.info('离线模式：编辑已保存，将在网络恢复后同步');
      } catch {}
      return;
    }

    // 异步保存到数据库（带重试）
    const maxRetries = 2;
    let lastError: Error | null = null;

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        await cellApi.update(state.currentProject.id, rowId, fieldId, value, state.currentUser.id);

        // 成功：确认乐观更新
        const { optimisticUpdateManager } = await import('./optimisticUpdateManager');
        optimisticUpdateManager.confirmUpdate(rowId, fieldId);

        // 成功：记录到撤销栈（传入当前用户ID）
        cellUndoStack.push(rowId, fieldId, originalValue, value, state.currentUser.id);

        // 成功：广播更新
        collaborationManager.broadcastCellUpdate(rowId, fieldId, value);

        // 单元格编辑不再触发历史快照保存（改用撤销栈）
        return; // 成功退出
      } catch (error: unknown) {
        lastError = error as Error;
        console.error('[Store] cellApi.update 失败', { rowId, fieldId, value, attempt, error });
        const errorMsg = (error as Error)?.message || '';

        // 行不存在时不重试
        if (errorMsg.includes('Foreign key') || errorMsg.includes('not found') || errorMsg.includes('does not exist')) {
          console.debug('Cell update skipped - row may have been deleted:', rowId);
          return;
        }

        // 最后一次重试失败
        if (attempt === maxRetries) {
          console.error(`Failed to update cell after ${maxRetries + 1} attempts:`, error);

          // 回滚本地状态
          set((s) => {
            if (!s.currentProject) return s;
            const rolledBackData = s.currentProject.data.map((row) =>
              row.id === rowId ? { ...row, [fieldId]: originalValue } : row,
            );
            return {
              currentProject: { ...s.currentProject, data: rolledBackData },
              projects: s.projects.map((p) => (p.id === s.currentProjectId ? { ...p, data: rolledBackData } : p)),
            };
          });

          // 提示用户
          try {
            const { notify } = await import('./notify');
            notify.error('单元格保存失败，已恢复原值');
          } catch {}
        } else {
          // 等待后重试
          await new Promise((resolve) => setTimeout(resolve, 500 * (attempt + 1)));
        }
      }
    }
  },

  // 更新单元格 metadata（如 Markdown 高亮）
  updateCellMetadata: async (rowId, fieldId, metadata) => {
    const state = get();
    if (!state.currentUser || !state.currentProject) return;

    // 立即更新本地状态 - 将 highlights 存入 row[${fieldId}__highlights]
    const highlightsKey = `${fieldId}__highlights`;
    const highlightsJson = metadata.highlights ? JSON.stringify(metadata.highlights) : '';

    set((s) => {
      if (!s.currentProject) return s;

      const updatedData = s.currentProject.data.map((row) =>
        row.id === rowId ? { ...row, [highlightsKey]: highlightsJson } : row,
      );

      const updatedProject = {
        ...s.currentProject,
        data: updatedData,
      };

      return {
        currentProject: updatedProject,
        projects: s.projects.map((p) => (p.id === s.currentProjectId ? updatedProject : p)),
      };
    });

    // 异步保存到数据库
    cellApi
      .updateMetadata(state.currentProject.id, rowId, fieldId, metadata, state.currentUser.id)
      .then(() => {
        // 通过 WebSocket 广播 metadata 更新给其他用户
        collaborationManager.broadcastCellUpdate(rowId, highlightsKey, highlightsJson);
      })
      .catch((error) => {
        console.error('Failed to update cell metadata:', error);
      });
  },

  // 批量更新单元格（优化批量操作性能）
  batchUpdateCells: async (updates) => {
    const state = get();
    if (!state.currentUser || !state.currentProject || updates.length === 0) return;

    // 立即更新本地状态
    set((s) => {
      if (!s.currentProject) return s;

      const dataMap = new Map(s.currentProject.data.map((r) => [r.id, { ...r }]));
      for (const update of updates) {
        const row = dataMap.get(update.rowId);
        if (row) {
          row[update.fieldId] = update.value;
        }
      }
      const newData = Array.from(dataMap.values());
      const updatedProject = { ...s.currentProject, data: newData };
      return {
        currentProject: updatedProject,
        projects: s.projects.map((p) => (p.id === s.currentProjectId ? updatedProject : p)),
      };
    });

    // 保存原数据用于失败回滚
    const originalData = [...state.currentProject.data];

    // 异步批量保存到数据库（带失败回滚）
    try {
      await cellApi.batchUpdate(state.currentProject.id, updates, state.currentUser.id);

      // 成功：广播更新
      for (const update of updates) {
        collaborationManager.broadcastCellUpdate(update.rowId, update.fieldId, update.value);
      }
    } catch (error) {
      console.error('Failed to batch update cells:', error);

      // 回滚本地状态
      set((s) => {
        if (!s.currentProject) return s;
        return {
          currentProject: { ...s.currentProject, data: originalData },
          projects: s.projects.map((p) => (p.id === s.currentProjectId ? { ...p, data: originalData } : p)),
        };
      });

      // 提示用户
      try {
        const { notify } = await import('./notify');
        notify.error(`批量更新失败（${updates.length} 个单元格），已恢复原值`);
      } catch {}
    }
  },

  // 局部应用批量单元格变化（避免整页 reload）
  applyCellChanges: (changes) => {
    set((s) => {
      if (!s.currentProject || changes.length === 0) return s;
      const dataMap = new Map(s.currentProject.data.map((r) => [r.id, { ...r }]));
      for (const ch of changes) {
        const row = dataMap.get(ch.rowId);
        if (row) {
          row[ch.fieldId] = ch.value;
        }
      }
      const newData = Array.from(dataMap.values());
      const updatedProject = { ...s.currentProject, data: newData };
      return {
        currentProject: updatedProject,
        projects: s.projects.map((p) => (p.id === s.currentProjectId ? updatedProject : p)),
      };
    });
  },

  // 局部应用删除行（用于 WebSocket 同步）
  applyRowDelete: (rowId) => {
    set((s) => {
      if (!s.currentProject) return s;
      const updatedData = s.currentProject.data.filter((row) => row.id !== rowId);
      const updatedProject = { ...s.currentProject, data: updatedData };
      return {
        currentProject: updatedProject,
        projects: s.projects.map((p) => (p.id === s.currentProjectId ? updatedProject : p)),
        selectedRowId: s.selectedRowId === rowId ? null : s.selectedRowId,
      };
    });
  },

  // 局部应用添加行（用于 WebSocket 同步）
  applyRowAdd: (rowId) => {
    set((s) => {
      if (!s.currentProject) return s;
      // 检查行是否已存在
      if (s.currentProject.data.some((row) => row.id === rowId)) {
        return s;
      }
      // 创建新行，所有字段初始化为空
      const newRow: DataRow = { id: rowId };
      s.currentProject.fields.forEach((field) => {
        newRow[field.id] = '';
      });
      const updatedData = [...s.currentProject.data, newRow];
      const updatedProject = { ...s.currentProject, data: updatedData };
      return {
        currentProject: updatedProject,
        projects: s.projects.map((p) => (p.id === s.currentProjectId ? updatedProject : p)),
      };
    });
  },

  addRow: async () => {
    const state = get();
    if (!state.currentUser || !state.currentProject) return;

    // 只有 owner 可以添加行
    const role = state.getUserRole();
    if (role !== 'owner' && !state.currentUser.isAdmin) {
      const { notify } = await import('./notify');
      notify.warning('只有项目所有者可以添加行');
      return;
    }

    const projectId = state.currentProject.id;
    const userId = state.currentUser.id;
    const fields = state.currentProject.fields;
    const previousData = [...state.currentProject.data];
    const previousPagination = { ...state.rowsPagination };

    const newRow: DataRow = {
      id: `row-${Date.now()}`,
    };

    // 初始化所有字段为空字符串
    fields.forEach((field) => {
      newRow[field.id] = '';
    });

    // 立即更新本地状态（乐观更新）
    set((s) => {
      if (!s.currentProject) return s;

      const updatedProject = {
        ...s.currentProject,
        data: [...s.currentProject.data, newRow],
      };

      return {
        currentProject: updatedProject,
        projects: s.projects.map((p) => (p.id === s.currentProjectId ? updatedProject : p)),
        // P2: 新增行时更新 total
        rowsPagination: { ...s.rowsPagination, total: s.rowsPagination.total + 1 },
      };
    });

    // 通过 WebSocket 广播添加行给其他用户
    collaborationManager.broadcastRowUpdate('add', { rowId: newRow.id });

    // 异步保存到数据库（使用专用 API，更快）
    const cells = fields.map((field) => ({
      fieldId: field.id,
      value: '',
    }));

    try {
      await rowApi.add(projectId, newRow.id, cells, userId);
    } catch (error) {
      console.error('Failed to add row:', error);
      // 回滚本地状态
      set((s) => {
        if (!s.currentProject) return s;
        return {
          currentProject: { ...s.currentProject, data: previousData },
          projects: s.projects.map((p) => (p.id === s.currentProjectId ? { ...p, data: previousData } : p)),
          rowsPagination: previousPagination,
        };
      });
      // 通知用户
      try {
        const { notify } = await import('./notify');
        notify.error('添加行失败，已恢复');
      } catch {}
    }
  },

  // 批量添加多行
  addRows: async (count: number) => {
    const state = get();
    if (!state.currentUser || !state.currentProject) return;
    if (count <= 0 || count > 100) return; // 限制最多一次添加100行

    // 只有 owner 可以添加行
    const role = state.getUserRole();
    if (role !== 'owner' && !state.currentUser.isAdmin) {
      const { notify } = await import('./notify');
      notify.warning('只有项目所有者可以添加行');
      return;
    }

    const projectId = state.currentProject.id;
    const userId = state.currentUser.id;
    const fields = state.currentProject.fields;
    const previousData = [...state.currentProject.data];
    const previousPagination = { ...state.rowsPagination };

    // 创建多个新行
    const newRows: DataRow[] = [];
    for (let i = 0; i < count; i++) {
      const newRow: DataRow = {
        id: `row-${Date.now()}-${i}`,
      };
      fields.forEach((field) => {
        newRow[field.id] = '';
      });
      newRows.push(newRow);
    }

    // 立即更新本地状态（乐观更新）
    set((s) => {
      if (!s.currentProject) return s;

      const updatedProject = {
        ...s.currentProject,
        data: [...s.currentProject.data, ...newRows],
      };

      return {
        currentProject: updatedProject,
        projects: s.projects.map((p) => (p.id === s.currentProjectId ? updatedProject : p)),
        rowsPagination: { ...s.rowsPagination, total: s.rowsPagination.total + count },
      };
    });

    // 通过 WebSocket 广播添加行给其他用户
    newRows.forEach((row) => {
      collaborationManager.broadcastRowUpdate('add', { rowId: row.id });
    });

    // 异步保存到数据库
    try {
      // 并行保存所有行
      await Promise.all(
        newRows.map((newRow) => {
          const cells = fields.map((field) => ({
            fieldId: field.id,
            value: '',
          }));
          return rowApi.add(projectId, newRow.id, cells, userId);
        }),
      );
    } catch (error) {
      console.error('Failed to add rows:', error);
      // 回滚本地状态
      set((s) => {
        if (!s.currentProject) return s;
        return {
          currentProject: { ...s.currentProject, data: previousData },
          projects: s.projects.map((p) => (p.id === s.currentProjectId ? { ...p, data: previousData } : p)),
          rowsPagination: previousPagination,
        };
      });
      try {
        const { notify } = await import('./notify');
        notify.error('批量添加行失败，已恢复');
      } catch {}
    }
  },

  addRowAfter: async (afterRowId) => {
    const state = get();
    if (!state.currentUser || !state.currentProject) return;

    const projectId = state.currentProject.id;
    const userId = state.currentUser.id;
    const fields = state.currentProject.fields;
    const previousData = [...state.currentProject.data];
    const previousPagination = { ...state.rowsPagination };

    // 找到 afterRowId 的位置
    const afterIndex = state.currentProject.data.findIndex((row) => row.id === afterRowId);
    if (afterIndex === -1) {
      console.error('Target row not found:', afterRowId);
      return;
    }

    const newRow: DataRow = {
      id: `row-${Date.now()}`,
    };

    // 初始化所有字段为空字符串
    fields.forEach((field) => {
      newRow[field.id] = '';
    });

    // 立即更新本地状态（乐观更新）- 在目标行后插入
    set((s) => {
      if (!s.currentProject) return s;

      const newData = [...s.currentProject.data];
      newData.splice(afterIndex + 1, 0, newRow);

      const updatedProject = {
        ...s.currentProject,
        data: newData,
      };

      return {
        currentProject: updatedProject,
        projects: s.projects.map((p) => (p.id === s.currentProjectId ? updatedProject : p)),
        rowsPagination: { ...s.rowsPagination, total: s.rowsPagination.total + 1 },
      };
    });

    // 通过 WebSocket 广播添加行给其他用户
    collaborationManager.broadcastRowUpdate('add', { rowId: newRow.id });

    // 异步保存到数据库（传递 afterRowId 指定插入位置）
    const cells = fields.map((field) => ({
      fieldId: field.id,
      value: '',
    }));

    try {
      await rowApi.add(projectId, newRow.id, cells, userId, afterRowId);
    } catch (error) {
      console.error('Failed to add row after:', error);
      // 回滚本地状态
      set((s) => {
        if (!s.currentProject) return s;
        return {
          currentProject: { ...s.currentProject, data: previousData },
          projects: s.projects.map((p) => (p.id === s.currentProjectId ? { ...p, data: previousData } : p)),
          rowsPagination: previousPagination,
        };
      });
      try {
        const { notify } = await import('./notify');
        notify.error('添加行失败，已恢复');
      } catch {}
    }
  },

  deleteRow: async (rowId) => {
    const state = get();
    if (!state.currentUser || !state.currentProject) return;

    // 只有 owner 可以删除行
    const role = state.getUserRole();
    if (role !== 'owner' && !state.currentUser.isAdmin) {
      const { notify } = await import('./notify');
      notify.warning('只有项目所有者可以删除行');
      return;
    }

    const projectId = state.currentProject.id;
    const userId = state.currentUser.id;
    const previousData = [...state.currentProject.data];
    const previousSelectedRowId = state.selectedRowId;
    const previousPagination = { ...state.rowsPagination };

    // 保存被删除行的数据和原始索引用于历史快照
    const rowIndex = state.currentProject.data.findIndex((row) => row.id === rowId);
    const deletedRow = rowIndex >= 0 ? state.currentProject.data[rowIndex] : undefined;

    // 立即更新本地状态（乐观更新）
    set((s) => {
      if (!s.currentProject) return s;

      const updatedData = s.currentProject.data.filter((row) => row.id !== rowId);
      const updatedProject = {
        ...s.currentProject,
        data: updatedData,
      };

      return {
        currentProject: updatedProject,
        projects: s.projects.map((p) => (p.id === s.currentProjectId ? updatedProject : p)),
        selectedRowId: s.selectedRowId === rowId ? null : s.selectedRowId,
        // P2: 删除行时更新 total
        rowsPagination: { ...s.rowsPagination, total: Math.max(0, s.rowsPagination.total - 1) },
      };
    });

    // 通过 WebSocket 广播删除行给其他用户
    collaborationManager.broadcastRowUpdate('delete', { rowId });

    // 异步删除数据库中的行（使用专用 API，更快）
    try {
      await rowApi.delete(projectId, rowId, userId);

      // 保存历史快照（保存被删除的行数据和原始位置）
      if (deletedRow) {
        get()
          .addHistoryEntry('delete_row', `删除行`, {
            rowId,
            rowData: deletedRow,
            rowIndex, // 保存原始索引，用于恢复到原位置
          })
          .catch(console.error);
      }
    } catch (error) {
      console.error('Failed to delete row:', error);
      // 回滚本地状态
      set((s) => {
        if (!s.currentProject) return s;
        return {
          currentProject: { ...s.currentProject, data: previousData },
          projects: s.projects.map((p) => (p.id === s.currentProjectId ? { ...p, data: previousData } : p)),
          selectedRowId: previousSelectedRowId,
          rowsPagination: previousPagination,
        };
      });
      // 通知用户
      try {
        const { notify } = await import('./notify');
        notify.error('删除行失败，已恢复');
      } catch {}
    }
  },

  deleteRows: async (rowIds) => {
    const state = get();
    if (!state.currentUser || !state.currentProject || rowIds.length === 0) return;

    // 只有 owner 可以删除行
    const role = state.getUserRole();
    if (role !== 'owner' && !state.currentUser.isAdmin) {
      const { notify } = await import('./notify');
      notify.warning('只有项目所有者可以删除行');
      return;
    }

    const projectId = state.currentProject.id;
    const userId = state.currentUser.id;
    const previousData = [...state.currentProject.data];
    const previousSelectedRowId = state.selectedRowId;
    const previousPagination = { ...state.rowsPagination };

    // 保存被删除行的数据和原始索引用于历史快照
    const deletedRowsWithIndex = rowIds
      .map((id) => {
        const index = state.currentProject!.data.findIndex((row) => row.id === id);
        return { index, row: index >= 0 ? state.currentProject!.data[index] : undefined };
      })
      .filter((item) => item.row !== undefined) as { index: number; row: (typeof state.currentProject.data)[0] }[];
    const rowIdsSet = new Set(rowIds);

    // 立即更新本地状态（乐观更新）
    set((s) => {
      if (!s.currentProject) return s;

      const updatedData = s.currentProject.data.filter((row) => !rowIdsSet.has(row.id));
      const updatedProject = {
        ...s.currentProject,
        data: updatedData,
      };

      return {
        currentProject: updatedProject,
        projects: s.projects.map((p) => (p.id === s.currentProjectId ? updatedProject : p)),
        selectedRowId: rowIdsSet.has(s.selectedRowId || '') ? null : s.selectedRowId,
        rowsPagination: { ...s.rowsPagination, total: Math.max(0, s.rowsPagination.total - rowIds.length) },
      };
    });

    // 通过 WebSocket 广播删除行给其他用户
    for (const rowId of rowIds) {
      collaborationManager.broadcastRowUpdate('delete', { rowId });
    }

    // 异步删除数据库中的行
    try {
      // 并行删除所有行
      await Promise.all(rowIds.map((rowId) => rowApi.delete(projectId, rowId, userId)));

      // 保存历史快照（保存被删除的行数据和原始位置）
      if (deletedRowsWithIndex.length > 0) {
        get()
          .addHistoryEntry('delete_row', `批量删除 ${deletedRowsWithIndex.length} 行`, {
            rowIds,
            rowsData: deletedRowsWithIndex.map((item) => item.row),
            rowIndices: deletedRowsWithIndex.map((item) => item.index), // 保存原始索引数组
          })
          .catch(console.error);
      }

      // 通知用户
      try {
        const { notify } = await import('./notify');
        notify.success(`已删除 ${rowIds.length} 行`);
      } catch {}
    } catch (error) {
      console.error('Failed to delete rows:', error);
      // 回滚本地状态
      set((s) => {
        if (!s.currentProject) return s;
        return {
          currentProject: { ...s.currentProject, data: previousData },
          projects: s.projects.map((p) => (p.id === s.currentProjectId ? { ...p, data: previousData } : p)),
          selectedRowId: previousSelectedRowId,
          rowsPagination: previousPagination,
        };
      });
      // 通知用户
      try {
        const { notify } = await import('./notify');
        notify.error('删除行失败，已恢复');
      } catch {}
    }
  },

  reorderRows: async (startIndex, endIndex) => {
    const state = get();
    if (!state.currentUser || !state.currentProject) return;

    try {
      const data = [...state.currentProject.data];
      const [removed] = data.splice(startIndex, 1);
      data.splice(endIndex, 0, removed);

      const updatedProject = {
        ...state.currentProject,
        data,
      };

      await projectApi.update(state.currentProject.id, updatedProject, state.currentUser.id);
      await get().reloadCurrentProject();
    } catch (error) {
      console.error('Failed to reorder rows:', error);
    }
  },

  navigateRow: (direction) => {
    set((state) => {
      if (!state.currentProject || state.currentProject.data.length === 0) return state;

      const currentIndex = state.selectedRowId
        ? state.currentProject.data.findIndex((row) => row.id === state.selectedRowId)
        : 0;

      let newIndex = currentIndex;
      if (direction === 'prev') {
        newIndex = currentIndex > 0 ? currentIndex - 1 : state.currentProject.data.length - 1;
      } else {
        newIndex = currentIndex < state.currentProject.data.length - 1 ? currentIndex + 1 : 0;
      }

      return {
        selectedRowId: state.currentProject.data[newIndex].id,
      };
    });
  },

  // ========== 单元格撤销/重做 (支持 10 步) ==========

  undoCellChange: async () => {
    const state = get();
    if (!state.currentUser || !state.currentProject) return false;

    const entry = cellUndoStack.undo(state.currentUser.id);
    if (!entry) return false;

    const { rowId, fieldId, oldValue } = entry;

    // 更新本地状态
    set((s) => {
      if (!s.currentProject) return s;
      const updatedData = s.currentProject.data.map((row) =>
        row.id === rowId ? { ...row, [fieldId]: oldValue } : row,
      );
      return {
        currentProject: { ...s.currentProject, data: updatedData },
        projects: s.projects.map((p) => (p.id === s.currentProjectId ? { ...p, data: updatedData } : p)),
      };
    });

    // 同步到数据库
    try {
      await cellApi.update(state.currentProject.id, rowId, fieldId, oldValue, state.currentUser.id);
      collaborationManager.broadcastCellUpdate(rowId, fieldId, oldValue);
      return true;
    } catch (error) {
      console.error('Failed to sync undo:', error);
      return false;
    }
  },

  redoCellChange: async () => {
    const state = get();
    if (!state.currentUser || !state.currentProject) return false;

    const entry = cellUndoStack.redo(state.currentUser.id);
    if (!entry) return false;

    const { rowId, fieldId, newValue } = entry;

    // 更新本地状态
    set((s) => {
      if (!s.currentProject) return s;
      const updatedData = s.currentProject.data.map((row) =>
        row.id === rowId ? { ...row, [fieldId]: newValue } : row,
      );
      return {
        currentProject: { ...s.currentProject, data: updatedData },
        projects: s.projects.map((p) => (p.id === s.currentProjectId ? { ...p, data: updatedData } : p)),
      };
    });

    // 同步到数据库
    try {
      await cellApi.update(state.currentProject.id, rowId, fieldId, newValue, state.currentUser.id);
      collaborationManager.broadcastCellUpdate(rowId, fieldId, newValue);
      return true;
    } catch (error) {
      console.error('Failed to sync redo:', error);
      return false;
    }
  },

  canUndoCell: () => {
    const state = get();
    if (!state.currentUser) return false;
    return cellUndoStack.canUndo(state.currentUser.id);
  },
  canRedoCell: () => {
    const state = get();
    if (!state.currentUser) return false;
    return cellUndoStack.canRedo(state.currentUser.id);
  },

  // 已弃用：全量加载后不再需要分页
  // 保留空实现以兼容老代码
  loadMoreRows: async () => {
    // 全量加载模式下，此函数不执行任何操作
    return;
  },

  // 已弃用：现在 switchProject 时已全量加载
  // 保留空实现以兼容老代码（导出、可视化等场景的调用）
  loadAllRows: async (_showLoading = true) => {
    // 全量加载模式下，数据在 switchProject 时已加载完毕
    // 此函数不执行任何操作
    return;
  },

  // ========== 导入导出 ==========

  importData: async (data) => {
    const state = get();
    if (!state.currentUser || !state.currentProject) return;

    // 只有 owner 可以导入数据
    const role = state.getUserRole();
    if (role !== 'owner' && !state.currentUser.isAdmin) {
      const { notify } = await import('./notify');
      notify.warning('只有项目所有者可以导入数据');
      return;
    }

    try {
      set({ isGlobalLoading: true });

      await get().addHistoryEntry('batch_update', `导入数据: ${data.rows.length} 行, ${data.fields.length} 列`);

      const updatedViews = state.currentProject.views.map((view) => ({
        ...view,
        visibleFields: data.fields.map((f) => f.id),
      }));

      const updatedProject = {
        ...state.currentProject,
        fields: data.fields,
        data: data.rows,
        views: updatedViews,
      };

      await projectApi.update(state.currentProject.id, updatedProject, state.currentUser.id);

      // 导入完整性校验：验证数据库中的行数是否与导入的数据一致
      const verifyResponse = await fetch(`/api/projects/${state.currentProject.id}/rows?limit=1`, {
        headers: { Authorization: `Bearer ${tokenManager.getAccessToken()}` },
      });

      if (verifyResponse.ok) {
        const { total: dbRowCount } = await verifyResponse.json();
        if (dbRowCount !== data.rows.length) {
          console.error(`数据导入不完整！期望 ${data.rows.length} 行，实际保存 ${dbRowCount} 行`);
          // 显示警告通知
          const { notify } = await import('@/lib/notify');
          notify.error(`数据导入不完整：期望 ${data.rows.length} 行，实际保存 ${dbRowCount} 行。请重试导入。`);
          set({ isGlobalLoading: false });
          return;
        }
      }

      // 导入后直接设置完整数据，避免 reloadCurrentProject 的分页加载问题
      const project = await projectApi.getById(state.currentProject.id, state.currentUser.id);
      project.data = data.rows; // 使用导入的完整数据
      project.fields = data.fields;
      project.views = updatedViews;

      set({
        currentProject: project,
        projects: get().projects.map((p) => (p.id === project.id ? project : p)),
        rowsPagination: {
          nextCursor: null,
          hasMore: false,
          total: data.rows.length,
          isLoadingMore: false,
        },
        isGlobalLoading: false,
      });

      // 显示成功通知
      const { notify } = await import('@/lib/notify');
      notify.success(`成功导入 ${data.rows.length} 行数据`);
    } catch (error) {
      console.error('Failed to import data:', error);
      const { notify } = await import('@/lib/notify');
      notify.error('导入失败，请重试');
      set({ isGlobalLoading: false });
    }
  },

  exportTableData: () => {
    const state = get();
    if (!state.currentProject) {
      return { fields: [], rows: [] };
    }
    return {
      fields: state.currentProject.fields,
      rows: state.currentProject.data,
    };
  },

  // ========== 历史记录（仅用于危险操作）==========
  // 危险操作：删除行、删除字段、导入数据
  // 非危险操作（单元格编辑、字段配置）使用撤销栈，不保存历史快照

  addHistoryEntry: async (actionType, actionLabel, affectedData) => {
    const state = get();
    if (!state.currentUser || !state.currentProject) return;

    // 异步执行，不阻塞主操作
    const saveHistory = async () => {
      try {
        let snapshot: unknown;

        // 根据操作类型决定保存什么数据
        if (affectedData !== undefined) {
          // 精准快照：只保存受影响的数据（删除行/字段时传入）
          snapshot = {
            type: 'affected_data',
            actionType,
            affectedData,
            // 保存字段定义以支持恢复字段结构
            fields: state.currentProject!.fields,
          };
        } else if (actionType === 'batch_update' && actionLabel.includes('导入')) {
          // 导入数据：保存完整快照（无法避免）
          const latestState = get();
          snapshot = {
            type: 'full_snapshot',
            fields: latestState.currentProject?.fields || [],
            data: latestState.currentProject?.data || [],
          };
        } else {
          // 其他情况：只保存字段定义（轻量快照）
          snapshot = {
            type: 'fields_only',
            fields: state.currentProject!.fields,
          };
        }

        // 使用 AbortController 设置超时
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 10000); // 10 秒超时

        try {
          await historyApi.create(state.currentProject!.id, actionType, actionLabel, snapshot, state.currentUser!.id);
          clearTimeout(timeoutId);

          // 重新加载历史记录（静默失败）
          get()
            .loadHistory()
            .catch(() => {});
        } catch (fetchError) {
          clearTimeout(timeoutId);
          throw fetchError;
        }
      } catch (error) {
        console.error('Failed to add history entry:', error);
        // 历史记录保存失败时提示用户（但不阻止主操作）
        try {
          const { notify } = await import('./notify');
          notify.warning('历史快照保存失败，此操作可能无法回滚');
        } catch {}
      }
    };

    // 不等待完成，让主操作继续
    saveHistory();
  },

  getProjectHistory: () => {
    const state = get();
    return state.currentProject?.history || [];
  },

  loadHistory: async () => {
    const state = get();
    if (!state.currentUser || !state.currentProject) return;

    try {
      set((s) => ({
        historyPagination: { ...s.historyPagination, isLoading: true },
      }));

      // 首次加载（第一页）
      const response = await historyApi.getAll(state.currentProject.id, state.currentUser.id);

      set((s) => {
        if (!s.currentProject) return s;

        const updatedProject = {
          ...s.currentProject,
          history: response.items,
        };

        return {
          currentProject: updatedProject,
          projects: s.projects.map((p) => (p.id === s.currentProjectId ? updatedProject : p)),
          historyPagination: {
            currentPage: 1,
            nextCursor: response.nextCursor,
            hasMore: response.hasMore,
            isLoading: false,
            total: response.total ?? s.historyPagination.total, // 首次加载时保存总数
            cursors: ['', ...(response.nextCursor ? [response.nextCursor] : [])],
          },
        };
      });
    } catch (error) {
      console.error('Failed to load history:', error);
      set((s) => ({
        historyPagination: { ...s.historyPagination, isLoading: false },
      }));
    }
  },
  // 上一页（使用已缓存的 cursor）
  loadPrevHistory: async () => {
    const state = get();
    if (!state.currentUser || !state.currentProject) return;
    if (state.historyPagination.isLoading) return;

    const { currentPage, cursors } = state.historyPagination;
    if (currentPage <= 1) return; // 已经是第一页

    const prevPage = currentPage - 1;
    const targetCursor = cursors[prevPage - 1]; // cursor[0] 是第1页的 cursor（空字符串）

    try {
      set((s) => ({
        historyPagination: { ...s.historyPagination, isLoading: true },
      }));

      const response = await historyApi.getAll(
        state.currentProject.id,
        state.currentUser.id,
        targetCursor || undefined,
      );

      set((s) => {
        if (!s.currentProject) return s;

        const updatedProject = {
          ...s.currentProject,
          history: response.items,
        };

        return {
          currentProject: updatedProject,
          projects: s.projects.map((p) => (p.id === s.currentProjectId ? updatedProject : p)),
          historyPagination: {
            ...s.historyPagination,
            currentPage: prevPage,
            nextCursor: response.nextCursor,
            hasMore: response.hasMore,
            isLoading: false,
          },
        };
      });
    } catch (error) {
      console.error('Failed to load prev history:', error);
      set((s) => ({
        historyPagination: { ...s.historyPagination, isLoading: false },
      }));
    }
  },

  // 重命名 loadMoreHistory 为 loadNextHistory 保持一致性
  loadNextHistory: async () => {
    const state = get();
    if (!state.currentUser || !state.currentProject) return;
    if (state.historyPagination.isLoading) return;

    const { currentPage, cursors, hasMore } = state.historyPagination;

    // 计算目标页的 cursor
    const nextPage = currentPage + 1;
    const targetCursor = cursors[currentPage]; // cursor[1] 是第2页的 cursor

    if (!hasMore || !targetCursor) return;

    try {
      set((s) => ({
        historyPagination: { ...s.historyPagination, isLoading: true },
      }));

      const response = await historyApi.getAll(state.currentProject.id, state.currentUser.id, targetCursor);

      set((s) => {
        if (!s.currentProject) return s;

        const updatedProject = {
          ...s.currentProject,
          history: response.items, // 替换为当前页数据，而非追加
        };

        // 更新 cursors 数组：保存下一页的 cursor
        const newCursors = [...s.historyPagination.cursors];
        if (response.nextCursor && !newCursors.includes(response.nextCursor)) {
          newCursors[nextPage] = response.nextCursor;
        }

        return {
          currentProject: updatedProject,
          projects: s.projects.map((p) => (p.id === s.currentProjectId ? updatedProject : p)),
          historyPagination: {
            ...s.historyPagination, // 保留 total
            currentPage: nextPage,
            nextCursor: response.nextCursor,
            hasMore: response.hasMore,
            isLoading: false,
            cursors: newCursors,
          },
        };
      });
    } catch (error) {
      console.error('Failed to load next history:', error);
      set((s) => ({
        historyPagination: { ...s.historyPagination, isLoading: false },
      }));
    }
  },

  rollbackToHistory: async (historyId) => {
    const state = get();
    if (!state.currentUser || !state.currentProject) return;

    try {
      set({ isRollingBack: true, isGlobalLoading: true });

      // 保存回滚前的状态，以便后端持久化失败时恢复
      const beforeRollback = {
        fields: state.currentProject.fields,
        data: [...state.currentProject.data],
        views: state.currentProject.views,
      };

      // A: 按需加载快照 - 先获取完整快照数据
      const entryWithSnapshot = await historyApi.getSnapshot(state.currentProject.id, historyId, state.currentUser.id);

      if (!entryWithSnapshot || !entryWithSnapshot.snapshot) {
        try {
          const { notify } = await import('./notify');
          notify.error('无法回滚到此快照');
        } catch {}
        set({ isRollingBack: false, isGlobalLoading: false });
        return;
      }

      const snapshot = entryWithSnapshot.snapshot;
      const snapshotType = snapshot.type || 'full_snapshot'; // 兼容旧快照

      // 根据快照类型处理
      let updatedFields = state.currentProject.fields;
      let updatedData = [...state.currentProject.data];

      if (snapshotType === 'full_snapshot') {
        // 完整快照：直接恢复
        updatedFields = snapshot.fields || [];
        updatedData = snapshot.data || [];

        // 检查快照是否被截断
        if (snapshot._truncated) {
          try {
            const { notify } = await import('./notify');
            notify.warning(
              `此快照已被截断，仅包含前 ${snapshot.data?.length || 0} 行数据（原始 ${snapshot._originalRowCount} 行）`,
            );
          } catch {}
        }
      } else if (snapshotType === 'affected_data') {
        // 精准快照：恢复被删除的数据
        const { affectedData, actionType } = snapshot;

        if (actionType === 'delete_row' && affectedData?.rowId && affectedData?.rowData) {
          // 恢复单个被删除的行到原始位置
          const existingRow = updatedData.find((r) => r.id === affectedData.rowId);
          if (!existingRow) {
            const insertIndex = affectedData.rowIndex ?? updatedData.length;
            // 确保索引不超出当前数组长度
            const safeIndex = Math.min(insertIndex, updatedData.length);
            updatedData = [...updatedData.slice(0, safeIndex), affectedData.rowData, ...updatedData.slice(safeIndex)];
          }
        } else if (actionType === 'delete_row' && affectedData?.rowIds && affectedData?.rowsData) {
          // 恢复批量删除的行到原始位置
          const existingRowIds = new Set(updatedData.map((r) => r.id));
          const rowIndices: number[] = affectedData.rowIndices || [];

          // 按原始索引从小到大排序，确保插入顺序正确
          const rowsWithIndices = affectedData.rowsData
            .map((row: { id: string }, i: number) => ({ row, index: rowIndices[i] ?? updatedData.length + i }))
            .filter((item: { row: { id: string } }) => !existingRowIds.has(item.row.id))
            .sort((a: { index: number }, b: { index: number }) => a.index - b.index);

          // 按原始索引顺序逐个插入
          // 因为按索引从小到大插入，每插入一个元素后数组长度+1，
          // 所以下一个更大索引的元素的实际插入位置就是它的原始索引值
          for (let i = 0; i < rowsWithIndices.length; i++) {
            const { row, index } = rowsWithIndices[i];
            // 实际插入位置 = 原始索引（因为前面更小索引的元素已经插入，把位置"撑开"了）
            const safeIndex = Math.min(index, updatedData.length);
            updatedData = [...updatedData.slice(0, safeIndex), row, ...updatedData.slice(safeIndex)];
          }
        } else if (actionType === 'delete_field' && affectedData?.field) {
          // 恢复被删除的字段
          const existingField = updatedFields.find((f) => f.id === affectedData.field.id);
          if (!existingField) {
            updatedFields = [...updatedFields, affectedData.field];
          }
          // 恢复列数据
          if (affectedData.columnData && Array.isArray(affectedData.columnData)) {
            updatedData = updatedData.map((row) => {
              const cellData = affectedData.columnData.find((c: { rowId: string }) => c.rowId === row.id);
              if (cellData) {
                return { ...row, [affectedData.field.id]: cellData.value };
              }
              return row;
            });
          }
        } else {
          try {
            const { notify } = await import('./notify');
            notify.error('此快照不支持找回（数据格式不完整）');
          } catch {}
          set({ isRollingBack: false, isGlobalLoading: false });
          return;
        }
      } else if (snapshotType === 'fields_only') {
        // 仅字段定义的快照：无法回滚数据
        try {
          const { notify } = await import('./notify');
          notify.error('此记录仅供查看，不包含可恢复的数据');
        } catch {}
        set({ isRollingBack: false, isGlobalLoading: false });
        return;
      }

      // 判断操作类型：找回 vs 回滚
      const isRecover = snapshotType === 'affected_data';
      const actionWord = isRecover ? '找回' : '回滚';

      // 先保存当前状态（为操作添加历史记录）
      await get().addHistoryEntry('batch_update', `${actionWord}至: ${entryWithSnapshot.actionLabel}`);

      const updatedViews = state.currentProject.views.map((view) => ({
        ...view,
        visibleFields: updatedFields.map((f: { id: string }) => f.id),
      }));

      const updatedProject = {
        ...state.currentProject,
        fields: updatedFields,
        data: updatedData,
        views: updatedViews,
      };
      // 先乐观更新本地状态，确保 UI 立即生效
      set((s) => {
        const next = { ...updatedProject };
        const projects = s.projects.map((p) => (p.id === s.currentProjectId ? next : p));
        // 保留当前选中行，如果快照中依然存在该行；否则切到首行
        const currentSelected = s.selectedRowId;
        const dataArray = next.data || [];
        const existsInSnapshot = currentSelected
          ? dataArray.some((r: { id: string }) => r.id === currentSelected)
          : false;
        const selectedRowId = existsInSnapshot ? currentSelected : dataArray[0]?.id || null;
        return {
          currentProject: next,
          projects,
          selectedRowId,
        };
      });

      // 后端持久化
      try {
        await projectApi.update(state.currentProject.id, updatedProject, state.currentUser.id);
        await get().reloadCurrentProject();

        // 成功提示
        try {
          const { notify } = await import('./notify');
          notify.success(`已成功回滚到版本: ${entryWithSnapshot.actionLabel}`);
          // 广播 UI 事件：关闭历史抽屉
          const { uiBus } = await import('./uiBus');
          uiBus.closeHistoryDrawer();
        } catch {}
      } catch (persistError) {
        console.error('Failed to persist rollback:', persistError);

        // 后端持久化失败，恢复本地状态
        set((s) => {
          if (!s.currentProject) return s;
          const restoredProject = {
            ...s.currentProject,
            fields: beforeRollback.fields,
            data: beforeRollback.data,
            views: beforeRollback.views,
          };
          return {
            currentProject: restoredProject,
            projects: s.projects.map((p) => (p.id === s.currentProjectId ? restoredProject : p)),
          };
        });

        try {
          const { notify } = await import('./notify');
          notify.error('回滚保存失败，已恢复原数据。请稍后重试。');
        } catch {}
      }
    } catch (error) {
      console.error('Failed to rollback:', error);
      try {
        const { notify } = await import('./notify');
        notify.error('回滚失败，请稍后重试');
      } catch {
        // fallback
      }
    } finally {
      set({ isRollingBack: false, isGlobalLoading: false });
    }
  },

  // ========== 成员管理 ==========

  addProjectMember: async (userEmail, role) => {
    const state = get();
    if (!state.currentUser || !state.currentProject) return false;

    try {
      await memberApi.add(state.currentProject.id, userEmail, role, state.currentUser.id);
      await get().reloadCurrentProject();
      return true;
    } catch (error) {
      console.error('Failed to add member:', error);
      return false;
    }
  },

  removeProjectMember: async (memberId) => {
    const state = get();
    if (!state.currentUser || !state.currentProject) return false;

    try {
      await memberApi.remove(state.currentProject.id, memberId, state.currentUser.id);
      await get().reloadCurrentProject();
      return true;
    } catch (error) {
      console.error('Failed to remove member:', error);
      return false;
    }
  },

  updateMemberRole: async (memberId, role) => {
    const state = get();
    if (!state.currentUser || !state.currentProject) return false;

    try {
      await memberApi.updateRole(state.currentProject.id, memberId, role, state.currentUser.id);
      await get().reloadCurrentProject();
      return true;
    } catch (error) {
      console.error('Failed to update member role:', error);
      return false;
    }
  },

  // ========== 单元格锁定 ==========

  loadCellLocks: async () => {
    const state = get();
    if (!state.currentUser || !state.currentProject) return;

    try {
      const locks = await lockApi.getAll(state.currentProject.id, state.currentUser.id);
      set({ cellLocks: locks || [] });
    } catch (error) {
      console.error('Failed to load cell locks:', error);
      set({ cellLocks: [] });
    }
  },

  addCellLock: async (lockType, targetId, reason) => {
    const state = get();
    if (!state.currentUser || !state.currentProject) return false;

    // 生成临时 ID 用于乐观更新
    const tempId = `temp-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const optimisticLock = {
      id: tempId,
      projectId: state.currentProject.id,
      lockType,
      targetId,
      reason,
      createdBy: state.currentUser.id,
      createdByName: state.currentUser.name || state.currentUser.email,
      createdAt: new Date().toISOString(),
    };

    // 立即乐观更新 UI
    set((s) => ({ cellLocks: [...s.cellLocks, optimisticLock] }));

    try {
      const lock = await lockApi.create(state.currentProject.id, lockType, targetId, reason, state.currentUser.id);
      // 用真实数据替换临时数据
      set((s) => ({
        cellLocks: s.cellLocks.map((l) => (l.id === tempId ? lock : l)),
      }));
      // SSE 已通过 projectEventBus 推送 lock-added 事件，无需 WebSocket 重复广播
      return true;
    } catch (error) {
      console.error('Failed to add cell lock:', error);
      // 回滚乐观更新
      set((s) => ({ cellLocks: s.cellLocks.filter((l) => l.id !== tempId) }));
      return false;
    }
  },

  removeCellLock: async (lockId) => {
    const state = get();
    if (!state.currentUser || !state.currentProject) return false;

    // 保存要删除的锁（用于回滚）
    const lockToRemove = state.cellLocks.find((l) => l.id === lockId);

    // 立即乐观更新 UI
    set((s) => ({ cellLocks: s.cellLocks.filter((l) => l.id !== lockId) }));

    try {
      await lockApi.remove(state.currentProject.id, lockId, state.currentUser.id);
      // SSE 已通过 projectEventBus 推送 lock-removed 事件，无需 WebSocket 重复广播
      return true;
    } catch (error) {
      console.error('Failed to remove cell lock:', error);
      // 回滚乐观更新
      if (lockToRemove) {
        set((s) => ({ cellLocks: [...s.cellLocks, lockToRemove] }));
      }
      return false;
    }
  },

  batchAddCellLocks: async (locks, reason) => {
    const state = get();
    if (!state.currentUser || !state.currentProject) return false;

    try {
      const result = await lockApi.batchCreate(state.currentProject.id, locks, reason, state.currentUser.id);
      if (result?.created) {
        set((s) => ({ cellLocks: [...s.cellLocks, ...result.created] }));
        // SSE 已通过 projectEventBus 推送 lock-added 事件，无需 WebSocket 重复广播
      }
      return true;
    } catch (error) {
      console.error('Failed to batch add cell locks:', error);
      return false;
    }
  },

  batchRemoveCellLocks: async (lockIds) => {
    const state = get();
    if (!state.currentUser || !state.currentProject) return false;

    try {
      await lockApi.batchRemove(state.currentProject.id, lockIds, state.currentUser.id);
      set((s) => ({ cellLocks: s.cellLocks.filter((l) => !lockIds.includes(l.id)) }));
      // SSE 已通过 projectEventBus 推送 lock-removed 事件，无需 WebSocket 重复广播
      return true;
    } catch (error) {
      console.error('Failed to batch remove cell locks:', error);
      return false;
    }
  },

  // 实时同步：添加锁定（由 WebSocket 事件触发）
  applyCellLockAdd: (lock) => {
    set((s) => {
      // 避免重复添加
      if (s.cellLocks.some((l) => l.id === lock.id)) return s;
      return { cellLocks: [...s.cellLocks, lock] };
    });
  },

  // 实时同步：删除锁定（由 WebSocket 事件触发）
  applyCellLockRemove: (lockId) => {
    set((s) => ({ cellLocks: s.cellLocks.filter((l) => l.id !== lockId) }));
  },

  // ========== 权限判断辅助 ==========

  // 判断用户是否可以编辑单元格
  canEditCell: (rowId, fieldId) => {
    const state = get();
    if (!state.currentUser || !state.currentProject) return false;

    const role = get().getUserRole() || 'viewer';

    // Viewer 无法编辑任何单元格
    if (role === 'viewer') return false;

    // 检查锁定状态 - 如果单元格被锁定
    if (get().isCellLocked(rowId, fieldId)) {
      // 如果是自己锁定的，可以编辑
      if (get().isLockedByMe(rowId, fieldId)) return true;
      // 否则不能编辑（即使是 owner 也要尊重其他人的锁定）
      return false;
    }

    // Admin、Owner、Editor 都可以编辑未锁定的单元格
    return role === 'owner' || role === 'editor' || state.currentUser.isAdmin === true;
  },

  // 判断单元格是否被锁定
  isCellLocked: (rowId, fieldId) => {
    const state = get();
    return state.cellLocks.some((lock) => {
      switch (lock.lockType) {
        case 'row':
          return lock.targetId === rowId;
        case 'column':
          return lock.targetId === fieldId;
        case 'cell':
          return lock.targetId === `${rowId}:${fieldId}`;
        default:
          return false;
      }
    });
  },

  // 判断单元格是否由当前用户锁定
  isLockedByMe: (rowId, fieldId) => {
    const state = get();
    if (!state.currentUser) return false;

    return state.cellLocks.some((lock) => {
      // 必须是当前用户创建的锁
      if (lock.createdBy !== state.currentUser?.id) return false;

      switch (lock.lockType) {
        case 'row':
          return lock.targetId === rowId;
        case 'column':
          return lock.targetId === fieldId;
        case 'cell':
          return lock.targetId === `${rowId}:${fieldId}`;
        default:
          return false;
      }
    });
  },

  // 判断当前用户是否为 Owner（包括 Admin）
  isOwner: () => {
    const state = get();
    if (!state.currentUser || !state.currentProject) return false;

    // 系统 Admin 视为 Owner
    if (state.currentUser.isAdmin) return true;

    // 项目创建者
    if (state.currentProject.owner === state.currentUser.id) return true;

    // 检查成员角色
    const member = state.currentProject.members?.find((m) => m.userId === state.currentUser?.id);
    return member?.role === 'owner';
  },

  // 获取当前用户在当前项目的角色
  getUserRole: () => {
    const state = get();
    if (!state.currentUser || !state.currentProject) return null;

    // 系统 Admin
    if (state.currentUser.isAdmin) return 'owner';

    // 项目创建者
    if (state.currentProject.owner === state.currentUser.id) return 'owner';

    // 从成员列表中获取角色
    const member = state.currentProject.members?.find((m) => m.userId === state.currentUser?.id);
    return (member?.role as 'owner' | 'editor' | 'viewer') || null;
  },

  // 判断当前用户是否为只读用户（viewer）
  isViewer: () => {
    return get().getUserRole() === 'viewer';
  },

  // 筛选状态
  setFilterState: (projectId, filters) => {
    set((state) => {
      const newState = {
        ...state.filterState,
        [projectId]: filters,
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
}));

// 向后兼容
export const useAppStoreWithBuilder = useAppStore;
