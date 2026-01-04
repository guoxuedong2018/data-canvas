/**
 * 布局生成器相关类型定义
 * 用于 Review 模块的布局自动生成功能
 */

// ============================================================================
// 字段分类
// ============================================================================

/** 字段分类类型 */
export type FieldCategory = 
  | 'business-primary'   // 业务主要字段（如问题、上下文）
  | 'business-secondary' // 业务次要字段（如 ID、标签）
  | 'model'              // 模型回复字段
  | 'model-meta'         // 模型附属信息（如链接、元数据）
  | 'annotation'         // 标注字段（如评分、偏好）
  | 'uncategorized';     // 未分类

/** 布局模式 */
export type LayoutMode = 
  | 'three-column'           // 三栏布局：模型左+标注右
  | 'three-column-vertical'  // 三栏布局：模型上+标注下
  | 'two-column' 
  | 'single-column';

/** 布局模式配置 */
export interface LayoutModeConfig {
  id: LayoutMode;
  name: string;
  description: string;
  enabled: boolean;
  /** 是否需要模型字段聚合（决定是否显示 Step 引导） */
  requiresModelGrouping: boolean;
  /** 模型字段选择提示 */
  modelFieldHint?: string;
}

/** 可用的布局模式列表 */
export const LAYOUT_MODES: LayoutModeConfig[] = [
  { 
    id: 'three-column', 
    name: '模型评测|模型标注 左右布局', 
    description: '模型字段左侧，标注字段右侧纵向堆叠', 
    enabled: true,
    requiresModelGrouping: true,
    modelFieldHint: '可选择 1 到多个模型回复字段，每个模型将生成独立的聚合卡片',
  },
  { 
    id: 'three-column-vertical', 
    name: '模型评测|模型标注 上下布局', 
    description: '模型内容顶部，标注纵向排，模型附属在底部', 
    enabled: true,
    requiresModelGrouping: true,
    modelFieldHint: '可选择 1 到多个模型回复字段，每个模型将生成独立的聚合卡片',
  }
];

// ============================================================================
// 布局生成器源字段
// ============================================================================

/** 布局生成器使用的源字段结构（来自 Build 模块的字段定义） */
export interface LayoutSourceField {
  id: string;
  name: string;
  type: string;
  category?: FieldCategory;
}

// ============================================================================
// 模型分组
// ============================================================================

/** 模型分组（模型字段 + 关联的标注字段 + 附属信息字段） */
export interface ModelGroup {
  prefix: string;                    // 模型前缀（如 "True", "GPT4"）
  modelFields: LayoutSourceField[];  // 模型回复字段（同一前缀可能有多个）
  metaFields: LayoutSourceField[];   // 模型附属信息字段（如链接）
  annotationFields: LayoutSourceField[]; // 关联的标注字段
}

// ============================================================================
// 容器布局导出
// ============================================================================

/** 容器内字段布局 */
export interface ContainerFieldLayout {
  fieldId: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

/** 子容器布局（用于嵌套容器） */
export interface ChildContainerLayout {
  containerId: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

/** 导出的容器配置 */
export interface ExportContainer {
  id: string;
  name: string;
  layout: { x: number; y: number; w: number; h: number };
  fieldIds: string[];
  fieldLayouts?: ContainerFieldLayout[];
  scrollDirection?: 'vertical' | 'horizontal' | 'both' | 'none';
  innerLayout?: 'row' | 'column' | 'grid';
  style?: {
    padding?: number;
    gap?: number;
    borderRadius?: number;
    backgroundColor?: string;
    borderColor?: string;
  };
  // 嵌套容器支持
  parentContainerId?: string;       // 父容器 ID
  childContainerIds?: string[];     // 子容器 ID 列表
  childContainerLayouts?: ChildContainerLayout[]; // 子容器布局
}

/** 导出的字段配置 */
export interface ExportField {
  id: string;
  name: string;
  type: string;
  componentType?: string;
  config?: Record<string, unknown>;
}

/** Canvas 布局导出格式（兼容 CanvasView.importLayoutData） */
export interface CanvasLayoutExport {
  fields: ExportField[];
  layout: Record<string, { x: number; y: number; w: number; h: number }>;
  containers: ExportContainer[];
  exportedAt: string;
  meta?: {
    version: string;
    layoutMode: LayoutMode;
    fieldCategoryMap: Record<string, FieldCategory>;
  };
}

// ============================================================================
// 字段分类映射
// ============================================================================

/** 字段分类映射（字段ID → 分类） */
export type FieldCategoryMap = Record<string, FieldCategory>;

/** 布局生成器配置 */
export interface LayoutGeneratorConfig {
  layoutMode: LayoutMode;
  fieldCategoryMap: FieldCategoryMap;
}
