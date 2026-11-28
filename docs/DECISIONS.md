# Decision Log

跨需求、长期有效的架构与产品设计决定集中记在本文件（BuilderHarness `context` 检索锚点）。只记会影响后续需求评审、方案设计或实现边界的判断，不记日常流水账。

## 更新规范

- 一条决定一个独立小节，格式：`### YYYY-MM-DD · [DC-D<序号>] 决策标题`。
- 必填要素：**背景**、**决定**、**适用前提 / 范围**、**替代方案与代价**、**证据 / 验证**、**重新评估条件**、**替代关系 / 确认状态**。
- 仅影响单一需求的局部取舍留在该需求 `docs/features/<YYYYMMDD_KEY>/README.md` 或 `DESIGN.md`；跨模块、跨阶段生效的决定升格入本文件。
- 修订旧决定时，在新条目注明替代关系并保留旧条目原文，严禁静默覆盖历史记录；模型建议在用户明确拍板前必须标为「候选 / 待确认」。

---

## 已确认的长期决策

### 2026-09-20 · [DC-D01] `src/lib/operations` 作为服务端唯一数据写入核心

**背景**：早期内部路由、API v1、AI/Python 执行器与工作流等 15 个文件共 24 处直接调用 Prisma 写 `CellData`，导致角色校验遗漏、持久锁形同虚设、`CellData.version` 停留在默认值 `1`、部分路径漏发实时广播。

**决定**：所有服务端数据变更（`CellData`、`Row`、`Field`、`CellLock`、项目状态、导入回滚、项目复制与工作流结果写回）必须统一经过 `src/lib/operations/**` 执行，在同一核心内完成角色鉴权（`authorize.ts`）、跨项目归属校验、持久锁拦截、乐观锁 `version` 递增与事务提交后事件发布（`publish.ts`）。

**适用前提 / 范围**：全仓所有 HTTP 路由（内部 API 与 API v1）、队列 Worker、工作流及后续内置 Agent 工具。

**替代方案与代价**：在各路由中间件分散补齐校验——无法保证多入口版本递增与未来 `ChangeSet` 审计归组一致；收口至 `operations` 的代价是新增写能力必须先建领域函数再暴露路由。

**证据 / 验证**：`scripts/gates/arch-boundaries.mjs`（`no-cell-write-outside-core` 全仓违规数为 `0`）与 `tests/api/*.api.ts`（47 条契约测试覆盖角色矩阵、持久锁、跨项目注入与 `expectedVersion` 409 冲突）。

**重新评估条件**：拆分独立后端微服务或更换底层存储引擎。

**替代关系 / 确认状态**：源自 `20260914_DC_P2_00_DESIGN_BASELINE/decisions.md` ADR-2 / ADR-12，用户已确认并在 PR #11、PR #14 及治理分支全面落地。

---

### 2026-09-23 · [DC-D02] 单入口 12+ 项质量门禁与棘轮单向收紧机制

**背景**：存量仓库同时存在历史 Lint 包袱、超长组件文件与性能/体积退化风险；全量一刀切报错会阻塞迭代，放任不管则持续腐化，且 Agent 常在修改小文案后跳过验证直接宣称完成。

**决定**：
1. 本地与 CI 共用唯一门禁入口 `npm run gates`（`scripts/gates/run-all.mjs`），隔离端口 `3100/3101` 与专用库 `data_canvas_e2e`。
2. 对存量负债采用棘轮基线（`scripts/gates/baselines/*.json`）：`--update` 只能往好的方向改（只减不增），新违规立即阻断。
3. 研发 Agent 挂载 `Stop` 钩子（`scripts/gates/verify-before-stop.mjs`）：任何非 Markdown 源码修改在完成前必须至少跑通 `npm run check` 并产出新鲜通过的 `.gates/summary.json`。

**适用前提 / 范围**：全仓所有源码修改与 Pull Request。

**替代方案与代价**：依赖人工 Code Review 盯规范——容易遗漏且消耗审阅精力；每次全跑 2.5 分钟浏览器门禁——日常小改反馈慢，故拆出 10 秒级 `npm run check` 供开发期高频自检，CI 跑全量 `gates`。

**证据 / 验证**：`.github/workflows/ci.yml`、`docs/TESTING.md`、`DC_HARNESS_EVAL` 基线评测（D4/D6 证实无钩子时 `small-copy-change` 0/3 未自检）及 `tests/unit/verify-before-stop.test.ts`。

**重新评估条件**：测试套件耗时超过 5 分钟需做增量图谱分片时。

**替代关系 / 确认状态**：用户已确认（`DC_P2_01_QUALITY_GATES`、PR #12 迁出 DoveLoop 保留 `scripts/gates`）。

---

### 2026-11-26 · [DC-D03] 产品内置 Agent 运行时采用内嵌式 `Pi-agent Core` 替代外挂 `DeepSeek Harness`

**背景**：产品核心场景是「单人/多人围绕同一 Project 在网页内协作构建数据」。早期拟以 DeepSeek Harness（DSH）为主运行时，实测暴露四大结构性冲突：单机 `owner` 模型不支持多租户 Web 协作、不支持中途 `abort()` 与 `steer()` 纠偏、审批钩子拿不到工具参数做行数阈值控制、默认上传含单元格数据的会话日志且上游破坏性变更频繁。

**决定**：确立 `@earendil-works/pi-agent-core` + `@earendil-works/pi-ai` 为 Data Canvas 内嵌多租户 Agent 框架层（仅允许 `src/lib/agent/**` 导入）；表格选区/筛选上下文直通侧栏，写入工具 100% 走 `src/lib/operations/**` 并归组至 `ChangeSet`；通过 `beforeToolCall` 实施带参数阈值的写入审批；不向 Agent 暴露宿主机 Shell/文件读写，代码计算统一走隔离 `python-executor`；同一套 Zod 工具清单按需派生薄 MCP Server 供外部客户端接入。

**适用前提 / 范围**：二期 P2–P6 内置 Agent 通道、规则执行、批量构数与外部 MCP 出口。

**替代方案与代价**：每用户独立起 DSH 容器合部署（S6）——运维与内存成本高且两套界面割裂；内嵌 Pi-agent Core 的代价是需在 `src/lib/agent` 自建轻量会话持久化（`AgentSession` / `AgentRun`）与侧栏 UI。

**证据 / 验证**：`docs/features/20261106_DC_DSH_FUSION/dsh-rebaseline.md`（反证）与 `spikes/pi-agent-core/check.mjs`（P1–P7 七项离线验证全通过）。

**重新评估条件**：需要脱离 Data Canvas 网页提供独立本地编程 IDE Agent 时（走薄 MCP 出口，不改变主运行时）。

**替代关系 / 确认状态**：替代 `00` ADR-7 / ADR-13 及 `20261106_DC_DSH_FUSION` D1/D4/D5/D7；设计包见 `docs/features/20261126_DC_PI_AGENT_ARCHITECTURE/`（实施前涉及新依赖与 Prisma 迁移仍按红线单独报批）。

---

### 2026-11-27 · [DC-D04] 16 种标准字段类型唯一注册表与单源 Zod 4 契约

**背景**：字段归一化、表格单元格/编辑器映射、画布小组件映射与导出格式化曾散落在 5+ 个视图文件中，每增改一种字段容易漏改某一视图。

**决定**：
1. `src/entities/field-types/**` 作为 16 种标准字段类型的唯一真源，统一管理类型规格、默认值、值归一化、导出格式化及表格/画布渲染映射。
2. `src/lib/contracts/**`（Zod 4）作为接口入参、响应、MSW 测试处理器及后续 `z.toJSONSchema()` 派生 Agent 工具 Schema 的唯一契约源。

**适用前提 / 范围**：所有字段类型扩展、API 演进与 Agent 工具定义。

**替代方案与代价**：各视图自行 `switch (field.type)`——短期省事但长期必然产生视图间语义漂移。

**证据 / 验证**：`src/entities/field-types/index.test.ts`（23 项注册表测试）与 `tests/unit/msw-contract.test.ts`，已由 PR #18 合入 `main`。

**重新评估条件**：引入用户自定义插件字段类型（届时在注册表之上扩展动态沙箱描述符）。

**替代关系 / 确认状态**：用户已确认并合并（PR #18）。

---

### 2026-11-28 · [DC-D05] 重型表格文件解析统一收口至服务端 `exceljs`，客户端组件层与传输/定时器解耦

**背景**：仓库曾同时安装 `xlsx`（875 KB，含社区版历史安全风险）与 `exceljs`，且 `LocalFileSource.tsx` 在浏览器端动态加载 `xlsx` 导致最大按需 chunk 高达 909.6 KB；同时 14 个 UI 组件直接耦合 `collaborationManager` 或手写 `setInterval` 轮询状态。

**决定**：
1. 卸载 `xlsx` 并列入 `base-hygiene` 禁用名单；Excel 导入解析统一通过 `/api/upload/parse-xlsx` 在服务端复用 `exceljs`（`src/lib/spreadsheetParser.ts`），浏览器按需 chunk 上限锁降至 `551.1 KB`。
2. UI 组件与页面严禁直接导入 `collaborationManager` 或手写 `setInterval`，统一经 `src/lib/realtimeClient.ts`、`src/hooks/useProjectRealtimeSync.ts` 与状态订阅交互（`boundaries.json` 存量豁免清零）。

**适用前提 / 范围**：所有文件导入导出功能与前端组件层（`src/components/**`、`src/app/**` 非 API 路由）。

**替代方案与代价**：在浏览器动态导入 `exceljs`——会引入 Node 流 polyfill 使客户端分包突破 1 MB；服务端解析的代价是一次本地/内网二进制上传请求（≤50MB），换来零客户端体积与统一解析语义。

**证据 / 验证**：`src/lib/spreadsheetParser.test.ts`、`scripts/gates/bundle-budget.mjs`、`scripts/gates/arch-boundaries.mjs`（0 违规）及 `tests/e2e/import-export.spec.ts`。

**重新评估条件**：未来支持纯离线 PWA 无服务端导入超大本地 Excel 文件时（届时评估独立 Web Worker 轻量流式解析）。

**替代关系 / 确认状态**：用户于 2026-11-28 明确授权解决并验证通过。

---

### 2026-11-28 · [DC-D06] 全面吸收 BuilderHarness 设计哲学、规则体规格与渐进式 UI 质量门禁

**背景**：单纯的代码类型与接口门禁只能保证「代码不崩」，无法阻止 Agent 产出概念臃肿、框套框视觉疲劳、漏掉中文输入法（IME）合成守卫、流式滚动抢夺或缺乏无障碍标签的平庸界面，也缺少统一的 M/L 设计依据推演方法。

**决定**：
1. 将 BuilderHarness 的 **8 条产品设计哲学**与**被纠正时的四步对齐协议**写入根级 `AGENTS.md` 常驻指引。
2. 建立正交的 6 技能组合矩阵（同步维护于 `.claude/skills/` 与 `.agents/skills/`，非符号链接实体文件以兼容 `builderharness` 安全校验）：`builderharness-review`（含 M/L 设计依据四步法）、`dc-spec-author`（规则体规格与置顶待决表）、`dc-ui-craft`（8 小时生产力界面规范与四大交互守卫）、`dc-data-mutation`、`dc-field-and-widget`、`dc-quality-audit`。
3. 新增 AST 级渐进式门禁 `scripts/gates/ui-quality.mjs`（棘轮管控 IME 回车守卫、图标按钮可访问名称、禁用 `transition-all`、裸 `outline-none` 与阻塞式原生弹窗；确需偏离须显式写 `UI-SPEC-EXEMPT` 注释并记入原因）。

**适用前提 / 范围**：本仓所有后续需求评审、规格编写、前端界面迭代与门禁自检。

**替代方案与代价**：把全部 UI 规范与规格写法几百行塞进 `AGENTS.md`——稀释常驻注意力并增加每轮 Token 消耗；拆成「常驻 8 铁律 + 6 按需技能 + 0.3s 机械门禁」兼顾注意力密度与硬约束执行力。

**证据 / 验证**：`scripts/gates/ui-quality.mjs`、`tests/unit/ui-quality.test.ts`、`tests/unit/task-context.test.ts` 与 `scripts/gates/base-hygiene.mjs` 双宿主技能一致性检查。

**重新评估条件**：Data Canvas 建立独立的 CSS Token 系统（`tokens.css` / `tokens.json`）后，将裸色值与 WCAG AA 对比度叉乘一并升格进 `ui-quality.mjs` 硬拦截。

**替代关系 / 确认状态**：用户于 2026-11-28 明确指示 100% 吸收 BuilderHarness 核心精华与 Skill 组合能力。
