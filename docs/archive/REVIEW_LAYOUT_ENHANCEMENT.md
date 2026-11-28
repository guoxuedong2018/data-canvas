# Review 布局增强 - 技术方案

> 版本：v1.1  
> 日期：2025-12-24  
> 状态：待评审（已完成开源调研）

---

## 〇、开源工具调研参考

### 核心参考库

| 工具 | Stars | 用途 | 参考价值 |
|------|-------|------|----------|
| **Fuse.js** | 19.8k | 模糊搜索 | ⭐⭐⭐⭐⭐ 字段名智能匹配算法 |
| **react-grid-layout** | 已使用 | 拖拽布局 | 已集成，v2 支持 Custom Compactor |
| **alibaba/formily** | 12.5k | 动态表单 | ⭐⭐⭐ JSON Schema → 表单生成 |
| **react-jsonschema-form** | 15.5k | Schema表单 | ⭐⭐⭐ Schema 驱动表单验证 |
| **quicktype** | 13.5k | 类型生成 | ⭐⭐ Schema 推断参考 |
| **formio.js** | 2.1k | 表单构建器 | ⭐⭐ 拖拽式表单构建 UI 参考 |

### 关键技术决策

#### 1. 字段相似度匹配 → **采用 Fuse.js**

**原因：**
- 支持加权搜索（`keys` 配置 `weight`）
- 可配置 `threshold`（0.6 为默认，我们调至 0.4 提高精度）
- 支持 `ignoreLocation` 处理字段名位置无关匹配
- 内置 `includeScore` 返回置信度
- 体积小（~4KB gzipped），零依赖

**替代方案对比：**
```
string-similarity (Dice系数): 已废弃，不维护
Levenshtein distance: 对长字段名效果差
正则匹配: 无法处理语义相似
```

**实现代码预览：**
```typescript
import Fuse from 'fuse.js';

const fuse = new Fuse(sourceFields, {
  keys: [
    { name: 'name', weight: 0.6 },      // 字段名权重最高
    { name: 'type', weight: 0.2 },      // 类型次之
    { name: 'category', weight: 0.2 },  // 归属辅助
  ],
  threshold: 0.4,        // 较严格匹配
  ignoreLocation: true,  // 忽略位置
  includeScore: true,    // 返回分数
});

function findBestMatch(targetField: FieldDefinition): FieldMapping {
  const results = fuse.search(targetField.name);
  if (results.length === 0 || results[0].score! > 0.4) {
    return { matchType: 'none', confidence: 0 };
  }
  return {
    sourceFieldId: results[0].item.id,
    matchType: results[0].score! < 0.1 ? 'exact' : 'similar',
    confidence: 1 - results[0].score!,
  };
}
```

#### 2. 布局生成 → **基于 react-grid-layout Compactor 扩展**

**参考 v2 特性：**
- `useGridLayout` hooks API 支持细粒度控制
- Custom `Compactor` 接口支持自定义压缩策略
- `GridConfig` 分离网格配置，便于按类别生成

**自定义 Compactor 实现：**
```typescript
// 基于字段归属的布局压缩器
const categoryCompactor: Compactor = (layout, cols) => {
  // 按 category 优先级排序
  const sorted = [...layout].sort((a, b) => {
    const catA = getFieldCategory(a.i);
    const catB = getFieldCategory(b.i);
    return CATEGORY_PRIORITY[catA] - CATEGORY_PRIORITY[catB];
  });
  
  // 应用紧凑算法
  return compactLayout(sorted, cols);
};
```

#### 3. 表单配置面板 → **shadcn + 自研**

**决策原因：**
- formily/rjsf 过于重量级（100KB+）
- 我们的字段配置相对固定，不需要 JSON Schema 驱动
- 复用现有 `FieldConfigPanel` + `AddFieldDialog` 组件
- 保持与项目 UI 风格一致

---

## 一、背景与目标

### 1.1 用户痛点

| 痛点 | 描述 | 频率 |
|------|------|------|
| 字段数量多 | 项目涉及 40+ 字段，布局配置成本高 | 高 |
| 缺乏复用机制 | 每个项目都要从零配置 | 高 |
| JSON 门槛高 | 现有导入/导出需要理解技术细节 | 中 |
| 跨项目适配难 | 不同项目字段名、选项值不同 | 中 |

### 1.2 目标

构建**低成本、高效率**的 Review 布局管理体系：

1. **快速布局** - 基于字段归属智能生成推荐布局
2. **灵活复用** - 跨项目导入布局时智能映射字段
3. **便捷管理** - Review 模式下直接调整字段配置

### 1.3 设计原则

- **渐进式体验** - 先智能推荐，用户再微调
- **最小化操作** - 减少用户决策和输入
- **千人千面布局** - 布局存储用户独立，字段配置全局生效

---

## 二、整体架构

### 2.1 功能模块

```
┌─────────────────────────────────────────────────────────────────┐
│                    Review 布局增强功能集                         │
├─────────────────────────────────────────────────────────────────┤
│                                                                 │
│  ┌─────────────────────┐    ┌─────────────────────┐            │
│  │   字段管理器         │    │   智能导入向导        │            │
│  │   (Field Manager)   │    │   (Import Wizard)   │            │
│  ├─────────────────────┤    ├─────────────────────┤            │
│  │ • 字段归属分类       │    │ • 模板来源选择       │            │
│  │ • 前缀分组识别       │    │ • 字段映射配置       │            │
│  │ • 字段配置编辑       │    │ • 预览确认          │            │
│  │ • 推荐布局生成       │    │ • 增量/覆盖应用      │            │
│  └─────────────────────┘    └─────────────────────┘            │
│            │                          │                        │
│            └──────────┬───────────────┘                        │
│                       ▼                                        │
│  ┌─────────────────────────────────────────────────┐           │
│  │              核心服务层                          │           │
│  ├─────────────────────────────────────────────────┤           │
│  │ • 字段归属识别引擎 (CategoryEngine)              │           │
│  │ • 字段映射算法 (MappingAlgorithm)               │           │
│  │ • 布局生成器 (LayoutGenerator)                  │           │
│  │ • 配置持久化 (ConfigPersistence)                │           │
│  └─────────────────────────────────────────────────┘           │
│                       │                                        │
│                       ▼                                        │
│  ┌─────────────────────────────────────────────────┐           │
│  │              数据存储层                          │           │
│  ├─────────────────────────────────────────────────┤           │
│  │ • localStorage (用户布局)                       │           │
│  │ • Database (字段归属、共享模板)                  │           │
│  └─────────────────────────────────────────────────┘           │
│                                                                 │
└─────────────────────────────────────────────────────────────────┘
```

### 2.2 用户使用流程

```
                    ┌─────────────────┐
                    │  进入 Review 视图 │
                    └────────┬────────┘
                             │
              ┌──────────────┼──────────────┐
              ▼              ▼              ▼
       ┌──────────┐   ┌──────────┐   ┌──────────┐
       │ 首次使用  │   │ 导入布局  │   │ 调整现有  │
       └────┬─────┘   └────┬─────┘   └────┬─────┘
            │              │              │
            ▼              ▼              ▼
    ┌───────────────┐ ┌────────────┐ ┌────────────┐
    │ 字段管理器     │ │ 导入向导   │ │ 字段管理器  │
    │ → 设置归属    │ │ → 选择模板 │ │ → 修改配置  │
    │ → 生成布局    │ │ → 字段映射 │ │ → 重新生成  │
    └───────────────┘ └────────────┘ └────────────┘
            │              │              │
            └──────────────┼──────────────┘
                           ▼
                    ┌──────────────┐
                    │  微调布局位置  │
                    │  (拖拽调整)   │
                    └──────────────┘
                           │
                           ▼
                    ┌──────────────┐
                    │  自动保存     │
                    └──────────────┘
```

---

## 三、数据结构设计

### 3.1 字段归属

```typescript
// 字段归属类型
type FieldCategory = 'business' | 'model' | 'annotation' | 'uncategorized';

// 字段归属配置
interface FieldCategoryConfig {
  id: FieldCategory;
  name: string;
  description: string;
  icon: string;
  layoutPriority: number;      // 布局优先级（越小越靠前）
  defaultPosition: 'top' | 'left' | 'right' | 'bottom';
  defaultWidth: number;        // 默认宽度（栅格列数）
}

// 预设归属配置
const FIELD_CATEGORIES: FieldCategoryConfig[] = [
  {
    id: 'business',
    name: '业务属性',
    description: '数据源信息、ID、时间、媒体文件等',
    icon: 'Database',
    layoutPriority: 1,
    defaultPosition: 'top',
    defaultWidth: 24,  // 全宽
  },
  {
    id: 'model',
    name: '模型信息',
    description: '模型推理结果、置信度、中间产物等',
    icon: 'Cpu',
    layoutPriority: 2,
    defaultPosition: 'left',
    defaultWidth: 12,  // 半宽
  },
  {
    id: 'annotation',
    name: '标注内容',
    description: '人工标注字段、审核结果等',
    icon: 'Edit',
    layoutPriority: 3,
    defaultPosition: 'right',
    defaultWidth: 12,  // 半宽
  },
  {
    id: 'uncategorized',
    name: '未分类',
    description: '未识别归属的字段',
    icon: 'HelpCircle',
    layoutPriority: 99,
    defaultPosition: 'bottom',
    defaultWidth: 24,
  },
];
```

### 3.2 字段扩展定义

```typescript
// 扩展现有 FieldDefinition
interface FieldDefinition {
  id: string;
  name: string;
  type: FieldType;
  componentType: ComponentType;
  config?: FieldConfig;
  layout?: { x: number; y: number; w: number; h: number };
  isPinned?: boolean;
  
  // 🆕 新增字段
  category?: FieldCategory;        // 字段归属
  prefixGroup?: string;            // 前缀分组（如 'ocr_', 'label_'）
}
```

### 3.3 字段映射

```typescript
// 字段映射关系
interface FieldMapping {
  targetFieldId: string;           // 当前项目字段 ID
  sourceFieldId: string | null;    // 模板字段 ID（null = 不导入）
  matchType: 'exact' | 'similar' | 'type' | 'manual' | 'none';
  confidence: number;              // 匹配置信度 0-1
  importConfig: boolean;           // 是否导入字段配置
}

// 映射结果
interface MappingResult {
  mappings: FieldMapping[];
  stats: {
    total: number;
    matched: number;
    unmatched: number;
  };
}
```

### 3.4 布局模板

```typescript
// 布局模板（用于导入/导出）
interface LayoutTemplate {
  id: string;
  name: string;
  description?: string;
  version: string;
  createdAt: string;
  createdBy: {
    userId: string;
    userName: string;
  };
  scope: 'project' | 'workspace';
  projectId?: string;
  workspaceId?: string;
  
  // 模板内容
  data: {
    fields: Array<{
      id: string;
      name: string;
      type: FieldType;
      componentType: ComponentType;
      category?: FieldCategory;
      prefixGroup?: string;
      config?: FieldConfig;
    }>;
    layout: LayoutSnapshot;
    containers: CanvasContainer[];
  };
}

type LayoutSnapshot = Record<string, { x: number; y: number; w: number; h: number }>;
```

### 3.5 数据库扩展（Prisma Schema）

```prisma
// 字段归属存储（项目级）
model FieldCategoryAssignment {
  id        String   @id @default(cuid())
  projectId String
  fieldId   String
  category  String   // 'business' | 'model' | 'annotation' | 'uncategorized'
  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt
  
  project   Project  @relation(fields: [projectId], references: [id], onDelete: Cascade)
  
  @@unique([projectId, fieldId])
  @@index([projectId])
}

// 布局模板存储（空间级扩展预留）
model LayoutTemplate {
  id          String   @id @default(cuid())
  name        String
  description String?
  scope       String   @default("project")  // 'project' | 'workspace'
  projectId   String?
  workspaceId String?
  userId      String
  userName    String
  templateData Json    // LayoutTemplate.data
  createdAt   DateTime @default(now())
  updatedAt   DateTime @updatedAt
  
  @@index([projectId])
  @@index([workspaceId])
  @@index([userId])
}
```

---

## 四、核心算法

### 4.1 字段归属识别引擎

```typescript
// src/lib/fieldCategoryEngine.ts

// 识别规则配置
const CATEGORY_RULES: Array<{
  category: FieldCategory;
  patterns: RegExp[];
  fieldTypes?: FieldType[];
  priority: number;
}> = [
  // 业务属性识别规则
  {
    category: 'business',
    patterns: [
      /^id$/i,
      /^data_?id$/i,
      /^(created|updated|modified)_(at|time|date)$/i,
      /^(create|update)_time$/i,
      /(url|path|link)$/i,
      /^(image|video|audio|file)_?(url|path)?$/i,
    ],
    fieldTypes: ['image', 'video', 'iframe', 'url'],
    priority: 1,
  },
  // 模型信息识别规则
  {
    category: 'model',
    patterns: [
      /^(model|pred|predict|inference)_/i,
      /^(ocr|nlp|cv|ml|ai)_/i,
      /^(detect|classify|segment|extract)_/i,
      /_(score|conf|confidence|prob|probability)$/i,
      /^(embedding|feature|vector)_/i,
    ],
    priority: 2,
  },
  // 标注内容识别规则
  {
    category: 'annotation',
    patterns: [
      /^(label|annotation|anno|tag)_/i,
      /^(review|audit|check|verify)_/i,
      /^(human|manual|gt|ground_?truth)_/i,
      /^(result|answer|output)$/i,
      /_(label|result|status)$/i,
    ],
    fieldTypes: ['select', 'multi-select', 'assignee'],
    priority: 3,
  },
];

/**
 * 识别字段归属
 */
export function identifyFieldCategory(field: FieldDefinition): {
  category: FieldCategory;
  confidence: number;
  matchedRule?: string;
} {
  for (const rule of CATEGORY_RULES) {
    // 按字段名模式匹配
    for (const pattern of rule.patterns) {
      if (pattern.test(field.name)) {
        return {
          category: rule.category,
          confidence: 0.9,
          matchedRule: pattern.toString(),
        };
      }
    }
    
    // 按字段类型匹配
    if (rule.fieldTypes?.includes(field.type)) {
      return {
        category: rule.category,
        confidence: 0.7,
        matchedRule: `fieldType:${field.type}`,
      };
    }
  }
  
  return { category: 'uncategorized', confidence: 0 };
}

/**
 * 提取字段前缀分组
 */
export function extractPrefixGroups(
  fields: FieldDefinition[]
): Map<string, string[]> {
  const groups = new Map<string, string[]>();
  
  fields.forEach(field => {
    // 匹配 xxx_ 格式的前缀
    const match = field.name.match(/^([a-zA-Z][a-zA-Z0-9]*)_/);
    if (match) {
      const prefix = match[1].toLowerCase() + '_';
      if (!groups.has(prefix)) {
        groups.set(prefix, []);
      }
      groups.get(prefix)!.push(field.id);
    }
  });
  
  // 过滤：只保留有 2 个及以上字段的分组
  return new Map(
    [...groups].filter(([_, fieldIds]) => fieldIds.length >= 2)
  );
}

/**
 * 批量识别字段归属
 */
export function analyzeFields(fields: FieldDefinition[]): {
  assignments: Map<string, FieldCategory>;
  prefixGroups: Map<string, string[]>;
  stats: {
    business: number;
    model: number;
    annotation: number;
    uncategorized: number;
  };
} {
  const assignments = new Map<string, FieldCategory>();
  const stats = { business: 0, model: 0, annotation: 0, uncategorized: 0 };
  
  fields.forEach(field => {
    const { category } = identifyFieldCategory(field);
    assignments.set(field.id, category);
    stats[category]++;
  });
  
  const prefixGroups = extractPrefixGroups(fields);
  
  return { assignments, prefixGroups, stats };
}
```

### 4.2 字段映射算法（Fuse.js 优化版）

```typescript
// src/lib/fieldMappingAlgorithm.ts

import Fuse from 'fuse.js';

/**
 * 基于 Fuse.js 的智能字段映射算法
 * 
 * 算法优势：
 * 1. 支持模糊匹配 - 处理 user_name / userName / UserName 等变体
 * 2. 加权评分 - 字段名优先，类型辅助，归属参考
 * 3. 置信度量化 - 直接返回匹配分数
 * 4. 性能优异 - O(n log n)，支持 100+ 字段秒级完成
 */

interface MappingCandidate {
  sourceField: FieldDefinition;
  score: number;          // 0-1，越低越匹配（Fuse.js 规则）
  matchType: 'exact' | 'similar' | 'type' | 'none';
}

// Fuse.js 配置 - 针对字段名匹配优化
const FUSE_OPTIONS: Fuse.IFuseOptions<FieldDefinition> = {
  keys: [
    { name: 'name', weight: 0.6 },           // 字段名权重最高
    { name: 'type', weight: 0.25 },          // 类型匹配
    { name: 'category', weight: 0.15 },      // 归属辅助
  ],
  threshold: 0.4,          // 严格匹配（0=完美，1=任意）
  ignoreLocation: true,    // 忽略位置，关注内容
  includeScore: true,      // 返回分数
  useExtendedSearch: true, // 支持精确匹配语法
};

/**
 * 预处理字段名 - 统一格式便于匹配
 * user_name -> username
 * userName -> username  
 * UserName -> username
 */
function normalizeFieldName(name: string): string {
  return name
    .replace(/[_\-\s]/g, '')     // 移除分隔符
    .toLowerCase();               // 统一小写
}

/**
 * 为目标字段寻找最佳匹配
 */
function findBestMatch(
  targetField: FieldDefinition,
  fuse: Fuse<FieldDefinition>,
  usedSourceIds: Set<string>
): MappingCandidate | null {
  // 构造搜索查询 - 优先精确匹配
  const normalizedName = normalizeFieldName(targetField.name);
  const results = fuse.search({
    $or: [
      { name: `="${targetField.name}"` },  // 精确匹配优先
      { name: normalizedName },             // 标准化名称
      { type: `="${targetField.type}"` },   // 类型辅助
    ],
  });
  
  // 过滤已使用的源字段
  const available = results.filter(r => !usedSourceIds.has(r.item.id));
  
  if (available.length === 0) return null;
  
  const best = available[0];
  const score = best.score!;
  
  // 分类匹配类型
  let matchType: MappingCandidate['matchType'] = 'none';
  if (score < 0.1) {
    matchType = 'exact';
  } else if (score < 0.3) {
    matchType = 'similar';
  } else if (score < 0.5 && best.item.type === targetField.type) {
    matchType = 'type';
  }
  
  return {
    sourceField: best.item,
    score,
    matchType,
  };
}

/**
 * 生成字段映射（主入口）
 */
export function generateFieldMappings(
  targetFields: FieldDefinition[],
  sourceFields: FieldDefinition[]
): MappingResult {
  const mappings: FieldMapping[] = [];
  const usedSourceIds = new Set<string>();
  
  // 初始化 Fuse 搜索引擎
  const fuse = new Fuse(sourceFields, FUSE_OPTIONS);
  
  // 第一轮：精确匹配（字段名 + 类型完全一致）
  for (const targetField of targetFields) {
    const exactMatch = sourceFields.find(
      sf =>
        !usedSourceIds.has(sf.id) &&
        normalizeFieldName(sf.name) === normalizeFieldName(targetField.name) &&
        sf.type === targetField.type
    );
    
    if (exactMatch) {
      mappings.push({
        targetFieldId: targetField.id,
        sourceFieldId: exactMatch.id,
        matchType: 'exact',
        confidence: 1.0,
        importConfig: true,
      });
      usedSourceIds.add(exactMatch.id);
    }
  }
  
  // 第二轮：Fuse.js 模糊匹配（未匹配的字段）
  const unmappedTargets = targetFields.filter(
    tf => !mappings.some(m => m.targetFieldId === tf.id)
  );
  
  for (const targetField of unmappedTargets) {
    const bestMatch = findBestMatch(targetField, fuse, usedSourceIds);
    
    if (bestMatch && bestMatch.matchType !== 'none') {
      // 置信度 = 1 - Fuse分数（Fuse分数越低越好）
      const confidence = 1 - bestMatch.score;
      
      mappings.push({
        targetFieldId: targetField.id,
        sourceFieldId: bestMatch.sourceField.id,
        matchType: bestMatch.matchType,
        confidence,
        importConfig: bestMatch.matchType !== 'type', // 仅类型匹配不导入配置
      });
      usedSourceIds.add(bestMatch.sourceField.id);
    } else {
      // 无匹配
      mappings.push({
        targetFieldId: targetField.id,
        sourceFieldId: null,
        matchType: 'none',
        confidence: 0,
        importConfig: false,
      });
    }
  }
  
  const matched = mappings.filter(m => m.sourceFieldId !== null).length;
  
  return {
    mappings,
    stats: {
      total: targetFields.length,
      matched,
      unmatched: targetFields.length - matched,
    },
  };
}

/**
 * 批量检测潜在映射冲突
 * 用于 UI 提示用户确认
 */
export function detectMappingConflicts(
  mappings: FieldMapping[],
  sourceFields: FieldDefinition[]
): Array<{
  targetFieldId: string;
  alternatives: Array<{ fieldId: string; confidence: number }>;
}> {
  const conflicts: Array<{
    targetFieldId: string;
    alternatives: Array<{ fieldId: string; confidence: number }>;
  }> = [];
  
  // 检测低置信度匹配（0.5-0.7）是否有更好的备选
  const lowConfidenceMappings = mappings.filter(
    m => m.confidence > 0.5 && m.confidence < 0.8
  );
  
  for (const mapping of lowConfidenceMappings) {
    const usedIds = new Set(
      mappings
        .filter(m => m.sourceFieldId)
        .map(m => m.sourceFieldId!)
    );
    usedIds.delete(mapping.sourceFieldId!);
    
    const targetField = { name: mapping.targetFieldId } as FieldDefinition;
    const fuse = new Fuse(
      sourceFields.filter(sf => !usedIds.has(sf.id)),
      FUSE_OPTIONS
    );
    
    const alternatives = fuse
      .search(targetField.name)
      .slice(0, 3)
      .map(r => ({
        fieldId: r.item.id,
        confidence: 1 - r.score!,
      }));
    
    if (alternatives.length > 1) {
      conflicts.push({
        targetFieldId: mapping.targetFieldId,
        alternatives,
      });
    }
  }
  
  return conflicts;
}
```
```

### 4.3 推荐布局生成器

```typescript
// src/lib/layoutGenerator.ts

interface LayoutGeneratorOptions {
  maxCols: number;
  containerEnabled: boolean;
  compactMode: boolean;
}

const DEFAULT_OPTIONS: LayoutGeneratorOptions = {
  maxCols: 24,
  containerEnabled: true,
  compactMode: false,
};

/**
 * 根据字段类型获取推荐尺寸
 */
function getRecommendedSize(field: FieldDefinition): { w: number; h: number } {
  switch (field.componentType) {
    case 'image-viewer':
      return { w: 8, h: 6 };
    case 'video-player':
      return { w: 12, h: 6 };
    case 'iframe-embed':
      return { w: 12, h: 8 };
    case 'markdown-editor':
      return { w: 8, h: 6 };
    case 'textarea':
      return { w: 6, h: 4 };
    case 'json-editor':
      return { w: 8, h: 8 };
    case 'input':
      return { w: 4, h: 2 };
    case 'number-input':
    case 'select':
    case 'multi-select':
    case 'assignee-select':
    default:
      return { w: 4, h: 2 };
  }
}

/**
 * 水平紧凑布局
 */
function layoutHorizontalCompact(
  fields: FieldDefinition[],
  options: { startY: number; maxCols: number }
): { layout: LayoutSnapshot; endY: number } {
  const { startY, maxCols } = options;
  const layout: LayoutSnapshot = {};
  
  let currentX = 0;
  let currentY = startY;
  let rowMaxH = 0;
  
  for (const field of fields) {
    const size = getRecommendedSize(field);
    
    // 换行检测
    if (currentX + size.w > maxCols) {
      currentX = 0;
      currentY += rowMaxH;
      rowMaxH = 0;
    }
    
    layout[field.id] = {
      x: currentX,
      y: currentY,
      w: size.w,
      h: size.h,
    };
    
    currentX += size.w;
    rowMaxH = Math.max(rowMaxH, size.h);
  }
  
  return {
    layout,
    endY: currentY + rowMaxH,
  };
}

/**
 * 创建前缀分组容器
 */
function createPrefixContainers(
  fields: FieldDefinition[],
  prefixGroups: Map<string, string[]>,
  options: { startX: number; startY: number; width: number }
): {
  containers: CanvasContainer[];
  layout: LayoutSnapshot;
  endY: number;
} {
  const { startX, startY, width } = options;
  const containers: CanvasContainer[] = [];
  const layout: LayoutSnapshot = {};
  
  let currentY = startY;
  
  // 按前缀分组创建容器
  for (const [prefix, fieldIds] of prefixGroups) {
    const groupFields = fields.filter(f => fieldIds.includes(f.id));
    if (groupFields.length === 0) continue;
    
    // 计算容器高度
    const containerH = Math.ceil(groupFields.length / 2) * 3 + 1;
    
    const container: CanvasContainer = {
      id: `container-${prefix}${Date.now()}`,
      name: prefix.replace(/_$/, '').toUpperCase(),
      layout: {
        x: startX,
        y: currentY,
        w: width,
        h: containerH,
      },
      fieldIds,
      scrollDirection: 'vertical',
      innerLayout: 'grid',
      style: {
        gap: 8,
        padding: 12,
        borderRadius: 8,
      },
    };
    
    containers.push(container);
    
    // 布局容器内字段
    let innerX = 0;
    let innerY = 0;
    for (const field of groupFields) {
      layout[field.id] = {
        x: startX + innerX * 6,
        y: currentY + innerY * 3,
        w: 6,
        h: 3,
      };
      innerX++;
      if (innerX >= 2) {
        innerX = 0;
        innerY++;
      }
    }
    
    currentY += containerH + 1;
  }
  
  // 处理未分组字段
  const groupedFieldIds = new Set([...prefixGroups.values()].flat());
  const ungroupedFields = fields.filter(f => !groupedFieldIds.has(f.id));
  
  if (ungroupedFields.length > 0) {
    const { layout: ungroupedLayout, endY } = layoutHorizontalCompact(
      ungroupedFields,
      { startY: currentY, maxCols: width }
    );
    
    // 调整 x 偏移
    for (const [fieldId, pos] of Object.entries(ungroupedLayout)) {
      layout[fieldId] = { ...pos, x: pos.x + startX };
    }
    
    currentY = endY;
  }
  
  return { containers, layout, endY: currentY };
}

/**
 * 生成推荐布局
 */
export function generateRecommendedLayout(
  fields: FieldDefinition[],
  categoryAssignments: Map<string, FieldCategory>,
  prefixGroups: Map<string, string[]>,
  options: Partial<LayoutGeneratorOptions> = {}
): {
  layout: LayoutSnapshot;
  containers: CanvasContainer[];
} {
  const opts = { ...DEFAULT_OPTIONS, ...options };
  const layout: LayoutSnapshot = {};
  const containers: CanvasContainer[] = [];
  
  // 按归属分组
  const categorizedFields: Record<FieldCategory, FieldDefinition[]> = {
    business: [],
    model: [],
    annotation: [],
    uncategorized: [],
  };
  
  fields.forEach(field => {
    const category = categoryAssignments.get(field.id) || 'uncategorized';
    categorizedFields[category].push(field);
  });
  
  let currentY = 0;
  
  // 1. 业务属性：顶部横向紧凑排列
  if (categorizedFields.business.length > 0) {
    const { layout: businessLayout, endY } = layoutHorizontalCompact(
      categorizedFields.business,
      { startY: currentY, maxCols: opts.maxCols }
    );
    Object.assign(layout, businessLayout);
    currentY = endY + 1;
  }
  
  // 2. 模型信息 + 标注内容：左右分栏
  const modelFields = categorizedFields.model;
  const annotationFields = categorizedFields.annotation;
  
  if (modelFields.length > 0 || annotationFields.length > 0) {
    const halfWidth = opts.maxCols / 2;
    
    // 左侧：模型信息
    if (modelFields.length > 0) {
      if (opts.containerEnabled) {
        const left = createPrefixContainers(modelFields, prefixGroups, {
          startX: 0,
          startY: currentY,
          width: halfWidth,
        });
        containers.push(...left.containers);
        Object.assign(layout, left.layout);
        currentY = Math.max(currentY, left.endY);
      } else {
        const { layout: leftLayout, endY } = layoutHorizontalCompact(
          modelFields,
          { startY: currentY, maxCols: halfWidth }
        );
        Object.assign(layout, leftLayout);
        currentY = Math.max(currentY, endY);
      }
    }
    
    // 右侧：标注内容
    if (annotationFields.length > 0) {
      if (opts.containerEnabled) {
        const right = createPrefixContainers(annotationFields, prefixGroups, {
          startX: halfWidth,
          startY: currentY - (modelFields.length > 0 ? currentY : 0),
          width: halfWidth,
        });
        containers.push(...right.containers);
        // 调整右侧布局的 Y 坐标
        for (const [fieldId, pos] of Object.entries(right.layout)) {
          layout[fieldId] = pos;
        }
        currentY = Math.max(currentY, right.endY);
      } else {
        const { layout: rightLayout, endY } = layoutHorizontalCompact(
          annotationFields,
          { startY: currentY, maxCols: halfWidth }
        );
        for (const [fieldId, pos] of Object.entries(rightLayout)) {
          layout[fieldId] = { ...pos, x: pos.x + halfWidth };
        }
        currentY = Math.max(currentY, endY);
      }
    }
    
    currentY += 1;
  }
  
  // 3. 未分类：底部平铺
  if (categorizedFields.uncategorized.length > 0) {
    const { layout: uncatLayout } = layoutHorizontalCompact(
      categorizedFields.uncategorized,
      { startY: currentY, maxCols: opts.maxCols }
    );
    Object.assign(layout, uncatLayout);
  }
  
  return { layout, containers };
}
```

---

## 五、UI 组件设计

### 5.1 字段管理器（FieldManagerDrawer）

**入口位置**：Review 视图工具栏新增「字段管理」按钮

**组件结构**：
```
src/components/
├── FieldManagerDrawer.tsx          # 字段管理器主组件
├── FieldManagerDrawer/
│   ├── CategorySection.tsx         # 归属分类区块
│   ├── FieldItem.tsx               # 字段项
│   ├── FieldConfigPopover.tsx      # 字段配置弹窗
│   └── RecommendLayoutButton.tsx   # 生成推荐布局按钮
```

**交互设计**：
- Drawer 从右侧滑入，宽度 400px
- 字段按归属分组展示，支持折叠
- 字段项可拖拽调整归属
- 点击字段项展开配置面板
- 底部固定「生成推荐布局」按钮

### 5.2 智能导入向导（ImportLayoutWizard）

**入口位置**：复用现有「导入布局」按钮，改为打开向导弹窗

**组件结构**：
```
src/components/
├── ImportLayoutWizard.tsx          # 导入向导主组件
├── ImportLayoutWizard/
│   ├── StepSourceSelect.tsx        # Step1: 选择来源
│   ├── StepFieldMapping.tsx        # Step2: 字段映射
│   ├── StepPreview.tsx             # Step3: 预览确认
│   └── MappingRow.tsx              # 映射行组件
```

**交互设计**：
- 分步向导，3 步完成
- 字段映射表格，左侧当前字段，右侧下拉选择模板字段
- 自动匹配字段高亮显示置信度
- 预览步骤显示布局缩略图

### 5.3 权限控制

| 组件 | Owner | Editor | Viewer |
|------|-------|--------|--------|
| 字段管理器入口 | ✓ 显示 | ✗ 隐藏 | ✗ 隐藏 |
| 字段配置编辑 | ✓ 可编辑 | ✗ 只读 | ✗ 不可见 |
| 生成推荐布局 | ✓ 可用 | ✓ 可用 | ✗ 不可用 |
| 导入向导 | ✓ 可用 | ✓ 可用（仅布局） | ✗ 不可用 |

---

## 六、API 设计

### 6.1 字段归属 API

```typescript
// GET /api/projects/:projectId/field-categories
// 获取项目字段归属配置
Response: {
  assignments: Record<string, FieldCategory>;
  prefixGroups: Record<string, string[]>;
}

// PUT /api/projects/:projectId/field-categories
// 保存字段归属配置
Request: {
  assignments: Record<string, FieldCategory>;
}
Response: { success: boolean }
```

### 6.2 布局模板 API

```typescript
// GET /api/projects/:projectId/layout-templates
// 获取可用布局模板列表
Response: {
  templates: Array<{
    id: string;
    name: string;
    scope: 'project' | 'workspace';
    createdBy: { userId: string; userName: string };
    updatedAt: string;
    fieldCount: number;
  }>;
}

// GET /api/layout-templates/:templateId
// 获取模板详情
Response: LayoutTemplate

// POST /api/projects/:projectId/layout-templates
// 保存当前布局为模板
Request: {
  name: string;
  description?: string;
  scope: 'project' | 'workspace';
}
Response: { templateId: string }
```

---

## 七、实施计划

### Phase 1：字段管理器 + 推荐布局（2 周）

**Week 1**
- [ ] 字段归属识别引擎实现
- [ ] 前缀分组检测算法
- [ ] FieldManagerDrawer UI 组件
- [ ] 字段归属拖拽调整

**Week 2**
- [ ] 推荐布局生成算法
- [ ] 一键生成布局功能
- [ ] 字段配置快捷编辑（复用 FieldConfigPanel）
- [ ] 归属配置持久化 API

**交付物**
- 字段管理器功能完整可用
- 可根据字段归属生成推荐布局

### Phase 2：智能导入向导（1.5 周）

**Week 3**
- [ ] 安装 Fuse.js 依赖：`npm install fuse.js`
- [ ] 字段映射算法实现（基于 Fuse.js）
- [ ] ImportLayoutWizard UI 组件
- [ ] 步骤1：来源选择（共享布局/本地文件）
- [ ] 步骤2：字段映射交互

**Week 4 (0.5)**
- [ ] 步骤3：预览确认
- [ ] 映射结果应用逻辑
- [ ] 边界情况处理

**交付物**
- 导入向导完整可用
- 支持智能字段映射

### Phase 3：优化与扩展（1 周，可选）

- [ ] 空间级模板共享
- [ ] 布局模板管理界面
- [ ] 性能优化（大字段数量场景）
- [ ] 用户引导提示

---

## 八、依赖清单

### 新增 npm 依赖

| 包名 | 版本 | 用途 | 体积 |
|------|------|------|------|
| `fuse.js` | ^7.1.0 | 字段名模糊匹配 | ~4KB gzipped |

### 现有依赖复用

| 包名 | 用途 |
|------|------|
| `react-grid-layout` | 拖拽布局（已安装） |
| `@radix-ui/react-dialog` | Drawer/Dialog 组件（已安装） |
| `lucide-react` | 图标（已安装） |

---

## 九、风险评估

| 风险 | 影响 | 概率 | 缓解措施 |
|------|------|------|---------|
| 字段命名不规范导致识别率低 | 中 | 中 | 提供手动调整入口，支持自定义规则 |
| 布局生成结果不符合预期 | 中 | 低 | 提供预览，用户确认后应用 |
| 大字段数量性能问题 | 低 | 低 | 分页/虚拟滚动，Fuse.js 索引优化 |
| 协作冲突（字段配置修改） | 中 | 中 | 复用现有 WebSocket 机制广播 |
| Fuse.js 匹配阈值调优 | 低 | 中 | 提供置信度显示，允许用户手动确认 |

---

## 十、验收标准

### Phase 1 验收
- [ ] 可在 Review 视图打开字段管理器
- [ ] 字段自动识别归属准确率 > 70%
- [ ] 可手动调整字段归属
- [ ] 一键生成推荐布局，布局合理

### Phase 2 验收
- [ ] 可从共享布局/本地文件导入
- [ ] 字段自动映射准确率 > 80%（基于 Fuse.js 测试）
- [ ] 可手动调整映射关系
- [ ] 预览效果与实际应用一致

---

## 十一、附录

### A. 参考竞品
- Airtable 字段分组
- Notion 数据库视图
- Retool 组件布局

### B. 开源工具参考
- [Fuse.js](https://fusejs.io/) - 模糊搜索库，用于字段映射
- [react-grid-layout](https://github.com/react-grid-layout/react-grid-layout) - 拖拽网格布局
- [alibaba/formily](https://github.com/alibaba/formily) - 动态表单方案参考
- [react-jsonschema-form](https://github.com/rjsf-team/react-jsonschema-form) - Schema 驱动表单

### C. 相关文档
- [PERMISSION_LOCK_DESIGN.md](./PERMISSION_LOCK_DESIGN.md) - 权限设计
- [COLLABORATION_OPTIMIZATION.md](./COLLABORATION_OPTIMIZATION.md) - 协作优化

### D. 更新记录
| 日期 | 版本 | 变更内容 |
|------|------|---------|
| 2025-12-24 | v1.0 | 初版方案 |
| 2025-12-24 | v1.1 | 完成开源调研，优化字段映射算法（采用 Fuse.js），新增依赖清单 |
