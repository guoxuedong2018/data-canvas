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

// ============= 字段工具类型 =============

// 工具类型：用户输入、AI模型、Python外部服务
export type FieldToolType = 'user-input' | 'ai-model' | 'python';

// AI 模型配置
export interface AIModelConfig {
  model: 'deepseek-chat' | 'deepseek-coder' | 'gpt-4' | 'gpt-3.5-turbo';
  systemPrompt: string;           // 系统提示词
  userPromptTemplate: string;     // 用户提示词模板，支持 {{字段名}} 变量引用
  temperature?: number;           // 温度 0-2，默认 1
  maxTokens?: number;             // 最大 token 数，默认 2048
}

// Python 外部服务配置（调用外部 API）
export interface PythonServiceConfig {
  endpoint: string;               // 外部服务 URL
  method?: 'GET' | 'POST';        // HTTP 方法，默认 POST
  headers?: Record<string, string>; // 自定义请求头
  inputMapping: string;           // 输入映射模板 (JSON)，支持 {{字段名}} 变量
  outputPath?: string;            // 响应中提取结果的 JSON 路径，如 "data.result"
  timeout?: number;               // 超时时间(秒)，默认 30
}

// Python 代码执行配置（在线编辑器）
export interface PythonCodeConfig {
  code: string;                   // Python 代码，必须定义 main(input: Dict) -> Dict 函数
  inputVariables: Array<{         // 输入变量配置
    name: string;                 // 变量名（在代码中通过 input.get("name") 获取）
    fieldId: string;              // 映射的字段ID
  }>;
  timeout?: number;               // 超时时间(秒)，默认 30
}

// 执行任务状态
export interface ExecutionTask {
  id: string;
  fieldId: string;
  projectId: string;
  tool: FieldToolType;
  status: 'pending' | 'running' | 'completed' | 'failed' | 'cancelled';
  totalRows: number;
  completedRows: number;
  failedRows: number;
  startTime: string;
  endTime?: string;
  errors?: Array<{ rowId: string; error: string }>;
}

// 单行执行结果
export interface ExecutionResult {
  rowId: string;
  success: boolean;
  output?: string;
  error?: string;
  duration?: number;  // 执行耗时(ms)
}

export interface FieldDefinition {
  id: string;
  name: string;
  key?: string;  // 字段key，用于API/导出，只能包含字母、数字、下划线
  type: FieldType;
  componentType: ComponentType;
  width?: number;  // 列宽（像素），默认200
  isPinned?: boolean;
  config?: {
    // 工具类型：用户输入（默认）、AI模型、Python代码执行
    tool?: FieldToolType;
    // AI 模型配置
    aiConfig?: AIModelConfig;
    // Python 代码执行配置
    pythonConfig?: PythonCodeConfig;
    // 旧字段（兼容）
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

// 历史记录快照摘要（列表查询时返回）
export interface HistorySnapshotSummary {
  fieldsCount: number;
  rowsCount: number;
  truncated?: boolean;
}

// 历史记录快照（按需加载时返回）
export interface HistorySnapshot {
  fields: FieldDefinition[];
  data: DataRow[];
  _truncated?: boolean;
  _originalRowCount?: number;
}

// 历史记录条目
export interface HistoryEntry {
  id: string;
  timestamp: string;
  actionType: HistoryActionType;
  actionLabel: string;
  userId: string;
  userName: string;
  // 列表查询时只有摘要
  snapshotSummary?: HistorySnapshotSummary;
  // 按需加载时有完整快照
  snapshot?: HistorySnapshot;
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
