// 字段类型分类：
// 1. 展示类：text、url、image、images、video、audio、iframe、html
// 2. 输入类：markdown、json、single-select、multi-select、number、attachment
export type FieldType =
  // 展示类组件
  | 'text'
  | 'url'
  | 'image'
  | 'images'   // 多图展示
  | 'video'
  | 'audio'    // 音频播放器
  | 'iframe'
  | 'html'     // HTML 源码渲染（srcdoc iframe 沙箱，支持 AI 生成富文本卡片）
  // 输入类组件
  | 'markdown'
  | 'json'
  | 'single-select'
  | 'multi-select'
  | 'number'
  | 'attachment'  // 文件附件（上传+预览，本地磁盘存储）
  | 'assignee'
  | 'button';     // 按钮：触发工作流执行（异步队列）

export type ComponentType =
  | 'input'
  | 'textarea'
  | 'markdown-editor'
  | 'image-viewer'
  | 'image-gallery'   // 多图展示
  | 'video-player'
  | 'audio-player'    // 音频播放器（带波形图）
  | 'iframe-embed'
  | 'html-viewer'  // HTML 源码渲染器（srcdoc iframe）
  | 'select'
  | 'multi-select'
  | 'number-input'
  | 'json-editor'
  | 'attachment-uploader'  // 文件附件上传器
  | 'assignee-select'
  | 'button-trigger';      // 按钮：触发工作流执行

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

// ============= 工作流（按钮触发的异步 Python 执行）=============

// 按钮状态：idle（默认）/ queued（已入队）/ running（执行中）/ success / failed
export type ButtonCellStatus = 'idle' | 'queued' | 'running' | 'success' | 'failed';

export interface WorkflowInputVariable {
  name: string;       // 变量名（代码中通过 input.get("name") 获取）
  fieldId?: string;   // 映射的源字段 ID
}

export interface WorkflowOutputVariable {
  name: string;       // 输出 key（Python 返回值 outputs 的 key）
  fieldId?: string;   // 目标字段 ID
}

export interface WorkflowConfig {
  code: string;                            // Python 代码，定义 main(input) -> {"outputs": {...}}
  nodeChain?: string[];                    // [] 或 ["main"] = 单函数模式
  inputVariables: WorkflowInputVariable[];
  outputVariables: WorkflowOutputVariable[];
  timeout?: number;                        // 单次执行超时（秒），默认 120
}

export interface Workflow {
  id: string;
  projectId: string;
  name: string;
  description?: string;
  config: WorkflowConfig;
  status: 'draft' | 'published';
  version: number;
  createdBy: string;
  updatedBy?: string;
  createdAt: string;
  updatedAt: string;
}

// 按钮字段配置（存储在 FieldDefinition.config.buttonConfig）
export interface ButtonFieldConfig {
  workflowId: string;
  buttonLabel?: string;   // 按钮文案，默认 "运行"
  inputMapping: Array<{ variableName: string; fieldId: string }>;
  outputMapping: Array<{ variableName: string; fieldId: string }>;
}

// 单行执行入队结果（异步 Job Queue）
export interface WorkflowJobAccepted {
  accepted: true;
  jobId: string;
}

// 工作流批次进度
export interface WorkflowBatch {
  batchId: string;
  workflowId: string;
  buttonFieldId: string;
  triggeredBy: string | null;
  startedAt: number;       // ms
  total: number;
  completed: number;       // success + failed + cancelled
  failed: number;
  running: number;
  // 'running' 正常执行中 / 'cancelling' 已发起取消但仍有 running job 未返回
  phase: 'running' | 'cancelling';
  // 运行时去重集（仅本地 store 使用）：防止重复事件导致计数膨胀
  finishedRowIds?: Set<string>;
  startedRowIds?: Set<string>;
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
    // 按钮字段配置（触发工作流）
    buttonConfig?: ButtonFieldConfig;
    // 旧字段（兼容）
    reasoningEffort?: 'Low' | 'Mid' | 'High';
    aiCitations?: boolean;
    prompt?: string;
    options?: string[];
    // 字段填写说明（在 Review 模式显示）
    description?: string;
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
  isAdmin?: boolean;
}

export interface RegisteredUser {
  id: string;
  email: string;
  name: string;
  password: string;
  avatar?: string;
  createdAt: string;
  isAdmin?: boolean;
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
  | 'batch_update'
  | 'lock_added'      // 新增：锁定操作
  | 'lock_removed';   // 新增：解锁操作

// 历史记录快照类型
export type SnapshotType = 'full_snapshot' | 'affected_data' | 'fields_only';

// 历史记录快照摘要（列表查询时返回）
export interface HistorySnapshotSummary {
  type?: SnapshotType;
  fieldsCount: number;
  rowsCount: number;
  truncated?: boolean;
  // affected_data 类型的摘要
  affectedType?: 'row' | 'field';
  affectedId?: string;
  affectedName?: string;
}

// 历史记录快照（按需加载时返回）
export interface HistorySnapshot {
  type?: SnapshotType;
  // full_snapshot 类型
  fields?: FieldDefinition[];
  data?: DataRow[];
  // affected_data 类型
  actionType?: HistoryActionType;
  affectedData?: {
    rowId?: string;
    rowData?: Record<string, unknown>;
    field?: FieldDefinition;
    columnData?: { rowId: string; value: unknown }[];
  };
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

// 强制布局数据结构
export interface EnforcedLayoutData {
  layout: Record<string, { x: number; y: number; w: number; h: number }>;
  containers: CanvasContainer[];
  fields: Array<{
    id: string;
    name: string;
    type: string;
    componentType: string;
    options?: string[];
    config?: Record<string, unknown>;
  }>;
  updatedAt: string;
  updatedBy: string;
  updatedByName: string;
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
  createdAt?: string;
  // 新增：历史记录
  history?: HistoryEntry[];
  // 新增：Review 画布布局容器
  canvasContainers?: CanvasContainer[];
  // 新增：单元格锁定
  cellLocks?: CellLock[];
  // 新增：强制布局（Owner 设置，所有成员强制应用）
  enforcedLayout?: EnforcedLayoutData | null;
  enforcedLayoutEnabled?: boolean;
  // 新增：项目状态生命周期 active（进行中）/ completed（已完成）
  status?: 'active' | 'completed';
  completedAt?: string;
  completedBy?: string;
}

// ============= 单元格锁定 =============

// 锁定类型
export type LockType = 'row' | 'column' | 'cell';

// 锁定记录
export interface CellLock {
  id: string;
  projectId: string;
  lockType: LockType;
  targetId: string;           // rowId | fieldId | "rowId:fieldId"
  createdBy: string;          // 创建者用户ID
  createdByName?: string;     // 用于前端显示
  createdAt: string;
  reason?: string;            // 锁定原因
  batchId?: string;           // 批次ID（同一次批量锁定共享）
}

// 批量锁定请求
export interface BatchLockRequest {
  locks: Array<{
    lockType: LockType;
    targetId: string;
  }>;
  reason?: string;
}

// ============= Review 画布布局容器 =============

export type ContainerScrollDirection = 'horizontal' | 'vertical' | 'both' | 'none';

// 容器内字段的布局信息
export interface ContainerFieldLayout {
  fieldId: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

// 子容器的布局信息（用于嵌套）
export interface ChildContainerLayout {
  containerId: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface CanvasContainer {
  id: string;
  name: string;
  // 容器在画布上的位置和大小
  layout: {
    x: number;
    y: number;
    w: number;
    h: number;
  };
  // 容器内的字段ID列表（按顺序排列）
  fieldIds: string[];
  // 容器内字段的布局（支持自由拖拽）
  fieldLayouts?: ContainerFieldLayout[];
  // 子容器ID列表（支持嵌套）
  childContainerIds?: string[];
  // 子容器的布局
  childContainerLayouts?: ChildContainerLayout[];
  // 父容器ID（用于嵌套关系）
  parentContainerId?: string;
  // 滚动方向配置
  scrollDirection: ContainerScrollDirection;
  // 容器内字段的排列方式
  innerLayout?: 'row' | 'column' | 'grid';
  // 子容器同步滚动（鼠标滚轮联动）
  syncChildScroll?: boolean;
  // 容器样式配置
  style?: {
    backgroundColor?: string;
    borderColor?: string;
    borderRadius?: number;
    padding?: number;
    gap?: number;
  };
}
