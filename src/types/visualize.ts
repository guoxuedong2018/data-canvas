/**
 * Visualize 模块类型定义
 * BI 分析看板 + AI 评测报告
 */

// ============= Widget 类型 =============

export type WidgetType = 'kpi' | 'bar' | 'line' | 'pie' | 'table' | 'comparison-table' | 'aggregation-table' | 'container';

export type AggregationType = 'count' | 'sum' | 'avg' | 'min' | 'max' | 'distinct';

export type FilterOperator = 
  | 'eq' | 'ne' | 'gt' | 'lt' | 'gte' | 'lte' 
  | 'contains' | 'not_contains'
  | 'is_empty' | 'is_not_empty'           // 为空/不为空
  | 'array_count_eq' | 'array_count_gt' | 'array_count_lt' | 'array_count_gte' | 'array_count_lte';  // 选项个数筛选

// ============= 聚合规则类型 =============

/** 聚合规则匹配类型 */
export type AggregationRuleType = 
  | 'exact'        // 精确匹配（值在列表中）
  | 'prefix'       // 前缀匹配
  | 'suffix'       // 后缀匹配
  | 'contains'     // 包含关键词（支持多个，用|分隔）
  | 'regex'        // 正则表达式
  | 'range'        // 数值范围
  | 'auto-prefix'; // 自动前缀聚合（根据分隔符自动分组）

/** 聚合规则定义 */
export interface AggregationRule {
  /** 聚合后的显示标签 */
  label: string;
  /** 规则类型 */
  type: AggregationRuleType;
  /** 精确匹配的值列表 (type=exact) */
  values?: string[];
  /** 匹配模式 (type=prefix/suffix/contains/regex) */
  pattern?: string;
  /** 数值范围 (type=range) */
  range?: { min?: number; max?: number };
  /** 是否区分大小写，默认 false */
  caseSensitive?: boolean;
  /** 优先级，数字越小越优先，默认 100 */
  priority?: number;
  /** 自动前缀分隔符 (type=auto-prefix)，默认 "-" */
  delimiter?: string;
}

// Widget 过滤条件
export interface WidgetFilter {
  id: string;
  fieldId: string;
  operator: FilterOperator;
  value: unknown;
  logic?: 'and' | 'or'; // 与前一个条件的逻辑关系
}

// Widget 配置
export interface WidgetConfig {
  // 数据源配置
  fieldId: string;                // 要统计的字段
  groupByFieldId?: string;        // 分组字段 (图表用)
  aggregation: AggregationType;   // 聚合方式
  
  // 可选过滤
  filters?: WidgetFilter[];
  
  // 显示配置
  showLegend?: boolean;           // 显示图例
  showLabel?: boolean;            // 显示数据标签
  colorScheme?: string;           // 颜色方案
  
  // KPI 特有配置
  prefix?: string;                // 前缀 (如 ¥)
  suffix?: string;                // 后缀 (如 %)
  compareFieldId?: string;        // 对比字段
  
  // 表格特有配置
  tableColumns?: string[];        // 显示的列
  pageSize?: number;              // 每页行数
  
  // ============= 多列对比表配置 (comparison-table) =============
  comparisonColumns?: Array<{     // 对比列配置
    fieldId: string;              // 字段ID
    label?: string;               // 自定义列名
    showPercentage?: boolean;     // 是否显示占比
  }>;
  /** 差值计算参照列字段ID */
  comparisonReferenceColumnId?: string;
  /** 是否显示差值列 */
  showComparisonDiff?: boolean;
  /** 是否显示行平均值 */
  showRowAverage?: boolean;
  
  // ============= 自定义聚合表配置 (aggregation-table) =============
  aggregationColumns?: Array<{    // 聚合对比列
    fieldId: string;              // 字段ID
    label?: string;               // 自定义列名
    showPercentage?: boolean;     // 是否显示占比
  }>;
  /** 差值计算参照列字段ID */
  aggregationReferenceColumnId?: string;
  /** 是否显示差值列 */
  showAggregationDiff?: boolean;
  /** 自动前缀聚合配置 */
  autoAggregation?: {
    enabled: boolean;             // 是否启用自动聚合
    delimiter: string;            // 分隔符，默认 "-"
    sourceFieldId?: string;       // 来源字段（默认使用 aggregationSourceFieldId）
  };
  /** @deprecated 使用 aggregationRulesV2 替代 */
  aggregationRules?: Array<{      // 行聚合规则（旧格式，兼容）
    label: string;                // 聚合后的标签名（如"高分"）
    values: string[];             // 需要聚合的值（如["3", "2"]）
  }>;
  aggregationRulesV2?: AggregationRule[];  // 行聚合规则（新格式，支持多种匹配方式）
  aggregationSourceFieldId?: string; // 聚合来源字段ID（行维度）
  showAggregationSummary?: boolean;  // 是否显示汇总统计行
  /** 是否显示未去重的合计行（默认不显示，只显示有效总计） */
  showRawSumRow?: boolean;
  /** 聚合表展示模式：table=表格（默认）, stacked-bar=堆叠百分比柱状图 */
  aggregationDisplayMode?: 'table' | 'stacked-bar';
  summaryMetrics?: Array<{        // 汇总指标配置
    label: string;                // 指标名称（如"3分+2分比例"）
    type: 'sum' | 'percentage';   // 指标类型
    includeValues?: string[];     // 包含的值（用于计算比例）
  }>;
  
  // ============= 容器配置 (type='container' 时使用) =============
  /** 所属容器 ID（被容器包含时设置） */
  containerId?: string;
  /** 容器级筛选条件（容器内 Widget 会继承这些筛选） */
  containerFilters?: WidgetFilter[];
  /** 容器是否折叠 */
  containerCollapsed?: boolean;
  /** 容器包含的 Widget ID 列表 */
  containerWidgetIds?: string[];
}

// Widget 定义
export interface Widget {
  id: string;
  type: WidgetType;
  title: string;
  config: WidgetConfig;
}

// 布局项 (react-grid-layout)
export interface LayoutItem {
  i: string;      // Widget ID
  x: number;
  y: number;
  w: number;
  h: number;
  minW?: number;
  minH?: number;
}

// ============= Dashboard 配置 =============

// Tab 类型
export type DashboardTabType = 'business' | 'personnel';

export interface DashboardTab {
  id: DashboardTabType;
  label: string;
  widgets: Widget[];
  layout: LayoutItem[];
  globalFilters?: WidgetFilter[];
}

// 单个 Tab 的配置 (用于组件内部)
export interface DashboardConfig {
  widgets: Widget[];
  layout: LayoutItem[];
  globalFilters?: WidgetFilter[];
}

// 完整的多 Tab 看板配置 (用于存储)
export interface MultiTabDashboardConfig {
  activeTab: DashboardTabType;
  tabs: DashboardTab[];
}

// ============= 聚合结果 =============

export interface AggregatedValue {
  label: string;
  value: number;
  color?: string;
}

export interface AggregatedData {
  total: number;
  values: AggregatedValue[];
}

// ============= AI 报告配置 (Phase 2) =============

export type AIProvider = 'openai' | 'anthropic' | 'azure' | 'custom';

export interface AIReportConfig {
  // LLM 配置
  provider: AIProvider;
  apiKey: string;
  model: string;
  baseUrl?: string;
  
  // 提示词模板
  promptTemplate: string;
  
  // 报告配置
  outputFormat: 'markdown' | 'html';
}

export interface GeneratedReport {
  id: string;
  generatedAt: string;
  content: string;
  metrics: Record<string, unknown>;
}

// ============= 默认值 =============

/** 当前应用版本 */
export const APP_VERSION = '1.0.0';

/** 模板格式版本 */
export const TEMPLATE_VERSION = '1.0.0';

export const DEFAULT_WIDGET_CONFIG: WidgetConfig = {
  fieldId: '',
  aggregation: 'count',
  showLegend: true,
  showLabel: true,
};

// Tab 默认配置
export const DEFAULT_TABS: DashboardTab[] = [
  { id: 'business', label: '业务分析', widgets: [], layout: [] },
  { id: 'personnel', label: '人员分析', widgets: [], layout: [] },
];

export const DEFAULT_MULTI_TAB_CONFIG: MultiTabDashboardConfig = {
  activeTab: 'business',
  tabs: DEFAULT_TABS,
};

export const DEFAULT_LAYOUT_SIZE: Record<WidgetType, { w: number; h: number; minW: number; minH: number }> = {
  kpi: { w: 3, h: 2, minW: 2, minH: 2 },
  bar: { w: 6, h: 4, minW: 3, minH: 3 },
  line: { w: 6, h: 4, minW: 3, minH: 3 },
  pie: { w: 4, h: 4, minW: 3, minH: 3 },
  table: { w: 6, h: 5, minW: 3, minH: 3 },
  'comparison-table': { w: 6, h: 5, minW: 3, minH: 3 },
  'aggregation-table': { w: 6, h: 5, minW: 3, minH: 3 },
  'container': { w: 12, h: 6, minW: 4, minH: 3 },
};

// 颜色方案
export const COLOR_SCHEMES = {
  default: ['#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#ec4899', '#06b6d4', '#84cc16'],
  blue: ['#1e3a5f', '#2563eb', '#3b82f6', '#60a5fa', '#93c5fd', '#bfdbfe', '#dbeafe', '#eff6ff'],
  green: ['#14532d', '#15803d', '#22c55e', '#4ade80', '#86efac', '#bbf7d0', '#dcfce7', '#f0fdf4'],
  warm: ['#7c2d12', '#c2410c', '#ea580c', '#f97316', '#fb923c', '#fdba74', '#fed7aa', '#ffedd5'],
};

// ============= 看板模板 =============

import type { FieldType } from './index';

/** 字段需求描述（导出时生成，帮助用户准备数据） */
export interface TemplateFieldRequirement {
  /** 字段名（用于匹配） */
  name: string;
  /** 字段描述（帮助用户理解用途） */
  description?: string;
  /** 期望的字段类型 */
  expectedType?: FieldType;
  /** 是否必需（缺失会导致 Widget 无法显示） */
  required: boolean;
}

/** 看板模板 */
export interface DashboardTemplate {
  /** 模板名称 */
  name: string;
  /** 模板描述 */
  description?: string;
  /** 模板版本 */
  version: string;
  /** 最低应用版本要求 */
  minimumAppVersion?: string;
  /** 字段需求列表（帮助用户准备数据） */
  fieldRequirements: TemplateFieldRequirement[];
  /** 看板配置（fieldId 替换为 fieldName） */
  config: MultiTabDashboardConfig;
}

/** Widget 导入状态 */
export type WidgetImportStatus = 'success' | 'partial' | 'failed';

/** 单个 Widget 的导入结果 */
export interface WidgetImportResult {
  widget: Widget;
  status: WidgetImportStatus;
  /** 成功匹配的字段 */
  matchedFields: string[];
  /** 未匹配的字段（导致 partial 或 failed） */
  missingFields: string[];
  /** 失败原因（status=failed 时） */
  failureReason?: string;
}

/** 完整导入结果 */
export interface TemplateImportResult {
  /** 版本兼容性检查 */
  versionCheck: { compatible: boolean; message?: string };
  /** 字段匹配摘要 */
  fieldSummary: {
    matched: Array<{ templateName: string; targetId: string; targetName: string }>;
    unmatched: string[];
  };
  /** Widget 分类结果 */
  widgets: {
    success: WidgetImportResult[];   // 完全匹配，可直接导入
    partial: WidgetImportResult[];   // 部分匹配，可能显示不完整
    failed: WidgetImportResult[];    // 完全无法使用
  };
  /** 最终配置（排除 failed 的 Widget） */
  config: MultiTabDashboardConfig;
}
