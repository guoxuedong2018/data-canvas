---
name: dc-ui-craft
description: 在 Data Canvas 中设计与实现前端界面、新增/修改组件（src/components/**、src/app/**）、调整样式布局、处理表单输入或流式交互时加载本技能。承载 8 小时耐看数据工作台视觉法则与四条硬性交互护栏。
---

# Data Canvas 界面工艺与交互护栏（吸收自 BuilderHarness `AGENT-RULES` + `SELF-CHECK`）

Data Canvas 的定位是**每天连续使用 8 小时的专业协作数据工作台**（而非营销落地页堆砌，独立品牌着陆页除外）。一切工作台界面变更遵循公式：

> **新界面 = 现有工作台骨架（`src/components/ui/**` + 三大视图容器） + 最小必要增量（Delta）**

## 1. 视觉层级与排版铁律（耐看、克制、高信噪比）

1. **四级表面阶梯（Surface 0 → 3），用底色温差代替层层套框**：
   - `Surface 0`（最底层）：应用外壳、左侧项目导航栏底色。
   - `Surface 1`（主画布）：数据网格（`TableViewV2`）、审阅画布（`CanvasView`）、看板底板（`VisualizeView`）。
   - `Surface 2`（浮起容器）：卡片、右侧配置/Agent 抽屉、统计面板。
   - `Surface 3`（瞬态焦点）：激活输入框、Popover、DropdownMenu、Dialog、Tooltip。
2. **单一闭合边框法则（Single Closed Border）**：
   - 同一视线深度内最多只允许**一层闭合外框**。已带边框的卡片或抽屉内部，用留白（4px 倍数网格）或极浅分割线分区，**严禁框里套框再套框**。
3. **单一主强调色（Single Accent）**：
   - 同一视图主屏最多只有一个主操作按钮使用高饱和主色；其余辅助操作一律退居 `secondary` / `outline` / `ghost`。语义色（红/黄/绿）仅用于真实错误、锁冲突警告与状态指示，不作装饰背景。
4. **数字强制等宽对齐（`tabular-nums`）**：
   - 行号、版本号、统计汇总、KPI 卡片数值、百分比、文件大小、耗时与分页计数，一律加上 Tailwind `tabular-nums`（`font-variant-numeric: tabular-nums`），防止数值跳动引起列宽抖动。
5. **克制动效（禁止 `transition-all`）**：
   - 微交互 `≤ 150–200ms`，抽屉/面板开合 `≤ 250–300ms`，明确指定过渡属性（如 `transition-colors`、`transition-opacity`、`transition-transform`），**严禁使用 `transition-all`**（避免触发布局属性插值抖动与大表掉帧），并尊重 `prefers-reduced-motion`。

## 2. 四条硬性交互护栏（零妥协，受 `ui-quality` 门禁监督）

### 护栏一：中文输入法（IME）合成态保护
所有监听 `Enter` 提交、换行切换或快捷触发的 `onKeyDown` 处理器（单元格编辑器、重命名框、搜索框、评论框、AI 聊天输入框），**第一行必须拦截输入法候选词上屏事件**：

```tsx
const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
  if (e.nativeEvent.isComposing || e.keyCode === 229) return;
  if (e.key === 'Enter' && !e.shiftKey) {
    // 真实提交逻辑
  }
};
```

### 护栏二：流式输出绝不劫持用户阅读滚动
在流式渲染区域（内置 Agent 对话面板、工作流实时日志、Python 执行输出）：
- 仅当用户原本处于底部附近（`scrollHeight - scrollTop - clientHeight <= 40`）且距离用户最近一次主动滚轮/触摸上翻超过 `150ms` 时，才自动跟随滚动到底部。
- 用户一旦上翻查阅历史内容，底部新内容只更新“回到底部”轻提示，**严禁强制 `scrollTop = scrollHeight` 抢夺视线**。

### 护栏三：键盘可访问性与无阻塞反馈
- **纯图标按钮必有标签**：任何仅包含图标的 `<button>` / `<Button size="icon">` 必须提供准确的 `aria-label`（或内部 `.sr-only` 文本）。
- **焦点环可见与归还**：禁止裸写无替代方案的 `outline-none`；Modal / Drawer / Popover 关闭后焦点自动归还触发器。
- **Radix Select 非空值**：`SelectItem` 严禁传 `value=""`（使用明确哨兵值如 `"__empty__"`）。
- **禁用原生阻塞弹窗**：工作台组件严禁调用 `window.alert` / `window.confirm` / `window.prompt`，统一使用 `notify`（Toast）或 `AlertDialog`。

### 护栏四：异步状态机与零数据丢失
按真实耗时设计反馈，错误时绝不清空用户已填内容：
- `< 100ms`：直接响应或乐观更新，不闪 Loading 图标。
- `100ms – 1s`：触发按钮局部禁用 + 内联微指示器，防止重复提交。
- `1s – 10s`（如服务端解析 XLSX、批量导入）：骨架屏或明确阶段文案（如“正在解析工作表…”）。
- `> 10s`（如 Python 沙箱计算、长链路 Agent 任务）：进度/步骤反馈 + **随时可用的取消/中断（Abort/Steer）入口**。
- **错误恢复**：失败提示说清“什么操作失败 + 原因 + 下一步怎么重试”，并**完整保留用户在输入框/表单中的草稿**（配合 `unsavedDrafts` / `offlineQueue`）。

## 3. `ui-quality` 门禁豁免标记规范

`scripts/gates/ui-quality.mjs` 会通过 TypeScript AST 自动扫描上述反模式。极少数确有合理工程原因需豁免时（例如隐藏的文件上传代理触发器或特殊画布事件层），必须在同一行或上一行写明规则 ID 与具体理由：

```tsx
// UI-SPEC-EXEMPT: ime-unprotected-enter -- 只读网格方向键导航层，无文本输入态
```

严禁无理由批量添加豁免注释，严禁人为调高 `scripts/gates/baselines/ui-quality.json` 基线。
