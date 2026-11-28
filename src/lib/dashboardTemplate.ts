/**
 * 看板模板库逻辑
 * 支持发布到模板库、从模板库应用配置
 */

import { tokenManager } from '@/lib/api';
import type { FieldDefinition } from '@/types';
import type {
  DashboardTemplate,
  MultiTabDashboardConfig,
  TemplateFieldRequirement,
  TemplateImportResult,
  Widget,
  WidgetConfig,
  WidgetImportResult,
} from '@/types/visualize';
import { APP_VERSION, TEMPLATE_VERSION } from '@/types/visualize';

// ============= 类型定义 =============

/** 模板库中的模板信息（列表项） */
export interface TemplateListItem {
  id: string;
  name: string;
  description?: string;
  category: string;
  version: string;
  authorId: string;
  authorName: string;
  sourceProjectName?: string;
  useCount: number;
  createdAt: string;
  fieldRequirements: TemplateFieldRequirement[];
}

/** 模板分类 */
export type TemplateCategory = 'all' | 'business' | 'evaluation' | 'team' | 'custom';

export const TEMPLATE_CATEGORIES: Array<{ id: TemplateCategory; label: string }> = [
  { id: 'all', label: '全部' },
  { id: 'business', label: '业务分析' },
  { id: 'evaluation', label: '评测分析' },
  { id: 'team', label: '团队管理' },
  { id: 'custom', label: '自定义' },
];

// ============= 工具函数 =============

/**
 * 标准化字段名
 */
export function normalizeFieldName(name: string): string {
  return name.toLowerCase().trim();
}

/**
 * 按字段名匹配字段
 */
export function matchFieldByName(templateFieldName: string, projectFields: FieldDefinition[]): FieldDefinition | null {
  const normalizedName = normalizeFieldName(templateFieldName);
  return projectFields.find((f) => normalizeFieldName(f.name) === normalizedName) || null;
}

/**
 * 版本比较：a >= b
 */
function isVersionGte(a: string, b: string): boolean {
  const [aMajor, aMinor = 0, aPatch = 0] = a.split('.').map(Number);
  const [bMajor, bMinor = 0, bPatch = 0] = b.split('.').map(Number);

  if (aMajor !== bMajor) return aMajor > bMajor;
  if (aMinor !== bMinor) return aMinor > bMinor;
  return aPatch >= bPatch;
}

/**
 * 检查模板版本兼容性
 */
export function checkVersionCompatibility(template: DashboardTemplate): {
  compatible: boolean;
  message?: string;
} {
  if (template.minimumAppVersion) {
    if (!isVersionGte(APP_VERSION, template.minimumAppVersion)) {
      return {
        compatible: false,
        message: `模板要求应用版本 ${template.minimumAppVersion} 或更高，当前版本 ${APP_VERSION}`,
      };
    }
  }

  const [templateMajor] = template.version.split('.');
  const [currentMajor] = TEMPLATE_VERSION.split('.');

  if (templateMajor !== currentMajor) {
    return {
      compatible: false,
      message: `模板格式版本 ${template.version} 与当前版本 ${TEMPLATE_VERSION} 不兼容`,
    };
  }

  return { compatible: true };
}

// ============= 发布逻辑 =============

/**
 * 收集 WidgetConfig 中所有的 fieldId
 */
function collectConfigFieldIds(config: WidgetConfig): string[] {
  const ids: string[] = [];

  if (config.fieldId) ids.push(config.fieldId);
  if (config.groupByFieldId) ids.push(config.groupByFieldId);
  if (config.compareFieldId) ids.push(config.compareFieldId);
  if (config.aggregationSourceFieldId) ids.push(config.aggregationSourceFieldId);
  if (config.comparisonReferenceColumnId) ids.push(config.comparisonReferenceColumnId);
  if (config.aggregationReferenceColumnId) ids.push(config.aggregationReferenceColumnId);

  config.comparisonColumns?.forEach((col) => {
    if (col.fieldId) ids.push(col.fieldId);
  });

  config.aggregationColumns?.forEach((col) => {
    if (col.fieldId) ids.push(col.fieldId);
  });

  config.filters?.forEach((f) => {
    if (f.fieldId) ids.push(f.fieldId);
  });

  config.tableColumns?.forEach((colId) => {
    if (colId) ids.push(colId);
  });

  // 自动聚合的来源字段
  if (config.autoAggregation?.sourceFieldId) {
    ids.push(config.autoAggregation.sourceFieldId);
  }

  // 容器筛选条件
  config.containerFilters?.forEach((f) => {
    if (f.fieldId) ids.push(f.fieldId);
  });

  return ids;
}

/**
 * 收集配置中所有的 fieldId
 */
function collectAllFieldIds(config: MultiTabDashboardConfig): Set<string> {
  const ids = new Set<string>();

  for (const tab of config.tabs) {
    for (const widget of tab.widgets) {
      collectConfigFieldIds(widget.config).forEach((id) => ids.add(id));
    }
  }

  return ids;
}

/**
 * 深度替换配置中的 fieldId → fieldName
 */
function deepReplaceFieldIds(
  config: MultiTabDashboardConfig,
  fieldIdToName: Map<string, string>,
): MultiTabDashboardConfig {
  const replaceId = (id: string | undefined): string => {
    if (!id) return '';
    return fieldIdToName.get(id) || id;
  };

  // 处理列配置（fieldId -> fieldName, 并用字段名作为默认 label）
  const replaceColumnConfig = (col: { fieldId: string; label?: string; showPercentage?: boolean }) => {
    const newFieldName = replaceId(col.fieldId);
    return {
      ...col,
      fieldId: newFieldName,
      // 如果没有自定义 label，则使用字段名作为 label
      label: col.label || newFieldName,
    };
  };

  const replaceConfig = (c: WidgetConfig): WidgetConfig => ({
    ...c,
    fieldId: replaceId(c.fieldId),
    groupByFieldId: c.groupByFieldId ? replaceId(c.groupByFieldId) : undefined,
    compareFieldId: c.compareFieldId ? replaceId(c.compareFieldId) : undefined,
    aggregationSourceFieldId: c.aggregationSourceFieldId ? replaceId(c.aggregationSourceFieldId) : undefined,
    comparisonReferenceColumnId: c.comparisonReferenceColumnId ? replaceId(c.comparisonReferenceColumnId) : undefined,
    aggregationReferenceColumnId: c.aggregationReferenceColumnId
      ? replaceId(c.aggregationReferenceColumnId)
      : undefined,
    comparisonColumns: c.comparisonColumns?.map(replaceColumnConfig),
    aggregationColumns: c.aggregationColumns?.map(replaceColumnConfig),
    filters: c.filters?.map((f) => ({
      ...f,
      fieldId: replaceId(f.fieldId),
    })),
    tableColumns: c.tableColumns?.map((colId) => replaceId(colId)),
    // 自动聚合配置
    autoAggregation: c.autoAggregation
      ? {
          ...c.autoAggregation,
          sourceFieldId: c.autoAggregation.sourceFieldId ? replaceId(c.autoAggregation.sourceFieldId) : undefined,
        }
      : undefined,
    // 容器筛选条件
    containerFilters: c.containerFilters?.map((f) => ({
      ...f,
      fieldId: replaceId(f.fieldId),
    })),
    // 容器关联的 Widget ID 保持不变
    containerWidgetIds: c.containerWidgetIds,
  });

  return {
    ...config,
    tabs: config.tabs.map((tab) => ({
      ...tab,
      widgets: tab.widgets.map((widget) => ({
        ...widget,
        config: replaceConfig(widget.config),
      })),
    })),
  };
}

/**
 * 准备发布数据（将 fieldId 转换为 fieldName）
 */
export function prepareTemplateForPublish(
  config: MultiTabDashboardConfig,
  fields: FieldDefinition[],
  templateName: string,
  description?: string,
  category?: string,
): {
  name: string;
  description?: string;
  category: string;
  config: MultiTabDashboardConfig;
  fieldRequirements: TemplateFieldRequirement[];
} {
  // 1. 收集所有使用的 fieldId
  const usedFieldIds = collectAllFieldIds(config);

  // 2. 构建 fieldId → fieldName 映射 + 字段需求列表
  const fieldIdToName = new Map<string, string>();
  const fieldRequirements: TemplateFieldRequirement[] = [];
  const addedFieldNames = new Set<string>();

  for (const fieldId of usedFieldIds) {
    const field = fields.find((f) => f.id === fieldId);
    if (field) {
      fieldIdToName.set(fieldId, field.name);
      if (!addedFieldNames.has(field.name)) {
        addedFieldNames.add(field.name);
        fieldRequirements.push({
          name: field.name,
          expectedType: field.type,
          description: field.config?.description,
          required: true,
        });
      }
    }
  }

  // 3. 深度遍历配置，替换所有 fieldId → fieldName
  const convertedConfig = deepReplaceFieldIds(config, fieldIdToName);

  return {
    name: templateName,
    description,
    category: category || 'custom',
    config: convertedConfig,
    fieldRequirements,
  };
}

// ============= 应用逻辑 =============

/**
 * 收集 Widget 中引用的字段名
 */
function collectWidgetFieldNames(widget: Widget): { required: string[]; optional: string[] } {
  const required: string[] = [];
  const optional: string[] = [];
  const config = widget.config;

  if (config.fieldId) required.push(config.fieldId);
  if (config.groupByFieldId) optional.push(config.groupByFieldId);
  if (config.compareFieldId) optional.push(config.compareFieldId);
  if (config.aggregationSourceFieldId) required.push(config.aggregationSourceFieldId);
  if (config.comparisonReferenceColumnId) optional.push(config.comparisonReferenceColumnId);
  if (config.aggregationReferenceColumnId) optional.push(config.aggregationReferenceColumnId);

  config.comparisonColumns?.forEach((col) => {
    if (col.fieldId) required.push(col.fieldId);
  });

  config.aggregationColumns?.forEach((col) => {
    if (col.fieldId) required.push(col.fieldId);
  });

  config.filters?.forEach((f) => {
    if (f.fieldId) optional.push(f.fieldId);
  });

  // 表格列也需要匹配（显示的列字段名）
  config.tableColumns?.forEach((colName) => {
    if (colName) optional.push(colName);
  });

  // 自动聚合的来源字段
  if (config.autoAggregation?.sourceFieldId) {
    optional.push(config.autoAggregation.sourceFieldId);
  }

  return { required, optional };
}

/**
 * 分析每个 Widget 的匹配状态
 */
function analyzeWidgets(
  config: MultiTabDashboardConfig,
  nameToId: Map<string, string>,
): TemplateImportResult['widgets'] {
  const success: WidgetImportResult[] = [];
  const partial: WidgetImportResult[] = [];
  const failed: WidgetImportResult[] = [];

  for (const tab of config.tabs) {
    for (const widget of tab.widgets) {
      const { required, optional } = collectWidgetFieldNames(widget);
      const matchedFields: string[] = [];
      const missingFields: string[] = [];

      for (const fieldName of required) {
        if (nameToId.has(normalizeFieldName(fieldName))) {
          matchedFields.push(fieldName);
        } else {
          missingFields.push(fieldName);
        }
      }

      for (const fieldName of optional) {
        if (nameToId.has(normalizeFieldName(fieldName))) {
          matchedFields.push(fieldName);
        }
      }

      const result: WidgetImportResult = {
        widget,
        matchedFields,
        missingFields,
        status: 'success',
      };

      if (missingFields.length === 0) {
        result.status = 'success';
        success.push(result);
      } else if (matchedFields.length > 0 || required.length === 0) {
        result.status = 'partial';
        result.failureReason = `缺少字段：${missingFields.join('、')}`;
        partial.push(result);
      } else {
        result.status = 'failed';
        result.failureReason = '所有必需字段均未匹配';
        failed.push(result);
      }
    }
  }

  return { success, partial, failed };
}

/**
 * 深度替换配置中的 fieldName → fieldId
 */
function deepReplaceFieldNames(
  config: MultiTabDashboardConfig,
  nameToId: Map<string, string>,
  validWidgetIds?: Set<string>,
): MultiTabDashboardConfig {
  const replaceName = (name: string | undefined): string => {
    if (!name) return '';
    return nameToId.get(normalizeFieldName(name)) || '';
  };

  const timestamp = Date.now();

  // 处理 aggregationColumns/comparisonColumns 的列配置
  // 字段映射后，清空 label 让它使用新字段的名字
  // 返回 null 表示该列应被过滤掉（fieldId 映射失败）
  const replaceColumnConfig = (col: { fieldId: string; label?: string; showPercentage?: boolean }) => {
    const newFieldId = replaceName(col.fieldId);
    // 如果映射失败（fieldId 为空），返回 null 以便后续过滤
    if (!newFieldId) return null;
    // 总是清空 label，让它使用映射后的新字段名
    // 因为原来的 label 对应的是原字段名，映射后应该显示新字段名
    return {
      ...col,
      fieldId: newFieldId,
      label: undefined, // 清空 label，让 UI 层使用 field.name
    };
  };

  const replaceConfig = (c: WidgetConfig): WidgetConfig => ({
    ...c,
    fieldId: replaceName(c.fieldId),
    groupByFieldId: c.groupByFieldId ? replaceName(c.groupByFieldId) || undefined : undefined,
    compareFieldId: c.compareFieldId ? replaceName(c.compareFieldId) || undefined : undefined,
    aggregationSourceFieldId: c.aggregationSourceFieldId
      ? replaceName(c.aggregationSourceFieldId) || undefined
      : undefined,
    comparisonReferenceColumnId: c.comparisonReferenceColumnId
      ? replaceName(c.comparisonReferenceColumnId) || undefined
      : undefined,
    aggregationReferenceColumnId: c.aggregationReferenceColumnId
      ? replaceName(c.aggregationReferenceColumnId) || undefined
      : undefined,
    // 过滤掉映射失败的列（fieldId 为空的）
    comparisonColumns: c.comparisonColumns
      ?.map(replaceColumnConfig)
      .filter((col): col is NonNullable<typeof col> => col !== null),
    aggregationColumns: c.aggregationColumns
      ?.map(replaceColumnConfig)
      .filter((col): col is NonNullable<typeof col> => col !== null),
    filters: c.filters
      ?.map((f) => ({
        ...f,
        fieldId: replaceName(f.fieldId),
      }))
      .filter((f) => f.fieldId),
    tableColumns: c.tableColumns?.map((colName) => replaceName(colName)).filter(Boolean),
    // 自动聚合配置
    autoAggregation: c.autoAggregation
      ? {
          ...c.autoAggregation,
          sourceFieldId: c.autoAggregation.sourceFieldId
            ? replaceName(c.autoAggregation.sourceFieldId) || undefined
            : undefined,
        }
      : undefined,
    // 容器筛选条件 - 映射字段名到字段 ID
    containerFilters: c.containerFilters
      ?.map((f) => ({
        ...f,
        fieldId: replaceName(f.fieldId),
      }))
      .filter((f) => f.fieldId),
    // 容器关联的 Widget ID 需要加时间戳后缀（因为所有 widget.id 都加了后缀）
    containerWidgetIds: c.containerWidgetIds?.map((id) => `${id}-${timestamp}`),
  });

  return {
    ...config,
    tabs: config.tabs.map((tab) => ({
      ...tab,
      widgets: tab.widgets
        .filter((widget) => !validWidgetIds || validWidgetIds.has(widget.id))
        .map((widget) => ({
          ...widget,
          id: `${widget.id}-${timestamp}`,
          config: replaceConfig(widget.config),
        })),
      layout: tab.layout
        .filter((item) => !validWidgetIds || validWidgetIds.has(item.i))
        .map((item) => ({
          ...item,
          i: `${item.i}-${timestamp}`,
        })),
    })),
  };
}

/**
 * 分析模板应用结果（预览）
 */
export function analyzeTemplateApplication(
  template: DashboardTemplate,
  targetFields: FieldDefinition[],
): TemplateImportResult {
  // 1. 版本兼容性检查
  const versionCheck = checkVersionCompatibility(template);

  // 2. 构建字段映射
  const nameToId = new Map<string, string>();
  for (const field of targetFields) {
    nameToId.set(normalizeFieldName(field.name), field.id);
  }

  // 3. 检查字段匹配情况
  const fieldSummary = {
    matched: [] as TemplateImportResult['fieldSummary']['matched'],
    unmatched: [] as string[],
  };

  for (const req of template.fieldRequirements) {
    const normalizedName = normalizeFieldName(req.name);
    const targetId = nameToId.get(normalizedName);

    if (targetId) {
      const targetField = targetFields.find((f) => f.id === targetId);
      fieldSummary.matched.push({
        templateName: req.name,
        targetId,
        targetName: targetField?.name || req.name,
      });
    } else {
      fieldSummary.unmatched.push(req.name);
    }
  }

  // 4. 逐个 Widget 分析
  const widgetResults = analyzeWidgets(template.config, nameToId);

  // 5. 生成预览配置
  const validWidgetIds = new Set([
    ...widgetResults.success.map((r) => r.widget.id),
    ...widgetResults.partial.map((r) => r.widget.id),
  ]);

  const config = deepReplaceFieldNames(template.config, nameToId, validWidgetIds);

  return {
    versionCheck,
    fieldSummary,
    widgets: widgetResults,
    config,
  };
}

/** 自定义字段映射：模板字段名 -> 目标字段 ID */
export type CustomFieldMapping = Map<string, string>;

/**
 * 使用自定义映射重新分析模板应用结果
 */
export function reanalyzeWithCustomMapping(
  template: DashboardTemplate,
  targetFields: FieldDefinition[],
  customMapping: CustomFieldMapping,
): TemplateImportResult {
  // 1. 版本兼容性检查
  const versionCheck = checkVersionCompatibility(template);

  // 2. 构建字段映射（自动匹配 + 自定义映射）
  const nameToId = new Map<string, string>();

  // 先用自动匹配
  for (const field of targetFields) {
    nameToId.set(normalizeFieldName(field.name), field.id);
  }

  // 再用自定义映射覆盖（支持未匹配字段的手动映射）
  for (const [templateName, targetId] of customMapping) {
    if (targetId) {
      nameToId.set(normalizeFieldName(templateName), targetId);
    }
  }

  // 3. 检查字段匹配情况
  const fieldSummary = {
    matched: [] as TemplateImportResult['fieldSummary']['matched'],
    unmatched: [] as string[],
  };

  for (const req of template.fieldRequirements) {
    const normalizedName = normalizeFieldName(req.name);
    const targetId = nameToId.get(normalizedName);

    if (targetId) {
      const targetField = targetFields.find((f) => f.id === targetId);
      fieldSummary.matched.push({
        templateName: req.name,
        targetId,
        targetName: targetField?.name || req.name,
      });
    } else {
      fieldSummary.unmatched.push(req.name);
    }
  }

  // 4. 逐个 Widget 分析
  const widgetResults = analyzeWidgets(template.config, nameToId);

  // 5. 生成预览配置
  const validWidgetIds = new Set([
    ...widgetResults.success.map((r) => r.widget.id),
    ...widgetResults.partial.map((r) => r.widget.id),
  ]);

  const config = deepReplaceFieldNames(template.config, nameToId, validWidgetIds);

  return {
    versionCheck,
    fieldSummary,
    widgets: widgetResults,
    config,
  };
}

/**
 * 应用模板配置
 */
export function applyTemplate(
  template: DashboardTemplate,
  targetFields: FieldDefinition[],
  options?: { includePartial?: boolean; customMapping?: CustomFieldMapping },
): MultiTabDashboardConfig {
  const nameToId = new Map<string, string>();

  // 自动匹配
  for (const field of targetFields) {
    nameToId.set(normalizeFieldName(field.name), field.id);
  }

  // 自定义映射覆盖
  if (options?.customMapping) {
    for (const [templateName, targetId] of options.customMapping) {
      if (targetId) {
        nameToId.set(normalizeFieldName(templateName), targetId);
      }
    }
  }

  const widgetResults = analyzeWidgets(template.config, nameToId);

  const validWidgetIds = new Set([
    ...widgetResults.success.map((r) => r.widget.id),
    ...(options?.includePartial !== false ? widgetResults.partial.map((r) => r.widget.id) : []),
  ]);

  return deepReplaceFieldNames(template.config, nameToId, validWidgetIds);
}

/**
 * 合并模板配置到现有配置
 */
export function mergeTemplateConfig(
  existingConfig: MultiTabDashboardConfig,
  templateConfig: MultiTabDashboardConfig,
): MultiTabDashboardConfig {
  return {
    ...existingConfig,
    tabs: existingConfig.tabs.map((existingTab) => {
      const templateTab = templateConfig.tabs.find((t) => t.id === existingTab.id);
      if (!templateTab) return existingTab;

      const maxY = existingTab.layout.reduce((max, item) => Math.max(max, item.y + item.h), 0);

      return {
        ...existingTab,
        widgets: [...existingTab.widgets, ...templateTab.widgets],
        layout: [
          ...existingTab.layout,
          ...templateTab.layout.map((item) => ({
            ...item,
            y: item.y + maxY,
          })),
        ],
      };
    }),
  };
}

// ============= API 客户端 =============

/**
 * 获取模板列表
 */
export async function fetchTemplates(params?: {
  category?: TemplateCategory;
  search?: string;
  authorId?: string;
  limit?: number;
  offset?: number;
}): Promise<{ templates: TemplateListItem[]; total: number; hasMore: boolean }> {
  const searchParams = new URLSearchParams();

  if (params?.category && params.category !== 'all') {
    searchParams.set('category', params.category);
  }
  if (params?.search) {
    searchParams.set('search', params.search);
  }
  if (params?.authorId) {
    searchParams.set('authorId', params.authorId);
  }
  if (params?.limit) {
    searchParams.set('limit', String(params.limit));
  }
  if (params?.offset) {
    searchParams.set('offset', String(params.offset));
  }

  const token = tokenManager.getAccessToken();
  const response = await fetch(`/api/templates?${searchParams.toString()}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!response.ok) {
    throw new Error('Failed to fetch templates');
  }
  return response.json();
}

/**
 * 获取模板详情
 */
export async function fetchTemplate(id: string): Promise<DashboardTemplate> {
  const token = tokenManager.getAccessToken();
  const response = await fetch(`/api/templates/${id}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!response.ok) {
    throw new Error('Failed to fetch template');
  }
  const data = await response.json();
  return data.template;
}

/**
 * 发布模板
 */
export async function publishTemplate(
  _userId: string,
  data: {
    name: string;
    description?: string;
    category: string;
    config: MultiTabDashboardConfig;
    fieldRequirements: TemplateFieldRequirement[];
    sourceProjectId?: string;
    sourceProjectName?: string;
  },
): Promise<{ id: string }> {
  const token = typeof window !== 'undefined' ? localStorage.getItem('data_canvas_token') : null;
  const response = await fetch('/api/templates', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(data),
  });

  if (!response.ok) {
    const error = await response.json();
    throw new Error(error.error || 'Failed to publish template');
  }

  const result = await response.json();
  return { id: result.template.id };
}

/**
 * 删除模板
 */
export async function deleteTemplate(id: string, _userId: string): Promise<void> {
  const token = typeof window !== 'undefined' ? localStorage.getItem('data_canvas_token') : null;
  const response = await fetch(`/api/templates/${id}`, {
    method: 'DELETE',
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });

  if (!response.ok) {
    const error = await response.json();
    throw new Error(error.error || 'Failed to delete template');
  }
}

/**
 * 记录模板使用
 */
export async function recordTemplateUse(id: string): Promise<void> {
  await fetch(`/api/templates/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'use' }),
  });
}
