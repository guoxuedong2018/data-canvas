/**
 * Visualize 模块类型定义
 * BI 分析看板 + AI 评测报告
 */

// ============= Widget 类型 =============

export type WidgetType = 'kpi' | 'bar' | 'line' | 'pie' | 'table';

export type AggregationType = 'count' | 'sum' | 'avg' | 'min' | 'max' | 'distinct';

export type FilterOperator = 'eq' | 'ne' | 'gt' | 'lt' | 'gte' | 'lte' | 'contains' | 'not_contains';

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

export interface DashboardConfig {
  widgets: Widget[];
  layout: LayoutItem[];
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

export const DEFAULT_WIDGET_CONFIG: WidgetConfig = {
  fieldId: '',
  aggregation: 'count',
  showLegend: true,
  showLabel: true,
};

export const DEFAULT_LAYOUT_SIZE: Record<WidgetType, { w: number; h: number; minW: number; minH: number }> = {
  kpi: { w: 3, h: 2, minW: 2, minH: 2 },
  bar: { w: 6, h: 4, minW: 3, minH: 3 },
  line: { w: 6, h: 4, minW: 3, minH: 3 },
  pie: { w: 4, h: 4, minW: 3, minH: 3 },
  table: { w: 6, h: 5, minW: 4, minH: 3 },
};

// 颜色方案
export const COLOR_SCHEMES = {
  default: ['#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#ec4899', '#06b6d4', '#84cc16'],
  blue: ['#1e3a5f', '#2563eb', '#3b82f6', '#60a5fa', '#93c5fd', '#bfdbfe', '#dbeafe', '#eff6ff'],
  green: ['#14532d', '#15803d', '#22c55e', '#4ade80', '#86efac', '#bbf7d0', '#dcfce7', '#f0fdf4'],
  warm: ['#7c2d12', '#c2410c', '#ea580c', '#f97316', '#fb923c', '#fdba74', '#fed7aa', '#ffedd5'],
};
