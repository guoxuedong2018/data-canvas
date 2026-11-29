# Review 布局生成器技术方案

> 版本：1.1.0  
> 更新时间：2024-12-24  
> 状态：开发完成，待集成

## 1. 模块定位

**布局生成器**是一个**解耦的独立模块**，作为 Build 模块（字段定义）与 Review 画布（CanvasView）之间的**中间衔接枢纽**。

```
┌─────────────────┐     ┌──────────────────────┐     ┌─────────────────┐
│   Build 模块    │ ◄─► │    布局生成器        │ ──► │  Review 画布    │
│  (字段定义)     │     │  (字段归属 → 布局)   │     │  (CanvasView)   │
└─────────────────┘     └──────────────────────┘     └─────────────────┘
     FieldDefinition[]       CanvasLayoutExport           渲染 & 交互
         ▲                        ▲                           │
         │                        │                           │
         └────────────────────────┴───────────────────────────┘
                        字段属性配置双向同步
```

### 核心职责

1. **字段归属分类**：将 Build 模块的字段按业务语义分类
2. **前缀提取与聚合**：识别模型字段前缀，自动聚合相关标注字段
3. **布局规则映射**：根据内置布局规则，生成符合画布规范的 JSON 配置
4. **容器嵌套生成**：支持父容器 → 子容器的嵌套结构
5. **增量更新支持**：字段归属/属性变更时，支持布局的增量更新

---

## 2. 布局配置来源（多入口架构）

Review 画布的布局配置支持多种来源，用户可根据场景选择：

```
                    ┌─────────────────────────────────┐
                    │        Review 画布布局配置       │
                    └─────────────────────────────────┘
                                    │
            ┌───────────────────────┼───────────────────────┐
            ▼                       ▼                       ▼
    ┌───────────────┐     ┌─────────────────┐     ┌─────────────────┐
    │  1️⃣ 导入方式   │     │  2️⃣ 布局生成器   │     │  3️⃣ 平台模板库  │
    │  (现有功能)    │     │  (本次新建)      │     │  (后续新增)     │
    └───────────────┘     └─────────────────┘     └─────────────────┘
            │                       │                       │
    ├── 本地文件导入         ├── 首次生成             ├── 社区共享模板
    ├── 项目内共享           ├── 增量更新             ├── 
    └──                     └── 字段属性同步         └── 
```

### 2.1 导入方式（现有）

- **本地文件导入**：从本地 JSON 文件导入布局配置
- **项目内共享**：使用其他成员配置好的布局

### 2.2 布局生成器（本次新建）

- **首次生成**：基于字段归属分类，自动生成初始布局
- **增量更新**：字段归属变更时，智能合并更新布局
- **属性同步**：字段属性配置变更时，同步到布局

### 2.3 平台模板库（后续新增）
- **社区共享模板**：不同项目下的所有共享模板

---

## 3. 字段归属分类

### 3.1 分类定义

```typescript
type FieldCategory = 
  | 'business-primary'   // 业务主要：左侧固定区（query、context 等核心输入）
  | 'business-secondary' // 业务次要：底部区域（tag、source 等辅助信息）
  | 'model'              // 模型：模型回复字段，字段名用于前缀提取
  | 'model-meta'         // 模型附属：链接等附属信息，布局在模型上方
  | 'annotation'         // 标注：标注字段，根据前缀聚合到对应模型组
  | 'uncategorized';     // 未分类：未归属的字段
```

### 3.2 分类规则

| 分类 | 用途 | 示例字段 | 布局位置 |
|------|------|----------|----------|
| `business-primary` | 核心业务输入 | query, context, instruction | 左侧容器 |
| `business-secondary` | 辅助业务信息 | tag, source, category | 底部容器 |
| `model` | 模型回复内容 | Gemini模型回复, GPT4_response | 子容器左侧 |
| `model-meta` | 模型附属信息 | Gemini_链接, GPT4_url | 子容器顶部（模型上方）|
| `annotation` | 标注评分字段 | Gemini_打分, GPT4_问题标签 | 子容器右侧纵向堆叠 |

### 3.3 前缀提取规则

从模型字段名提取前缀，用于聚合相关字段：

```typescript
// 支持的后缀模式（会被移除以提取前缀）
const suffixPatterns = [
  /模型回复$/, /回复$/, /输出$/, /生成$/, /回答$/,
  /_response$/i, /_output$/i, /_answer$/i,
  /Response$/, /Output$/, /Answer$/,
];

// 示例
"Gemini模型回复" → "Gemini"
"GPT4_response"  → "GPT4"
"CHATGPT51"      → "CHATGPT51"（无匹配后缀时保留原名）
```

### 3.4 标注字段匹配规则

标注字段通过以下模式匹配到对应模型组：

```typescript
// 匹配模式：前缀 + 分隔符
`${prefix}_`   // Gemini_打分
`${prefix}-`   // Gemini-score
`${prefix}.`   // Gemini.rating
`${prefix}vs`  // CHATGPT51vs46RL_GSB（特殊对比场景）
```

---

## 3. 内置布局规则（硬编码规范）

### 3.1 布局模式架构

布局模式采用**可扩展架构**设计，便于后期新增其他布局规则：

```typescript
// 布局模式类型
type LayoutMode = 'three-column' | 'two-column' | 'single-column';

// 布局模式配置接口
interface LayoutModeConfig {
  id: LayoutMode;
  name: string;
  description: string;
  supportedCategories: FieldCategory[];
  enabled: boolean;
}

// 内置布局模式列表
const LAYOUT_MODES: LayoutModeConfig[] = [
  {
    id: 'three-column',
    name: '三栏模式',
    description: '左侧业务主要 | 中间模型组（模型+标注聚合）| 底部业务次要',
    supportedCategories: ['business-primary', 'business-secondary', 'model', 'model-meta', 'annotation'],
    enabled: true,
  },
  // 可扩展其他模式...
];
```

### 3.2 三栏布局规则（默认）

**网格系统**：`COLS = 24`（24 列栅格）

```
┌────────────┬──────────────────────────────────────────────┐
│            │              标注容器 (w=18)                 │
│ 业务主要   │  ┌──────────┐ ┌──────────┐ ┌──────────┐     │
│  (w=6)     │  │ 模型组1  │ │ 模型组2  │ │ 模型组3  │ ... │
│            │  │ 子容器   │ │ 子容器   │ │ 子容器   │     │
│            │  └──────────┘ └──────────┘ └──────────┘     │
├────────────┴──────────────────────────────────────────────┤
│                    业务次要 (w=24)                        │
└───────────────────────────────────────────────────────────┘
```

**容器配置**：

| 容器 | 位置 | 尺寸 | 滚动方向 | 内部布局 |
|------|------|------|----------|----------|
| 业务主要 | x=0, y=0 | w=6, h=14 | vertical | column |
| 标注 | x=6, y=0 | w=18, h=14 | both | row |
| 业务次要 | x=0, y=14 | w=24, h=3 | horizontal | row |

### 3.3 子容器布局规则

每个模型组对应一个子容器，内部布局：

```
┌─────────────────────────────────────┐
│  模型附属信息 (w=12, h=3)           │  ← model-meta 字段
├─────────────────────┬───────────────┤
│                     │ 标注1 (w=9)   │
│  模型回复           ├───────────────┤
│  (w=12, h=18)       │ 标注2 (w=9)   │
│                     ├───────────────┤
│                     │ 标注3 (w=9)   │
│                     │    ...        │
└─────────────────────┴───────────────┘
```

**字段布局坐标**：

| 字段类型 | x | y | w | h | 说明 |
|----------|---|---|---|---|------|
| model-meta | 0 | 0 | 12 | 3 | 顶部左侧，可多个纵向堆叠 |
| model | 0 | metaHeight | 12 | 18+ | 左侧，高度自适应 |
| annotation | 12 | idx*3 | 9 | 3 | 右侧纵向堆叠 |

### 3.4 新增布局规则指南

如需新增布局规则，按以下步骤：

1. **定义布局模式**：在 `LAYOUT_MODES` 数组中添加配置
2. **实现生成函数**：在 `generateCanvasLayoutExport` 中添加分支逻辑
3. **定义容器结构**：指定顶层容器和子容器的布局规则
4. **字段映射规则**：定义各分类字段在容器内的位置

```typescript
// 示例：新增双栏布局
if (layoutMode === 'two-column') {
  // 左侧：业务字段
  containers.push({
    id: 'container-business',
    name: '业务信息',
    layout: { x: 0, y: 0, w: 8, h: 16 },
    // ...
  });
  
  // 右侧：模型+标注
  containers.push({
    id: 'container-model',
    name: '模型评测',
    layout: { x: 8, y: 0, w: 16, h: 16 },
    // ...
  });
}
```

---

## 4. 输出格式规范（CanvasLayoutExport）

### 4.1 完整结构定义

```typescript
interface CanvasLayoutExport {
  // 字段定义列表
  fields: ExportField[];
  
  // 独立字段布局（未归入容器的字段）
  layout: Record<string, { x: number; y: number; w: number; h: number }>;
  
  // 容器列表
  containers: ExportContainer[];
  
  // 导出时间戳
  exportedAt: string;
  
  // 扩展元信息
  meta?: {
    version: string;
    layoutMode: LayoutMode;
    fieldCategoryMap: Record<string, FieldCategory>;
  };
}
```

### 4.2 字段定义（ExportField）

```typescript
interface ExportField {
  id: string;           // 字段唯一标识
  name: string;         // 字段名称
  type: string;         // 字段类型：text, longText, number, select, url...
  componentType?: string; // 组件类型：textarea（用于 longText）
  width?: number;       // 可选宽度
  isPinned?: boolean;   // 是否固定
  options?: string[];   // select 类型的选项
  config?: Record<string, unknown>; // 扩展配置
}
```

### 4.3 容器定义（ExportContainer）

```typescript
interface ExportContainer {
  id: string;           // 容器唯一标识
  name: string;         // 容器名称
  
  // 容器在画布中的布局位置
  layout: { 
    x: number;  // 起始列（0-23）
    y: number;  // 起始行
    w: number;  // 宽度（列数）
    h: number;  // 高度（行数）
  };
  
  // 容器内的字段
  fieldIds: string[];
  fieldLayouts?: ContainerFieldLayout[];
  
  // 滚动与布局
  scrollDirection: 'horizontal' | 'vertical' | 'both' | 'none';
  innerLayout?: 'row' | 'column' | 'grid';
  
  // 样式配置
  style?: {
    backgroundColor?: string;
    borderColor?: string;
    borderRadius?: number;
    padding?: number;
    gap?: number;
  };
  
  // 子容器支持（嵌套）
  childContainerIds?: string[];
  childContainerLayouts?: ChildContainerLayout[];
  parentContainerId?: string;  // 标识此容器是子容器
}
```

### 4.4 容器内字段布局（ContainerFieldLayout）

```typescript
interface ContainerFieldLayout {
  fieldId: string;  // 对应的字段 ID
  x: number;        // 容器内相对 x 位置
  y: number;        // 容器内相对 y 位置
  w: number;        // 宽度
  h: number;        // 高度
}
```

### 4.5 子容器布局（ChildContainerLayout）

```typescript
interface ChildContainerLayout {
  containerId: string;  // 子容器 ID
  x: number;            // 在父容器内的 x 位置
  y: number;            // 在父容器内的 y 位置
  w: number;            // 宽度
  h: number;            // 高度
}
```

---

## 5. 与 Review 画布集成

### 5.1 数据流（双向同步）

```
┌─────────────────────────────────────────────────────────────────────────┐
│                          字段属性配置（双入口）                          │
│                                                                         │
│    Build 模块                                      Review 模块          │
│   ┌──────────┐                                   ┌──────────┐          │
│   │ 字段配置  │◄─────────── 双向同步 ───────────►│ 字段配置  │          │
│   │  面板    │                                   │  面板    │          │
│   └────┬─────┘                                   └────┬─────┘          │
│        │                                              │                │
│        ▼                                              ▼                │
│   FieldDefinition[]                            CanvasLayoutExport      │
│        │                                              ▲                │
│        │              ┌──────────────────┐            │                │
│        └─────────────►│   布局生成器     ├────────────┘                │
│                       │  (首次/增量更新)  │                             │
│                       └──────────────────┘                             │
└─────────────────────────────────────────────────────────────────────────┘
```

### 5.2 字段属性配置同步

**设计原则**：Build 和 Review 模块都可以配置字段属性，变更实时同步。

```typescript
// 字段属性配置接口
interface FieldConfig {
  id: string;
  name: string;
  type: FieldType;
  
  // 通用配置
  required?: boolean;
  readOnly?: boolean;
  defaultValue?: unknown;
  
  // 类型特定配置
  options?: string[];           // select 类型
  maxLength?: number;           // text 类型
  min?: number;                 // number 类型
  max?: number;                 // number 类型
  placeholder?: string;         // 输入框提示
  
  // 布局相关配置
  category?: FieldCategory;     // 字段归属（用于布局生成）
  componentType?: string;       // 渲染组件类型
  width?: number;               // 自定义宽度
}
```

**同步机制**：

| 配置项 | Build 入口 | Review 入口 | 同步方式 |
|--------|------------|-------------|----------|
| 字段名称 | ✅ | ❌ | Build → Review |
| 字段类型 | ✅ | ❌ | Build → Review |
| 选项列表 | ✅ | ✅ | 双向同步 |
| 默认值 | ✅ | ✅ | 双向同步 |
| 字段归属 | ❌ | ✅ | Review 专属 |
| 组件类型 | ❌ | ✅ | Review 专属 |
| 布局宽高 | ❌ | ✅ | Review 专属 |

### 5.3 布局更新策略

#### 首次生成

用户导入数据后，首次配置布局：

```typescript
// 首次生成流程
async function generateInitialLayout(projectId: string) {
  // 1. 获取 Build 模块字段定义
  const fields = await getProjectFields(projectId);
  
  // 2. 用户配置字段归属（穿梭框 UI）
  const categoryMap = await showCategoryConfigDialog(fields);
  
  // 3. 生成布局配置
  const layout = generateCanvasLayout(fields, categoryMap, 'three-column');
  
  // 4. 保存到项目
  await saveCanvasLayout(projectId, layout);
  
  // 5. 持久化字段归属配置（便于后续增量更新）
  await saveFieldCategoryMap(projectId, categoryMap);
}
```

#### 增量更新

字段归属或属性变更时，智能合并更新布局：

```typescript
// 增量更新场景
enum UpdateTrigger {
  FIELD_ADDED,           // 新增字段
  FIELD_REMOVED,         // 删除字段
  CATEGORY_CHANGED,      // 字段归属变更
  CONFIG_CHANGED,        // 字段属性变更
  LAYOUT_MODE_CHANGED,   // 布局模式变更
}

// 增量更新流程
async function updateLayout(
  projectId: string,
  trigger: UpdateTrigger,
  changedFields: string[]
) {
  // 1. 获取当前布局
  const currentLayout = await getCanvasLayout(projectId);
  
  // 2. 获取最新字段定义
  const fields = await getProjectFields(projectId);
  const categoryMap = await getFieldCategoryMap(projectId);
  
  // 3. 根据触发类型执行不同策略
  let newLayout: CanvasLayoutExport;
  
  switch (trigger) {
    case UpdateTrigger.FIELD_ADDED:
      // 新字段默认归入 uncategorized，提示用户配置
      newLayout = addFieldsToLayout(currentLayout, changedFields);
      break;
      
    case UpdateTrigger.FIELD_REMOVED:
      // 从布局中移除字段，保留容器结构
      newLayout = removeFieldsFromLayout(currentLayout, changedFields);
      break;
      
    case UpdateTrigger.CATEGORY_CHANGED:
      // 重新分配字段到对应容器
      newLayout = reassignFieldsInLayout(currentLayout, categoryMap, changedFields);
      break;
      
    case UpdateTrigger.CONFIG_CHANGED:
      // 更新字段配置，保留布局位置
      newLayout = updateFieldsConfig(currentLayout, fields, changedFields);
      break;
      
    case UpdateTrigger.LAYOUT_MODE_CHANGED:
      // 完全重新生成布局
      newLayout = generateCanvasLayout(fields, categoryMap, newLayoutMode);
      break;
  }
  
  // 4. 保存更新后的布局
  await saveCanvasLayout(projectId, newLayout);
}
```

#### 冲突处理

当 Build 和 Review 同时修改时的处理策略：

```typescript
// 冲突检测与处理
interface ConflictResolution {
  strategy: 'build-wins' | 'review-wins' | 'merge' | 'ask-user';
  fieldId: string;
  buildValue: unknown;
  reviewValue: unknown;
}

// 默认策略
const DEFAULT_CONFLICT_STRATEGIES: Record<string, string> = {
  'name': 'build-wins',       // 字段名以 Build 为准
  'type': 'build-wins',       // 字段类型以 Build 为准
  'options': 'merge',         // 选项列表合并
  'category': 'review-wins',  // 归属以 Review 为准
  'layout': 'review-wins',    // 布局以 Review 为准
};
```

### 5.4 Review 模块字段配置入口

在 Review 画布中新增字段属性配置入口：

```typescript
// Review 字段配置面板
interface ReviewFieldConfigPanel {
  // 基础信息（只读，来自 Build）
  fieldId: string;
  fieldName: string;
  fieldType: string;
  
  // 可编辑配置
  category: FieldCategory;        // 字段归属
  componentType: string;          // 渲染组件
  displayOptions: {
    width?: number;
    height?: number;
    hidden?: boolean;
    readOnly?: boolean;
  };
  
  // 类型特定配置（双向同步到 Build）
  options?: string[];             // select 选项
  placeholder?: string;
  defaultValue?: unknown;
}
```

**UI 入口位置**：

1. **容器内右键菜单** → "配置字段属性"
2. **字段组件右上角** → 设置图标
3. **顶部工具栏** → "字段管理" 按钮

### 5.5 集成接口

```typescript
// CanvasView 提供的接口
interface CanvasViewAPI {
  // 导入布局（首次生成或完全替换）
  importLayoutData(data: CanvasLayoutExport): void;
  
  // 导出当前布局
  exportLayoutData(): CanvasLayoutExport;
  
  // 增量更新
  addFields(fields: ExportField[], category?: FieldCategory): void;
  removeFields(fieldIds: string[]): void;
  updateFieldConfig(fieldId: string, config: Partial<FieldConfig>): void;
  moveFieldToCategory(fieldId: string, category: FieldCategory): void;
  
  // 字段配置变更回调
  onFieldConfigChange?: (fieldId: string, config: FieldConfig) => void;
}
```

---

## 6. 文件结构

```
src/
├── app/
│   └── debug/
│       └── layout-enhance/
│           └── page.tsx        # 布局生成器测试页面（当前实现）
├── lib/
│   └── layoutGenerator.ts      # 【待抽取】布局生成器核心逻辑
├── types/
│   └── layout.ts               # 【待抽取】布局相关类型定义
└── components/
    └── CanvasView.tsx          # Review 画布组件
```

### 6.1 待办：模块抽取

当前实现在 `debug/layout-enhance/page.tsx` 中，集成时需抽取为独立模块：

```typescript
// src/lib/layoutGenerator.ts
export function generateCanvasLayout(
  fields: FieldDefinition[],
  categoryMap: Record<string, FieldCategory>,
  layoutMode: LayoutMode = 'three-column'
): CanvasLayoutExport;

export function extractPrefixFromModelField(name: string): string;
export function buildModelGroups(fields: FieldWithCategory[]): ModelGroup[];
```

---

## 7. 扩展计划

### 7.1 P1 - 基础集成（本次迭代）
- [ ] 抽取布局生成器为独立模块 `src/lib/layoutGenerator.ts`
- [ ] 集成到 Review 模块（布局配置入口）
- [ ] 字段归属配置持久化（项目级存储）
- [ ] Review 模块字段属性配置入口
- [ ] Build ↔ Review 字段属性双向同步

### 7.2 P2 - 增量更新
- [ ] 字段新增/删除的布局增量更新
- [ ] 字段归属变更时的智能合并
- [ ] 冲突检测与处理策略
- [ ] 变更历史记录

### 7.3 P3 - 平台模板库
- [ ] 官方预设布局模板
- [ ] 模板导入/导出
- [ ] 社区模板共享
- [ ] 企业级模板管理

### 7.4 P4 - 高级功能
- [ ] AI 智能归类推荐（基于字段名语义分析）
- [ ] 自定义布局模式
- [ ] 多布局方案切换
- [ ] 响应式布局适配

---

## 8. UI 交互设计规范

> 确保与平台现有功能风格一致，以下为测试页面验证通过的交互细节。

### 8.1 整体页面结构

```
┌─────────────────────────────────────────────────────────────────┐
│  📊 布局模式选择                                                 │
│  ┌──────────┐ ┌──────────┐ ┌──────────┐                        │
│  │ 三栏模式 │ │ 双栏模式 │ │ 单栏模式 │  ← 卡片式单选           │
│  │  (启用)  │ │ (规划中) │ │ (规划中) │                        │
│  └──────────┘ └──────────┘ └──────────┘                        │
├─────────────────────────────────────────────────────────────────┤
│  � 数据来源：当前项目 Build 字段              字段数: 47        │
│  （自动读取，无需手动导入）                                      │
├─────────────────────────────────────────────────────────────────┤
│  ┌─────────────┬─────────────┬─────────────┐                   │
│  │ 1️⃣ 字段归属  │ 2️⃣ 聚合预览  │ 3️⃣ 配置预览  │  ← Tabs 切换    │
│  └─────────────┴─────────────┴─────────────┘                   │
│                                                                 │
│  [Tab 内容区]                                                   │
│                                                                 │
├─────────────────────────────────────────────────────────────────┤
│                              [取消]  [✅ 更新布局]  ← 底部操作栏  │
└─────────────────────────────────────────────────────────────────┘
```

### 8.2 字段归属配置（穿梭框交互）

**核心设计**：左右分栏穿梭框，清晰区分已归类/未归类字段。

```
┌──────────────────────────────┬──────────────────────────────┐
│  📋 未分类字段         [47]  │  📁 已归类字段          [0]  │
├──────────────────────────────┼──────────────────────────────┤
│ 已选 [3] [全选] [清空]       │                              │
│ ─────────────────────        │  ┌─ 业务主要 ───────── [2] ┐ │
│ 归入: [业务主要] [业务次要]  │  │ ☐ query          [✕]   │ │
│       [模型] [模型附属]      │  │ ☐ context        [✕]   │ │
│       [标注]                 │  └────────────────────────┘ │
├──────────────────────────────┤  ┌─ 模型 ─────────── [3] ─┐ │
│ ☑ 抓取人          text      │  │ ☐ Gemini模型回复  [✕]  │ │
│ ☐ session_id      text      │  │   └ 前缀: Gemini       │ │
│ ☐ 分类            select    │  │ ☐ GPT4_response   [✕]  │ │
│ ☐ 类型            text      │  │   └ 前缀: GPT4         │ │
│ ...                          │  └────────────────────────┘ │
│                              │  ┌─ 标注 ─────────── [6] ─┐ │
│                              │  │ ☐ Gemini_打分    [✕]   │ │
│                              │  │ ☐ Gemini_问题标签 [✕]  │ │
│                              │  │ ☐ GPT4_打分      [✕]   │ │
│                              │  └────────────────────────┘ │
└──────────────────────────────┴──────────────────────────────┘
```

**交互细节**：

| 操作 | 交互方式 | 说明 |
|------|----------|------|
| 选择字段 | 点击行 / 复选框 | 支持多选 |
| 全选未分类 | 点击「全选」按钮 | 仅选择未分类列表 |
| 批量归类 | 选中后点击分类按钮 | 所有选中字段移至对应分类 |
| 移除归类 | 点击字段右侧 ✕ | 字段移回未分类列表 |
| 前缀预览 | 模型字段自动显示 | Badge 样式展示提取的前缀 |

**状态标识**：

- 选中状态：行背景 `bg-purple-50`
- 悬停状态：行背景 `hover:bg-gray-50`
- 分类色块：各分类使用独立配色（与平台 Badge 组件一致）

### 8.3 分类配色规范

保持与平台现有设计系统一致：

| 分类 | 背景色 | 文字色 | 示例 |
|------|--------|--------|------|
| 业务主要 | `bg-blue-100` | `text-blue-800` | ![](https://via.placeholder.com/60x20/DBEAFE/1E40AF?text=业务主要) |
| 业务次要 | `bg-cyan-100` | `text-cyan-800` | ![](https://via.placeholder.com/60x20/CFFAFE/155E75?text=业务次要) |
| 模型 | `bg-purple-100` | `text-purple-800` | ![](https://via.placeholder.com/60x20/F3E8FF/6B21A8?text=模型) |
| 模型附属 | `bg-orange-100` | `text-orange-800` | ![](https://via.placeholder.com/60x20/FFEDD5/9A3412?text=模型附属) |
| 标注 | `bg-green-100` | `text-green-800` | ![](https://via.placeholder.com/60x20/DCFCE7/166534?text=标注) |
| 未分类 | `bg-gray-100` | `text-gray-600` | ![](https://via.placeholder.com/60x20/F3F4F6/4B5563?text=未分类) |

### 8.4 聚合预览

**前缀提取结果**：

```
┌─────────────────────────────────────────────────────────────────┐
│ 🔍 前缀提取结果                                                  │
├─────────────────────────────────────────────────────────────────┤
│ [Gemini] ← Gemini模型回复 | 匹配 1 个附属字段 | 匹配 3 个标注字段 │
│ [GPT4]   ← GPT4_response  | 匹配 1 个附属字段 | 匹配 3 个标注字段 │
│ [Claude] ← Claude回复     | 匹配 0 个附属字段 | 匹配 2 个标注字段 │
└─────────────────────────────────────────────────────────────────┘
```

**模型组预览**：

```
┌─────────────────────────────────────────────────────────────────┐
│ 🤖 模型组（中间）                                                │
├─────────────────────────────────────────────────────────────────┤
│ ┌─────────────────────────────────────────────────────────────┐ │
│ │ [Gemini]                                                    │ │
│ │ 模型字段: Gemini模型回复                                     │ │
│ │ 附属信息: Gemini_链接                                        │ │
│ │ 聚合标注: Gemini_打分, Gemini_问题标签, Gemini_备注          │ │
│ └─────────────────────────────────────────────────────────────┘ │
│ ┌─────────────────────────────────────────────────────────────┐ │
│ │ [GPT4]                                                      │ │
│ │ ...                                                         │ │
│ └─────────────────────────────────────────────────────────────┘ │
└─────────────────────────────────────────────────────────────────┘
```

### 8.5 配置预览与更新

**JSON 预览**（只读，供用户确认）：

```
┌─────────────────────────────────────────────────────────────────┐
│ 📄 布局配置预览                                                  │
├─────────────────────────────────────────────────────────────────┤
│ {                                                     ▲         │
│   "fields": [...],                                    │ 滚动    │
│   "layout": {},                                       │         │
│   "containers": [...]                                 ▼         │
│ }                                                               │
├─────────────────────────────────────────────────────────────────┤
│ 💡 点击「更新布局」将此配置应用到当前项目的 Review 画布           │
└─────────────────────────────────────────────────────────────────┘
```

**底部操作栏**：

| 按钮 | 功能 | 说明 |
|------|------|------|
| 取消 | 关闭弹窗 | 不保存任何变更 |
| ✅ 更新布局 | 应用配置到画布 | 覆盖当前项目 Review 布局 |

**更新确认**：

```typescript
// 点击「更新布局」时的处理逻辑
async function handleUpdateLayout() {
  const layoutConfig = generateCanvasLayout(fields, categoryMap, layoutMode);
  
  // 1. 保存字段归属配置（持久化）
  await saveFieldCategoryMap(projectId, categoryMap);
  
  // 2. 更新 Review 画布布局
  await updateCanvasLayout(projectId, layoutConfig);
  
  // 3. 刷新画布渲染
  canvasView.importLayoutData(layoutConfig);
  
  // 4. 提示成功
  toast.success('布局已更新');
  
  // 5. 关闭弹窗
  closeDialog();
}
```

### 8.6 分类说明提示

页面顶部常驻分类说明卡片（`bg-amber-50`）：

```
┌─────────────────────────────────────────────────────────────────┐
│ 📌 分类说明：                                                    │
│ • 业务主要：左侧固定区（query、context 等核心输入）               │
│ • 业务次要：底部区域（tag、source 等辅助信息）                    │
│ • 模型：模型回复字段，字段名用于前缀提取                          │
│ • 模型附属：模型附属信息（如链接），布局在模型上方                 │
│ • 标注：标注字段，根据前缀自动聚合到对应模型组                     │
└─────────────────────────────────────────────────────────────────┘
```

### 8.7 集成到 Review 模块的入口设计

**入口位置**：Review 画布顶部工具栏

```
┌─────────────────────────────────────────────────────────────────┐
│ 📊 Review 画布                                                   │
├─────────────────────────────────────────────────────────────────┤
│ [◀ 上一条] [1/100] [下一条 ▶]  │  [📐 布局配置 ▼]  [⚙️ 设置]   │
│                                │   ├─ 📤 导入布局              │
│                                │   ├─ 🔧 布局生成器 ← 新增入口  │
│                                │   └─ 📚 模板库 (规划中)       │
└─────────────────────────────────────────────────────────────────┘
```

**弹窗/抽屉形式**：

- 使用 `Sheet` 组件（从右侧滑出）
- 宽度：`w-[800px]` 或 `50vw`
- 包含：字段归属配置 + 聚合预览 + 配置预览
- 底部固定操作栏：[取消] [✅ 更新布局]

### 8.8 响应式适配

| 屏幕宽度 | 穿梭框布局 | 说明 |
|----------|------------|------|
| ≥ 1024px | 左右分栏 | 默认布局 |
| < 1024px | 上下堆叠 | 未分类在上，已归类在下 |
| < 768px | 折叠模式 | 通过 Tab 切换左右区域 |

---

## 附录：示例输出

```json
{
  "fields": [
    { "id": "f1", "name": "query", "type": "longText" },
    { "id": "f2", "name": "Gemini模型回复", "type": "longText" },
    { "id": "f3", "name": "Gemini_打分", "type": "number" }
  ],
  "layout": {},
  "containers": [
    {
      "id": "container-primary",
      "name": "业务主要",
      "layout": { "x": 0, "y": 0, "w": 6, "h": 14 },
      "fieldIds": ["f1"],
      "fieldLayouts": [{ "fieldId": "f1", "x": 0, "y": 0, "w": 9, "h": 2 }],
      "scrollDirection": "vertical",
      "innerLayout": "column"
    },
    {
      "id": "container-annotation",
      "name": "标注",
      "layout": { "x": 6, "y": 0, "w": 18, "h": 14 },
      "fieldIds": [],
      "scrollDirection": "both",
      "innerLayout": "row",
      "childContainerIds": ["container-model-Gemini"],
      "childContainerLayouts": [
        { "containerId": "container-model-Gemini", "x": 0, "y": 0, "w": 21, "h": 14 }
      ]
    },
    {
      "id": "container-model-Gemini",
      "name": "Gemini",
      "layout": { "x": 0, "y": 0, "w": 6, "h": 3 },
      "fieldIds": ["f2", "f3"],
      "fieldLayouts": [
        { "fieldId": "f2", "x": 0, "y": 0, "w": 12, "h": 18 },
        { "fieldId": "f3", "x": 12, "y": 0, "w": 9, "h": 3 }
      ],
      "scrollDirection": "vertical",
      "innerLayout": "column",
      "parentContainerId": "container-annotation"
    }
  ],
  "exportedAt": "2024-12-24T10:00:00.000Z",
  "meta": {
    "version": "1.0.0",
    "layoutMode": "three-column",
    "fieldCategoryMap": {
      "f1": "business-primary",
      "f2": "model",
      "f3": "annotation"
    }
  }
}
```
