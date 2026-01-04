# Review 画布 JSON 参数结构文档

> 版本：1.0.0  
> 更新时间：2024-12-24  
> 适用组件：`CanvasView.tsx`

## 概述

Review 画布（CanvasView）采用 JSON 配置驱动渲染，支持通过 `importLayoutData` 方法导入布局配置。本文档详细描述 JSON 参数结构，便于研发人员理解和开发。

---

## 1. 顶层结构

```typescript
interface CanvasLayoutExport {
  fields: ExportField[];                    // 字段定义列表
  layout: Record<string, FieldLayout>;      // 独立字段布局
  containers: ExportContainer[];            // 容器列表
  exportedAt: string;                       // 导出时间戳 (ISO 8601)
  meta?: LayoutMeta;                        // 扩展元信息
}
```

| 字段 | 类型 | 必填 | 说明 |
|------|------|------|------|
| `fields` | `ExportField[]` | ✅ | 所有字段的定义 |
| `layout` | `Record<string, FieldLayout>` | ✅ | 未归入容器的独立字段布局 |
| `containers` | `ExportContainer[]` | ✅ | 容器配置列表 |
| `exportedAt` | `string` | ✅ | 导出时间戳 |
| `meta` | `LayoutMeta` | ❌ | 元信息（版本、布局模式等）|

---

## 2. 字段定义（ExportField）

```typescript
interface ExportField {
  id: string;
  name: string;
  type: string;
  componentType?: string;
  width?: number;
  isPinned?: boolean;
  options?: string[];
  config?: Record<string, unknown>;
}
```

### 字段说明

| 字段 | 类型 | 必填 | 说明 |
|------|------|------|------|
| `id` | `string` | ✅ | 字段唯一标识，全局唯一 |
| `name` | `string` | ✅ | 字段显示名称 |
| `type` | `string` | ✅ | 字段类型（见类型枚举）|
| `componentType` | `string` | ❌ | 渲染组件类型，覆盖默认 |
| `width` | `number` | ❌ | 自定义宽度（像素）|
| `isPinned` | `boolean` | ❌ | 是否固定显示 |
| `options` | `string[]` | ❌ | select 类型的选项列表 |
| `config` | `object` | ❌ | 扩展配置 |

### 字段类型枚举

| type | 说明 | 默认组件 |
|------|------|----------|
| `text` | 短文本 | Input |
| `longText` | 长文本 | Textarea |
| `number` | 数字 | NumberInput |
| `select` | 单选 | Select |
| `multiSelect` | 多选 | MultiSelect |
| `checkbox` | 复选框 | Checkbox |
| `date` | 日期 | DatePicker |
| `url` | 链接 | Link |
| `image` | 图片 | ImageViewer |
| `file` | 文件 | FileUpload |

### 示例

```json
{
  "id": "field_query",
  "name": "用户问题",
  "type": "longText",
  "componentType": "textarea",
  "config": {
    "placeholder": "请输入问题...",
    "maxLength": 2000
  }
}
```

---

## 3. 字段布局（FieldLayout）

```typescript
interface FieldLayout {
  x: number;    // 起始列位置 (0-23)
  y: number;    // 起始行位置
  w: number;    // 宽度（列数）
  h: number;    // 高度（行数）
}
```

### 栅格系统

- **总列数**：24 列（COLS = 24）
- **行高**：约 40px（可配置）
- **间距**：默认 8px

### 示例

```json
{
  "field_query": { "x": 0, "y": 0, "w": 12, "h": 4 },
  "field_context": { "x": 12, "y": 0, "w": 12, "h": 4 }
}
```

---

## 4. 容器定义（ExportContainer）

```typescript
interface ExportContainer {
  // 基础属性
  id: string;
  name: string;
  
  // 布局位置
  layout: {
    x: number;
    y: number;
    w: number;
    h: number;
  };
  
  // 包含的字段
  fieldIds: string[];
  fieldLayouts?: ContainerFieldLayout[];
  
  // 滚动与内部布局
  scrollDirection: 'horizontal' | 'vertical' | 'both' | 'none';
  innerLayout?: 'row' | 'column' | 'grid';
  
  // 样式
  style?: ContainerStyle;
  
  // 子容器（嵌套支持）
  childContainerIds?: string[];
  childContainerLayouts?: ChildContainerLayout[];
  parentContainerId?: string;
}
```

### 4.1 基础属性

| 字段 | 类型 | 必填 | 说明 |
|------|------|------|------|
| `id` | `string` | ✅ | 容器唯一标识 |
| `name` | `string` | ✅ | 容器显示名称 |

### 4.2 布局位置

| 字段 | 类型 | 说明 |
|------|------|------|
| `layout.x` | `number` | 起始列（0-23）|
| `layout.y` | `number` | 起始行 |
| `layout.w` | `number` | 宽度（列数）|
| `layout.h` | `number` | 高度（行数）|

### 4.3 字段配置

| 字段 | 类型 | 说明 |
|------|------|------|
| `fieldIds` | `string[]` | 容器内字段 ID 列表 |
| `fieldLayouts` | `ContainerFieldLayout[]` | 字段在容器内的布局 |

### 4.4 滚动与布局

| 字段 | 可选值 | 说明 |
|------|--------|------|
| `scrollDirection` | `horizontal`, `vertical`, `both`, `none` | 滚动方向 |
| `innerLayout` | `row`, `column`, `grid` | 内部排列方式 |

### 4.5 样式配置

```typescript
interface ContainerStyle {
  backgroundColor?: string;  // 背景色
  borderColor?: string;      // 边框色
  borderRadius?: number;     // 圆角（px）
  padding?: number;          // 内边距（px）
  gap?: number;              // 子元素间距（px）
}
```

### 4.6 子容器支持

用于实现容器嵌套（最多 1 级）：

| 字段 | 类型 | 说明 |
|------|------|------|
| `childContainerIds` | `string[]` | 子容器 ID 列表 |
| `childContainerLayouts` | `ChildContainerLayout[]` | 子容器在父容器内的布局 |
| `parentContainerId` | `string` | 标识此容器为子容器 |

---

## 5. 容器内字段布局（ContainerFieldLayout）

```typescript
interface ContainerFieldLayout {
  fieldId: string;
  x: number;      // 容器内相对 x
  y: number;      // 容器内相对 y
  w: number;      // 宽度
  h: number;      // 高度
}
```

**注意**：坐标相对于容器内部，非全局坐标。

### 示例

```json
{
  "fieldLayouts": [
    { "fieldId": "f1", "x": 0, "y": 0, "w": 12, "h": 3 },
    { "fieldId": "f2", "x": 0, "y": 3, "w": 12, "h": 18 },
    { "fieldId": "f3", "x": 12, "y": 0, "w": 9, "h": 3 }
  ]
}
```

---

## 6. 子容器布局（ChildContainerLayout）

```typescript
interface ChildContainerLayout {
  containerId: string;  // 子容器 ID
  x: number;            // 父容器内 x 位置
  y: number;            // 父容器内 y 位置
  w: number;            // 宽度
  h: number;            // 高度
}
```

### 示例

```json
{
  "childContainerLayouts": [
    { "containerId": "child-1", "x": 0, "y": 0, "w": 21, "h": 14 },
    { "containerId": "child-2", "x": 21, "y": 0, "w": 21, "h": 14 }
  ]
}
```

---

## 7. 元信息（LayoutMeta）

```typescript
interface LayoutMeta {
  version: string;                              // 版本号
  layoutMode: LayoutMode;                       // 布局模式
  fieldCategoryMap: Record<string, FieldCategory>; // 字段归属映射
}
```

### 示例

```json
{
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

---

## 8. 完整示例

```json
{
  "fields": [
    {
      "id": "query",
      "name": "用户问题",
      "type": "longText",
      "componentType": "textarea"
    },
    {
      "id": "gemini_response",
      "name": "Gemini模型回复",
      "type": "longText",
      "componentType": "textarea"
    },
    {
      "id": "gemini_link",
      "name": "Gemini_链接",
      "type": "url"
    },
    {
      "id": "gemini_score",
      "name": "Gemini_打分",
      "type": "number"
    },
    {
      "id": "gemini_tag",
      "name": "Gemini_问题标签",
      "type": "select",
      "options": ["优秀", "良好", "一般", "较差"]
    },
    {
      "id": "source",
      "name": "数据来源",
      "type": "text"
    }
  ],
  
  "layout": {},
  
  "containers": [
    {
      "id": "container-primary",
      "name": "业务主要",
      "layout": { "x": 0, "y": 0, "w": 6, "h": 14 },
      "fieldIds": ["query"],
      "fieldLayouts": [
        { "fieldId": "query", "x": 0, "y": 0, "w": 9, "h": 4 }
      ],
      "scrollDirection": "vertical",
      "innerLayout": "column",
      "style": {
        "padding": 12,
        "gap": 12,
        "borderRadius": 8
      }
    },
    {
      "id": "container-annotation",
      "name": "标注",
      "layout": { "x": 6, "y": 0, "w": 18, "h": 14 },
      "fieldIds": [],
      "scrollDirection": "both",
      "innerLayout": "row",
      "style": {
        "gap": 12,
        "padding": 12,
        "borderRadius": 8
      },
      "childContainerIds": ["container-model-Gemini"],
      "childContainerLayouts": [
        { "containerId": "container-model-Gemini", "x": 0, "y": 0, "w": 21, "h": 14 }
      ]
    },
    {
      "id": "container-model-Gemini",
      "name": "Gemini",
      "layout": { "x": 0, "y": 0, "w": 6, "h": 3 },
      "fieldIds": ["gemini_link", "gemini_response", "gemini_score", "gemini_tag"],
      "fieldLayouts": [
        { "fieldId": "gemini_link", "x": 0, "y": 0, "w": 12, "h": 3 },
        { "fieldId": "gemini_response", "x": 0, "y": 3, "w": 12, "h": 18 },
        { "fieldId": "gemini_score", "x": 12, "y": 0, "w": 9, "h": 3 },
        { "fieldId": "gemini_tag", "x": 12, "y": 3, "w": 9, "h": 3 }
      ],
      "scrollDirection": "vertical",
      "innerLayout": "column",
      "style": {
        "gap": 8,
        "padding": 8,
        "borderRadius": 6
      },
      "parentContainerId": "container-annotation"
    },
    {
      "id": "container-secondary",
      "name": "业务次要",
      "layout": { "x": 0, "y": 14, "w": 24, "h": 3 },
      "fieldIds": ["source"],
      "fieldLayouts": [
        { "fieldId": "source", "x": 0, "y": 0, "w": 6, "h": 2 }
      ],
      "scrollDirection": "horizontal",
      "innerLayout": "row",
      "style": {
        "padding": 12,
        "gap": 12,
        "borderRadius": 8
      }
    }
  ],
  
  "exportedAt": "2024-12-24T10:00:00.000Z",
  
  "meta": {
    "version": "1.0.0",
    "layoutMode": "three-column",
    "fieldCategoryMap": {
      "query": "business-primary",
      "gemini_response": "model",
      "gemini_link": "model-meta",
      "gemini_score": "annotation",
      "gemini_tag": "annotation",
      "source": "business-secondary"
    }
  }
}
```

---

## 9. 使用方式

### 9.1 导入布局

```typescript
// 在 CanvasView 组件中
import { useAppStore } from '@/lib/store';

const CanvasView = () => {
  const importLayoutData = (data: CanvasLayoutExport) => {
    // 1. 解析并验证 fields
    // 2. 创建容器结构
    // 3. 设置字段布局
    // 4. 更新 store 状态
  };
  
  // 使用
  const handleImport = (jsonData: string) => {
    const data = JSON.parse(jsonData) as CanvasLayoutExport;
    importLayoutData(data);
  };
};
```

### 9.2 导出布局

```typescript
const exportLayoutData = (): CanvasLayoutExport => {
  // 从当前画布状态生成导出数据
  return {
    fields: currentFields,
    layout: currentLayout,
    containers: currentContainers,
    exportedAt: new Date().toISOString(),
  };
};
```

---

## 10. 注意事项

1. **ID 唯一性**：所有 `id` 必须全局唯一
2. **容器嵌套**：最多支持 1 级嵌套（父 → 子）
3. **坐标系统**：独立字段使用全局坐标，容器内字段使用相对坐标
4. **字段引用**：`fieldIds` 中的 ID 必须在 `fields` 中存在
5. **滚动方向**：子容器建议使用 `vertical`，父容器可使用 `both`

---

## 附录：类型定义文件

建议将类型定义抽取到独立文件：

```typescript
// src/types/layout.ts
export type FieldCategory = 
  | 'business-primary'
  | 'business-secondary'
  | 'model'
  | 'model-meta'
  | 'annotation'
  | 'uncategorized';

export type LayoutMode = 'three-column' | 'two-column' | 'single-column';

export interface ExportField { /* ... */ }
export interface ExportContainer { /* ... */ }
export interface CanvasLayoutExport { /* ... */ }
```
