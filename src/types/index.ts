// 字段类型分类：
// 1. 展示类：text、url、image、video、iframe
// 2. 输入类：markdown、json、single-select、multi-select、number
export type FieldType =
  // 展示类组件
  | 'text'
  | 'url'
  | 'image'
  | 'video'
  | 'iframe'
  // 输入类组件
  | 'markdown'
  | 'json'
  | 'single-select'
  | 'multi-select'
  | 'number'
  | 'assignee';

export type ComponentType =
  | 'input'
  | 'textarea'
  | 'markdown-editor'
  | 'image-viewer'
  | 'video-player'
  | 'iframe-embed'
  | 'select'
  | 'multi-select'
  | 'number-input'
  | 'json-editor'
  | 'assignee-select';

export interface FieldDefinition {
  id: string;
  name: string;
  key?: string;  // 字段key，用于API/导出，只能包含字母、数字、下划线
  type: FieldType;
  componentType: ComponentType;
  width?: number;  // 列宽（像素），默认200
  isPinned?: boolean;
  config?: {
    tool?: string;
    reasoningEffort?: 'Low' | 'Mid' | 'High';
    aiCitations?: boolean;
    prompt?: string;
    options?: string[];
  };
  layout?: {
    x: number;
    y: number;
    w: number;
    h: number;
  };
}

export interface DataRow {
  id: string;
  [key: string]: unknown;
}

export interface ViewConfig {
  id: string;
  name: string;
  icon?: string;
  visibleFields: string[];
  sortBy?: string;
  filterBy?: Record<string, unknown>;
}

export type ViewMode = 'build' | 'review' | 'visualize';

export interface User {
  id: string;
  email: string;
  name: string;
  avatar?: string;
  password?: string;
}

export interface RegisteredUser {
  id: string;
  email: string;
  name: string;
  password: string;
  avatar?: string;
  createdAt: string;
}

export interface ProjectMember {
  userId: string;
  role: 'owner' | 'editor' | 'viewer';
  joinedAt: string;
  userName?: string;
  userEmail?: string;
  avatar?: string;
}

export interface ActiveUser {
  userId: string;
  userName: string;
  userAvatar?: string;
  lastActive: number;
  currentCell?: {
    rowId: string;
    fieldId: string;
  };
}

// 历史记录操作类型
export type HistoryActionType = 
  | 'import_data'
  | 'add_field'
  | 'delete_field'
  | 'update_field'
  | 'add_row'
  | 'delete_row'
  | 'update_cell'
  | 'reorder_fields'
  | 'reorder_rows'
  | 'batch_update';

// 历史记录条目
export interface HistoryEntry {
  id: string;
  timestamp: string;
  actionType: HistoryActionType;
  actionLabel: string;
  userId: string;
  userName: string;
  // 快照：保存当时的完整数据状态
  snapshot: {
    fields: FieldDefinition[];
    data: DataRow[];
  };
}

export interface Project {
  id: string;
  name: string;
  fields: FieldDefinition[];
  data: DataRow[];
  views: ViewConfig[];
  currentView: string;
  owner?: string;
  members?: ProjectMember[];
  isCollaborative?: boolean;
  // 新增：历史记录
  history?: HistoryEntry[];
}
