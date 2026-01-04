# Visualize P2/P3 技术方案设计

## 概述

本文档记录 Visualize 模块 P2（容器组件）和 P3（模板系统）的技术方案设计。

| 优先级 | 功能 | 核心价值 |
|--------|------|----------|
| P3 | 模板系统（导入/导出） | 跨项目复用看板配置，减少 0-1 配置成本 |
| P2 | 图表容器组件 | 支持局部筛选，Widget 分组管理 |

---

## P2：图表容器组件（扁平化方案）

### 1. 需求分析

**目标**：支持在看板中创建容器，容器内的 Widget 共享局部筛选条件，实现分组筛选。

**用户场景**：
- 同一看板中需要对不同数据子集进行分析（如按时间段、按负责人）
- 多个 Widget 需要共享相同的筛选条件，避免逐个配置

**核心交互**：
1. 创建容器 → 设置容器标题和筛选条件
2. 创建容器时选择要包含的 Widget（或新建）
3. 容器内 Widget 自动继承容器的筛选条件
4. 支持容器折叠/展开

### 2. 架构决策：扁平化 + 逻辑分组

**❌ 放弃嵌套 GridLayout 方案**

原因：
- react-grid-layout 不支持嵌套，强行实现会导致拖拽冲突
- 嵌套布局增加渲染复杂度，性能风险高
- 数据结构冗余（children + childrenLayout 与外层重复）

**✅ 采用扁平化方案**

所有 Widget（包括容器内的）都在同一层 GridLayout 中管理，通过 `containerId` 字段建立逻辑分组关系。

### 3. 数据结构设计（简化版）

```typescript
// src/types/visualize.ts

/** Widget 类型 - 新增 container */
export type WidgetType = 
  | 'kpi' | 'bar' | 'line' | 'pie' | 'table' 
  | 'comparison-table' | 'aggregation-table'
  | 'container';

/** Widget 配置扩展 */
export interface WidgetConfig {
  // ... 现有配置 ...
  
  /** 所属容器 ID（被容器包含时设置） */
  containerId?: string;
  
  /** 容器专属配置（type='container' 时使用） */
  containerFilters?: WidgetFilter[];  // 容器级筛选
  containerCollapsed?: boolean;        // 是否折叠
  containerStyle?: {
    backgroundColor?: string;
    borderColor?: string;
  };
}
```

**设计要点**：
- 不引入 `children` 和 `childrenLayout`，避免数据冗余
- 子 Widget 通过 `containerId` 关联到容器
- 容器本身也是一个 Widget，参与统一的布局管理

### 4. 容器渲染逻辑

```typescript
// src/components/visualize/ContainerWidget.tsx

/**
 * 容器组件渲染逻辑：
 * 1. 渲染容器边框和标题
 * 2. 渲染容器级筛选标签
 * 3. 内部不使用 GridLayout，而是简单的 flex/grid 布局
 * 4. 子 Widget 由外层 DashboardCanvas 渲染，容器只负责边框
 */

export function ContainerWidget({ widget }: { widget: Widget }) {
  const { containerFilters, containerCollapsed, containerStyle } = widget.config;
  
  return (
    <div className="h-full flex flex-col border rounded-lg" style={containerStyle}>
      {/* 容器标题栏 */}
      <div className="flex items-center justify-between px-3 py-2 border-b bg-gray-50">
        <span className="font-medium">{widget.title}</span>
        {/* 筛选标签 */}
        {containerFilters?.length > 0 && (
          <FilterBadges filters={containerFilters} />
        )}
      </div>
      {/* 子 Widget 区域（实际内容由外层渲染） */}
      {!containerCollapsed && (
        <div className="flex-1 p-2">
          {/* 子 Widget 通过 containerId 关联，由 DashboardCanvas 统一渲染 */}
        </div>
      )}
    </div>
  );
}
```

### 5. DashboardCanvas 改造

```typescript
// src/components/visualize/DashboardCanvas.tsx

// 渲染时，根据 containerId 调整 Widget 的视觉层级
const renderWidget = (widget: Widget) => {
  if (widget.type === 'container') {
    return <ContainerWidget widget={widget} />;
  }
  
  // 普通 Widget
  const container = widget.config.containerId 
    ? widgets.find(w => w.id === widget.config.containerId)
    : null;
  
  // 合并容器筛选条件
  const effectiveFilters = mergeFilters(
    container?.config.containerFilters,
    widget.config.filters
  );
  
  return <WidgetRenderer widget={{ ...widget, config: { ...widget.config, filters: effectiveFilters } }} />;
};
```

### 6. 筛选条件合并

```typescript
// src/lib/filterMerge.ts

/**
 * 合并容器筛选和 Widget 自身筛选
 * 策略：容器筛选在前 + Widget 筛选在后，全部用 AND 连接
 */
export function mergeFilters(
  containerFilters: WidgetFilter[] | undefined,
  widgetFilters: WidgetFilter[] | undefined
): WidgetFilter[] {
  const result: WidgetFilter[] = [];
  
  // 容器筛选
  if (containerFilters?.length) {
    result.push(...containerFilters.map((f, i) => ({
      ...f,
      logic: i === 0 ? undefined : 'and' as const,
    })));
  }
  
  // Widget 筛选（全部 AND）
  if (widgetFilters?.length) {
    result.push(...widgetFilters.map(f => ({
      ...f,
      logic: 'and' as const,
    })));
  }
  
  return result;
}
```

### 7. 容器折叠策略

**问题**：折叠容器后，下方 Widget 如何处理？

**方案**：折叠时不自动重排布局

```typescript
// 折叠实现
const handleCollapse = (containerId: string) => {
  // 1. 设置容器 collapsed = true
  // 2. 容器高度固定为标题栏高度（如 h=1）
  // 3. 子 Widget 设置 visibility: hidden（保留布局位置）
  // 4. 不触发其他 Widget 的位置变化
};
```

**用户可手动触发紧凑布局**：
- 提供"整理布局"按钮，调用 `react-grid-layout` 的 `compactType="vertical"` 重排

### 8. 拖拽进出容器（简化方案）

**问题**：完整的拖拽交互复杂度高，但 Phase 1 若完全跳过会导致体验差。

**简化方案**：使用 react-dnd 实现"拖拽到标题栏加入"

```typescript
// Phase 1 简化交互：
// 1. 拖拽 Widget 到容器标题栏 → 加入容器
// 2. 从容器标题栏拖出 Widget → 移出容器
// 3. 不需要修改 GridLayout 内部逻辑

import { useDrop } from 'react-dnd';

function ContainerTitleBar({ containerId, onAddWidget }) {
  const [{ isOver }, drop] = useDrop({
    accept: 'WIDGET',
    drop: (item: { widgetId: string }) => {
      onAddWidget(item.widgetId, containerId);
    },
    collect: (monitor) => ({
      isOver: monitor.isOver(),
    }),
  });
  
  return (
    <div ref={drop} className={cn("title-bar", isOver && "bg-blue-100")}>
      {/* ... */}
    </div>
  );
}
```

### 9. 实现阶段

| 阶段 | 内容 | 复杂度 | 工期 |
|------|------|--------|------|
| Phase 1 | 静态容器 + 简化拖拽（标题栏） | 中 | 3-4 天 |
| Phase 2 | 折叠动画 + 紧凑布局按钮 | 低 | 1-2 天 |
| Phase 3 | 完整拖拽交互（可选） | 高 | 3-4 天 |

---

## P3：模板系统

### 1. 需求分析

**目标**：减少 0-1 配置图表的人工成本，基于**约定好的字段名**快速复用看板配置。

**现有机制**：
- `ImportDataDialog` 已支持「保留字段配置」功能
- 原理：按字段 `name` 匹配，复用现有字段配置
- **复用此机制**：Visualize 模板也按 `field.name` 匹配

### 2. 字段名匹配策略

**复用现有最佳实践**（`ImportDataDialog.tsx` 第 127 行）：

```typescript
// src/lib/dashboardTemplate.ts

/**
 * 标准化字段名匹配
 * 复用 ImportDataDialog 的逻辑：toLowerCase() + trim()
 */
function normalizeFieldName(name: string): string {
  return name.toLowerCase().trim();
}

function matchFieldByName(
  templateFieldName: string, 
  projectFields: FieldDefinition[]
): FieldDefinition | null {
  const normalizedName = normalizeFieldName(templateFieldName);
  return projectFields.find(f => normalizeFieldName(f.name) === normalizedName) || null;
}
```

**匹配规则**：

| 规则 | 说明 |
|------|------|
| 大小写不敏感 | `toLowerCase()` |
| 去除首尾空格 | `trim()` |
| 精确匹配 | 不做模糊匹配，避免歧义 |

### 3. 模板数据结构

```typescript
// src/types/visualize.ts

/** 当前应用版本 */
export const APP_VERSION = '1.0.0';

/** 模板版本 */
export const TEMPLATE_VERSION = '1.0.0';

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
```

### 4. 版本兼容性检查

```typescript
// src/lib/dashboardTemplate.ts

/**
 * 检查模板版本兼容性
 */
export function checkVersionCompatibility(template: DashboardTemplate): {
  compatible: boolean;
  message?: string;
} {
  // 检查最低应用版本
  if (template.minimumAppVersion) {
    if (!isVersionGte(APP_VERSION, template.minimumAppVersion)) {
      return {
        compatible: false,
        message: `模板要求应用版本 ${template.minimumAppVersion} 或更高，当前版本 ${APP_VERSION}`,
      };
    }
  }
  
  // 检查模板格式版本（主版本号必须一致）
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

/** 版本比较：a >= b */
function isVersionGte(a: string, b: string): boolean {
  const [aMajor, aMinor = 0, aPatch = 0] = a.split('.').map(Number);
  const [bMajor, bMinor = 0, bPatch = 0] = b.split('.').map(Number);
  
  if (aMajor !== bMajor) return aMajor > bMajor;
  if (aMinor !== bMinor) return aMinor > bMinor;
  return aPatch >= bPatch;
}
```

### 5. 导出流程

```typescript
// src/lib/dashboardTemplate.ts

export function exportTemplate(
  config: MultiTabDashboardConfig,
  fields: FieldDefinition[],
  templateName: string,
  description?: string
): DashboardTemplate {
  // 1. 收集所有使用的 fieldId
  const usedFieldIds = collectFieldIds(config);
  
  // 2. 构建 fieldId → fieldName 映射 + 字段需求列表
  const fieldIdToName = new Map<string, string>();
  const fieldRequirements: TemplateFieldRequirement[] = [];
  
  for (const fieldId of usedFieldIds) {
    const field = fields.find(f => f.id === fieldId);
    if (field) {
      fieldIdToName.set(fieldId, field.name);
      fieldRequirements.push({
        name: field.name,
        expectedType: field.type,
        description: field.config?.description,
        required: true,
      });
    }
  }
  
  // 3. 深度遍历配置，替换所有 fieldId → fieldName
  const convertedConfig = deepReplaceFieldIds(config, fieldIdToName);
  
  return {
    name: templateName,
    description,
    version: TEMPLATE_VERSION,
    minimumAppVersion: APP_VERSION,
    fieldRequirements,
    config: convertedConfig,
  };
}
```

### 6. 导入结果分类

**问题**：简单的"匹配/未匹配"分类不够精细，用户不知道如何处理。

**改进**：按 Widget 级别分类导入结果

```typescript
// src/lib/dashboardTemplate.ts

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
export interface ImportResult {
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
```

### 7. 导入逻辑

```typescript
export function importTemplate(
  template: DashboardTemplate,
  targetFields: FieldDefinition[]
): ImportResult {
  // 1. 版本兼容性检查
  const versionCheck = checkVersionCompatibility(template);
  
  // 2. 构建字段映射（使用标准化匹配）
  const nameToId = new Map<string, string>();
  for (const field of targetFields) {
    nameToId.set(normalizeFieldName(field.name), field.id);
  }
  
  // 3. 检查字段匹配情况
  const fieldSummary = {
    matched: [] as ImportResult['fieldSummary']['matched'],
    unmatched: [] as string[],
  };
  
  for (const req of template.fieldRequirements) {
    const normalizedName = normalizeFieldName(req.name);
    const targetId = nameToId.get(normalizedName);
    
    if (targetId) {
      const targetField = targetFields.find(f => f.id === targetId);
      fieldSummary.matched.push({
        templateName: req.name,
        targetId,
        targetName: targetField?.name || req.name,
      });
    } else {
      fieldSummary.unmatched.push(req.name);
    }
  }
  
  // 4. 构建替换映射
  const nameToTargetId = new Map<string, string>();
  for (const m of fieldSummary.matched) {
    nameToTargetId.set(normalizeFieldName(m.templateName), m.targetId);
  }
  
  // 5. 逐个 Widget 分析
  const widgetResults = analyzeWidgets(template.config, nameToTargetId);
  
  // 6. 生成最终配置（排除 failed 的 Widget）
  const validWidgetIds = new Set([
    ...widgetResults.success.map(r => r.widget.id),
    ...widgetResults.partial.map(r => r.widget.id),
  ]);
  
  const config = filterConfig(template.config, validWidgetIds, nameToTargetId);
  
  return {
    versionCheck,
    fieldSummary,
    widgets: widgetResults,
    config,
  };
}

/** 分析每个 Widget 的匹配状态 */
function analyzeWidgets(
  config: MultiTabDashboardConfig,
  nameToId: Map<string, string>
): ImportResult['widgets'] {
  const success: WidgetImportResult[] = [];
  const partial: WidgetImportResult[] = [];
  const failed: WidgetImportResult[] = [];
  
  for (const tab of config.tabs) {
    for (const widget of tab.widgets) {
      const requiredFields = collectWidgetFieldNames(widget);
      const matchedFields: string[] = [];
      const missingFields: string[] = [];
      
      for (const fieldName of requiredFields.required) {
        if (nameToId.has(normalizeFieldName(fieldName))) {
          matchedFields.push(fieldName);
        } else {
          missingFields.push(fieldName);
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
      } else if (matchedFields.length > 0) {
        result.status = 'partial';
        result.failureReason = `缺少字段：${missingFields.join('、')}`;
        partial.push(result);
      } else {
        result.status = 'failed';
        result.failureReason = `所有必需字段均未匹配`;
        failed.push(result);
      }
    }
  }
  
  return { success, partial, failed };
}
```

### 8. 导入确认界面

```tsx
// src/components/visualize/TemplateImportDialog.tsx

/**
 * 模板导入确认对话框（分组展示）
 * 
 * ┌─────────────────────────────────────────────────────────┐
 * │ 导入看板模板                                              │
 * ├─────────────────────────────────────────────────────────┤
 * │ 模板信息                                                  │
 * │   名称：标注质量分析                                       │
 * │   版本：1.0.0（兼容 ✓）                                   │
 * │   描述：适用于标注任务...                                  │
 * ├─────────────────────────────────────────────────────────┤
 * │ 字段匹配：3/4 个字段已匹配                                 │
 * │ ┌──────────┬──────────┬────────────────────────────────┐│
 * │ │ 模板字段  │ 项目字段  │ 状态                            ││
 * │ ├──────────┼──────────┼────────────────────────────────┤│
 * │ │ 标注结果  │ 标注结果  │ ✓ 匹配                          ││
 * │ │ 评分     │ -        │ ⚠ 未找到（影响 2 个图表）         ││
 * │ └──────────┴──────────┴────────────────────────────────┘│
 * ├─────────────────────────────────────────────────────────┤
 * │ 图表导入预览                                              │
 * │                                                          │
 * │ ✓ 可直接导入 (3)                                          │
 * │   ├ 饼图：标注结果分布                                     │
 * │   ├ 柱状图：人员效率对比                                   │
 * │   └ KPI：完成数量                                         │
 * │                                                          │
 * │ ⚠ 部分功能受限 (1)  [展开]                                │
 * │   └ 聚合表：评分分析 - 缺少「评分」字段                     │
 * │     □ 仍然导入（可能显示不完整）                           │
 * │                                                          │
 * │ ✗ 无法导入 (1)  [展开]                                    │
 * │   └ 折线图：评分趋势 - 所有字段未匹配                       │
 * ├─────────────────────────────────────────────────────────┤
 * │ 导入方式：○ 覆盖现有配置  ● 合并到现有配置                  │
 * ├─────────────────────────────────────────────────────────┤
 * │                                   [取消]  [确认导入]      │
 * └─────────────────────────────────────────────────────────┘
 */
```

### 9. 预置系统模板

```typescript
// src/lib/dashboardTemplates.ts

export const PRESET_TEMPLATES: DashboardTemplate[] = [
  {
    name: '标注质量分析',
    description: '适用于标注任务，展示标注结果分布、人员效率对比',
    version: '1.0.0',
    minimumAppVersion: '1.0.0',
    fieldRequirements: [
      { name: '标注结果', expectedType: 'single-select', required: true, description: '标注结果分类字段' },
      { name: '标注人员', expectedType: 'assignee', required: true, description: '负责标注的人员' },
    ],
    config: {
      activeTab: 'business',
      tabs: [
        {
          id: 'business',
          label: '业务分析',
          widgets: [
            {
              id: 'w1',
              type: 'pie',
              title: '标注结果分布',
              config: { fieldId: '标注结果', aggregation: 'count' }  // fieldId 实际存储 fieldName
            },
          ],
          layout: [{ i: 'w1', x: 0, y: 0, w: 4, h: 4 }]
        },
        {
          id: 'personnel',
          label: '人员分析',
          widgets: [],
          layout: []
        }
      ]
    }
  },
];
```

### 10. 实现阶段

| 阶段 | 内容 | 复杂度 | 工期 |
|------|------|--------|------|
| Phase 1 | 导出 + 导入 + 确认界面 + 版本检查 | 中 | 2-3 天 |
| Phase 2 | 预置系统模板 + 选择 UI | 低 | 1-2 天 |

---

## 文件清单

### P3 模板系统

| 文件 | 类型 | 说明 |
|------|------|------|
| `src/types/visualize.ts` | 修改 | 添加 DashboardTemplate、TemplateFieldRequirement 类型 |
| `src/lib/dashboardTemplate.ts` | 新建 | 导出/导入逻辑、版本检查、预置模板 |
| `src/components/visualize/TemplateImportDialog.tsx` | 新建 | 导入确认对话框 |
| `src/components/visualize/TemplateMenu.tsx` | 新建 | 模板菜单（导入/导出/预置） |
| `src/components/visualize/VisualizeView.tsx` | 修改 | 添加模板入口按钮 |

### P2 容器组件

| 文件 | 类型 | 说明 |
|------|------|------|
| `src/types/visualize.ts` | 修改 | 添加 container 类型、containerId 字段 |
| `src/components/visualize/ContainerWidget.tsx` | 新建 | 容器渲染组件（纯展示） |
| `src/components/visualize/ContainerConfigPanel.tsx` | 新建 | 容器配置面板 |
| `src/components/visualize/DashboardCanvas.tsx` | 修改 | 筛选合并、容器渲染 |
| `src/components/visualize/WidgetRenderer.tsx` | 修改 | 添加 container 分发 |
| `src/components/visualize/WidgetToolbar.tsx` | 修改 | 添加创建容器按钮 |
| `src/lib/filterMerge.ts` | 新建 | 筛选条件合并 |

---

## 实施计划

```
Phase 1: P3 模板导出/导入（2-3天）
├── 实现 fieldName ↔ fieldId 转换
├── 实现导入结果确认界面
└── 添加版本兼容性检查

Phase 2: P3 预置模板（1-2天）
├── 定义预置模板数据
└── 实现模板选择 UI

Phase 3: P2 静态容器（3-4天）
├── 实现扁平化布局方案
├── 实现容器筛选合并
└── 创建时选择包含的 Widget

Phase 4: P2 动态拖拽（4-5天，可延后）
├── 使用 react-dnd 实现拖拽进出
└── 容器折叠/展开动画
```

---

## 风险评估

| 风险 | 影响 | 缓解措施 |
|------|------|----------|
| 字段 name 重名 | 匹配歧义 | 提示用户确保字段名唯一 |
| 字段 name 未匹配 | Widget 显示异常 | 导入确认界面展示匹配结果 |
| 模板版本不兼容 | 导入失败 | 版本号检查 + 友好提示 |
| 容器内 Widget 过多 | 布局混乱 | 限制数量或提供自动排列 |

---

## 附录：相关代码位置

- 现有字段配置保留逻辑：`src/components/ImportDataDialog.tsx` (keepFieldConfig)
- 现有筛选逻辑：`src/lib/filterRules.ts`
- 现有聚合逻辑：`src/lib/aggregation.ts`
- 看板画布：`src/components/visualize/DashboardCanvas.tsx`
- Widget 配置：`src/components/visualize/WidgetConfigPanel.tsx`
