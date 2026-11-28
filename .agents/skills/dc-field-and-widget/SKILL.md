---
name: dc-field-and-widget
description: 在 Data Canvas 中扩展或修改 16 种字段类型、表格单元格/编辑器（TableViewV2）、画布详情小组件（CanvasView）或看板图表组件（VisualizeView）时加载本技能。
---

# Data Canvas 字段注册表与三大视图组件开发指引

依据 `docs/DECISIONS.md`（`DC-D02`、`DC-D03`），字段语义与视图渲染统一收敛在注册表与受控门面之下，避免在各视图散落硬编码分支。

## 1. 字段类型扩展与修改（唯一真源：`src/entities/field-types/**`）

项目采用 16 种标准字段类型注册表（`src/entities/field-types/index.ts`），不要在视图组件中新增散落的 `switch (field.type)`：

1. **类型元数据与归一化**：在 `src/entities/field-types/<type>.ts` 定义空值语义、`normalize` 归一化函数、校验与默认配置，并在 `src/entities/field-types/index.ts` 统一注册导出。
2. **表格与画布双向映射**：
   - 数据网格单元格与内联编辑器位于 `src/entities/field-types/table.tsx` 及 `src/components/TableViewV2/{cells,editors}/`。
   - 单记录审阅画布组件位于 `src/entities/field-types/canvas.tsx` 及 `src/components/widgets/`。
3. **筛选规则与字段配置**：
   - 若影响筛选运算符或空值判定，同步更新 `src/lib/filterRules.ts`（配 `filterRules.test.ts`）与 `src/components/FilterPopover.tsx`。
   - 若新增字段专属配置参数，同步更新 `src/components/FieldConfigPanel.tsx` 与 `src/components/AddFieldDialog.tsx`。
4. **注册表完整性单测**：在 `src/entities/field-types/index.test.ts` 补齐归一化边界与渲染映射覆盖。

## 2. 看板图表组件开发（`src/components/visualize/**`）

1. 在 `src/types/visualize.ts` 扩展强类型 Widget 配置定义（禁止 `any`）。
2. 在 `src/components/visualize/` 实现独立图表渲染组件，并在 `WidgetRenderer.tsx` 注册分发。
3. 在 `WidgetConfigPanel.tsx` 接入配置表单——注意遵守 `size-ratchet` 单文件 `≤ 600` 行上限，复杂图表配置拆分为独立子面板文件。
4. 若配置中持有 `fieldId` 引用，核查 `src/lib/operations/duplicate.ts` 中的 `remapVisualizeConfig` 是否已覆盖该字段路径映射，确保复制项目后看板不悬空。

## 3. 视图组件交互与架构约束（联动 `dc-ui-craft`）

- **表格内联编辑器必做 IME 防护**：`TableViewV2/editors/**` 中任何处理 `Enter` 提交的 `onKeyDown`，必须判断 `if (e.nativeEvent.isComposing || e.keyCode === 229) return;`，防止中文选词误提交关闭编辑器。
- **数值等宽对齐**：数字单元格、货币/百分比、KPI 看板卡片、坐标轴计数与行列统计一律使用 `tabular-nums`。
- **Radix Select 非空值约束**：`SelectItem` 严禁传入空字符串 `value=""`，空选项使用显式哨兵值（参考 `FilterPopover.tsx`）。
- **语义化可访问性（零 `data-testid` 依赖）**：E2E 与组件测试通过语义 Role、Label 与可见文本定位；纯图标操作按钮必须具备准确的 `aria-label`。
- **架构边界零违规**：组件层严禁直接导入 `collaborationManager`、直接实例化 `WebSocket`/`EventSource` 或调用 `setInterval`；实时订阅统一通过 `src/lib/realtimeClient.ts` 与 `src/hooks/useProjectRealtimeSync.ts` 接入。
