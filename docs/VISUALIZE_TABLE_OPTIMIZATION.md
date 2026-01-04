# Visualize 表格组件优化技术方案

## 概述

本文档记录 Visualize 模块中「多列对比表」和「自定义聚合表」组件的优化方案，主要解决聚合规则配置繁琐、数值可视化不直观、表格宽度过大等问题。

---

## 问题背景

| 问题 | 描述 | 影响 |
|------|------|------|
| 聚合规则局限性 | 原有聚合表仅支持精确匹配，需手动选择每个值 | 50+ 标签字段配置工作量巨大 |
| 表格宽度过大 | minW=6 占用 50% 画布宽度 | 无法并排显示多个表格 |
| 数值可视化不直观 | 纯数字显示，无法快速区分大小 | 需逐个对比数值 |
| 长文本显示 | 聚合多值时内联显示所有值 | 行高过大，表格变形 |
| 配置体验差 | 规则类型无说明，缺少匹配预览 | 用户不知如何使用 |

---

## 技术方案

### 1. 聚合规则引擎

**文件**: `src/lib/aggregationRules.ts`

**核心类型定义**:
```typescript
export type AggregationRuleType = 'exact' | 'prefix' | 'suffix' | 'contains' | 'regex' | 'range';

export interface AggregationRule {
  label: string;                 // 聚合后的显示标签
  type: AggregationRuleType;     // 匹配类型
  values?: string[];             // exact: 精确匹配值列表
  pattern?: string;              // prefix/suffix/contains/regex: 匹配模式
  range?: { min?: number; max?: number }; // range: 数值范围
}
```

**规则类型说明**:

| 类型 | 函数 | 示例 |
|------|------|------|
| exact | `values.includes(value)` | 选择 "3分"、"2分" → "高分" |
| prefix | `value.startsWith(pattern)` | 前缀 "需求" → "需求满足度-主需遗失" |
| suffix | `value.endsWith(pattern)` | 后缀 "-错误" → "逻辑-错误" |
| contains | `value.includes(pattern)` | 包含 "满足度" → "需求满足度" |
| regex | `new RegExp(pattern).test(value)` | `^问题.*错误$` |
| range | `min <= num <= max` | 80~100 → "85", "90" |

**核心函数**:
```typescript
// 单值匹配
export function matchRule(value: string, rule: AggregationRule): boolean;

// 批量聚合
export function aggregateByRules(
  values: string[], 
  rules: AggregationRule[]
): Map<string, string[]>;

// 旧格式转换
export function convertLegacyRules(
  oldRules: Array<{ label: string; values: string[] }>
): AggregationRule[];
```

### 2. 热力图颜色方案

**算法**: 低值蓝色(冷) → 高值橙色(暖)

```typescript
function getPercentageColor(percentage: number, isDark: boolean): string {
  if (percentage <= 0) return 'transparent';
  
  // 开方缩放，让小值差异更明显
  const normalized = Math.min(percentage, 100) / 100;
  const t = Math.pow(normalized, 0.6);
  
  // HSL 色相：蓝色(220°) → 橙色(30°)
  const hue = 220 - t * 190;
  
  if (isDark) {
    return `hsla(${hue}, ${70 + t * 20}%, ${30 + t * 10}%, ${0.25 + t * 0.45})`;
  } else {
    return `hsla(${hue}, ${75 + t * 20}%, ${92 - t * 25}%, ${0.5 + t * 0.4})`;
  }
}
```

**文字颜色适配**:
```typescript
function getPercentageTextColor(percentage: number, isDark: boolean): string {
  if (percentage >= 50) return isDark ? 'rgb(255, 237, 213)' : 'rgb(124, 45, 18)'; // 橙色背景
  if (percentage >= 25) return isDark ? 'rgb(254, 249, 195)' : 'rgb(113, 63, 18)'; // 黄色背景
  if (percentage >= 10) return isDark ? 'rgb(207, 250, 254)' : 'rgb(21, 94, 117)'; // 青色背景
  return isDark ? 'rgb(191, 219, 254)' : 'rgb(30, 64, 175)'; // 蓝色背景
}
```

### 3. 深色模式检测

使用 MutationObserver 监听 `<html>` 元素的 class 变化：

```typescript
const [isDarkMode, setIsDarkMode] = useState(false);

useEffect(() => {
  const checkDarkMode = () => {
    setIsDarkMode(document.documentElement.classList.contains('dark'));
  };
  checkDarkMode();
  
  const observer = new MutationObserver(checkDarkMode);
  observer.observe(document.documentElement, { 
    attributes: true, 
    attributeFilter: ['class'] 
  });
  
  return () => observer.disconnect();
}, []);
```

### 4. 动态 minW 应用

**问题**: 旧 Widget 数据库中存储的 minW=6，即使更新 DEFAULT_LAYOUT_SIZE 也不生效。

**解决**: 在 DashboardCanvas 转换 layout 时，动态查找 Widget 类型并应用最新配置：

```typescript
// src/components/visualize/DashboardCanvas.tsx
const layout: Layout[] = config.layout.map((item) => {
  const widget = config.widgets.find(w => w.id === item.i);
  const typeDefaults = widget ? layoutDefaults[widget.type] : null;
  return {
    i: item.i,
    x: item.x,
    y: item.y,
    w: item.w,
    h: item.h,
    // 优先使用 DEFAULT_LAYOUT_SIZE 中的最新配置
    minW: typeDefaults?.minW ?? item.minW ?? 2,
    minH: typeDefaults?.minH ?? item.minH ?? 2,
  };
});
```

### 5. 向后兼容策略

**双字段存储**:
- `aggregationRules`: 旧格式 `{ label, values }[]`
- `aggregationRulesV2`: 新格式 `AggregationRule[]`

**读取优先级**:
```typescript
// WidgetConfigPanel.tsx
const aggregationRules: AggregationRule[] = 
  localConfig.aggregationRulesV2 || 
  (localConfig.aggregationRules?.map(r => ({
    label: r.label,
    type: 'exact' as AggregationRuleType,
    values: r.values,
  })) || []);
```

**写入策略**:
```typescript
// 新规则写入 aggregationRulesV2
updateLocalConfig({ aggregationRulesV2: newRules });
```

### 6. 聚合行显示逻辑

**有规则时隐藏未覆盖值**:
```typescript
// AggregationTableWidget.tsx
// 只在没有规则时才显示独立值
if (rules.length === 0) {
  // 添加未被规则覆盖的独立值
  result.push(...independentValues);
}
```

---

## 修改文件清单

| 文件 | 类型 | 变更内容 |
|------|------|----------|
| `src/lib/aggregationRules.ts` | 新建 | 聚合规则匹配引擎 |
| `src/types/visualize.ts` | 修改 | 新增 AggregationRuleType，减小 minW |
| `src/components/visualize/AggregationTableWidget.tsx` | 修改 | 热力图、Info 图标、规则引擎集成 |
| `src/components/visualize/ComparisonTableWidget.tsx` | 修改 | 热力图、标题截断 |
| `src/components/visualize/WidgetConfigPanel.tsx` | 修改 | 规则编辑器 UI、Info 提示 |
| `src/components/visualize/DashboardCanvas.tsx` | 修改 | 动态 minW 应用 |

---

## UI 交互设计

### 聚合行标签
- 截断显示：`truncate max-w-[120px]`
- Info 图标：蓝色圆形背景
- Tooltip：显示 "聚合了 N 个值：值1、值2、..."

### 规则配置面板
- 规则类型选择器 + Info 图标
- Tooltip 内容：类型名称 + 功能说明 + 使用示例
- 匹配预览：绿色 Info 图标，hover 显示所有匹配值

### 热力图单元格
- 背景色渐变：蓝色 → 青色 → 黄色 → 橙色
- hover 效果：`brightness-110`
- title 属性：显示 "数值 (百分比)"

---

## 后续优化方向

1. **Dashboard 模板系统** (P3)
   - 预设常用看板布局
   - 一键应用模板

2. **Container Widget** (P2)
   - 支持局部筛选器
   - Widget 分组管理

3. **规则导入导出**
   - JSON 格式导出聚合规则
   - 跨项目复用规则配置
