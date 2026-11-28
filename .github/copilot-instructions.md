# Data Canvas — Copilot & Editor Agent Instructions

本项目的唯一权威研发规范位于仓库根目录 [`AGENTS.md`](../AGENTS.md)，跨需求架构决策位于 [`docs/DECISIONS.md`](../docs/DECISIONS.md)，门禁说明位于 [`docs/TESTING.md`](../docs/TESTING.md)。

## 核心速查

- **技术栈**：Next.js 16 (App Router) + React 19 + TypeScript + Biome + Zustand + Prisma 6 + PostgreSQL 16。
- **上下文检索**：动手前可运行 `npm run context -- "<任务描述>"` 快速定位相关决策、规格、契约与测试。
- **唯一数据写入核心**：服务端对 `CellData` 的一切写入必须经过 `src/lib/operations/**`（配合 `src/lib/contracts/**` Zod 4 契约），严禁在路由、工作流或 Agent 工具中直接调 Prisma 写单元格。
- **唯一字段类型真源**：16 种字段类型的定义、归一化与表格/画布渲染映射集中在 `src/entities/field-types/**`。
- **架构与 UI 护栏**：UI 组件严禁直接导入 `collaborationManager`、直接创建 `WebSocket`/`EventSource` 或调用 `setInterval`（统一走 `src/lib/realtimeClient.ts`）；文本输入 `Enter` 处理器必加中文 IME `isComposing || keyCode === 229` 保护；纯图标按钮必配 `aria-label`；数值展示加 `tabular-nums`；工作台禁用 `transition-all` 与原生 `alert`/`confirm`。
- **领域技能目录**：按任务类型查阅 `.claude/skills/`（镜像于 `.agents/skills/`）下的 `builderharness-review`、`dc-spec-author`、`dc-ui-craft`、`dc-data-mutation`、`dc-field-and-widget`、`dc-quality-audit`。
- **强制验证入口**：任何非文档改动完成前必须运行 `npm run check`（7 项静态与单元门禁）或 `npm run gates`（13 项全量门禁）；严禁使用 `npx prisma db push` 替代迁移。
