# DC Pi-agent 架构 - Decisions

本文件记录将 Agent 框架层从 DeepSeek Harness（DSH）切换至 Pi-agent（`@earendil-works/pi-agent-core` + `@earendil-works/pi-ai`）的 7 项核心决策（`P-D1` 至 `P-D7`），并明确对历史决策的替代与继承关系。

## 与历史决策的替代与继承关系

| 历史决策 | 来源 | 处置 | 说明 |
| --- | --- | --- | --- |
| ADR-7（基于 DSH 构建 Agent） | `00/decisions.md` | **替代（P-D1）** | 改为基于 `@earendil-works/pi-agent-core` + `@earendil-works/pi-ai` 内嵌构建 |
| ADR-13（合部署拓扑：每用户一容器） | `00/decisions.md` | **替代（P-D2）** | 取消每用户容器与网关/出口代理体系，采用 DC 服务端进程内多租户 + BullMQ 长任务队列 |
| D1（首个形态：本机 DSH + 托管 DC） | `20261106_DC_DSH_FUSION/decisions.md` | **替代（P-D2）** | 首个可用形态即为托管 Web 多人协作，零本地安装 |
| D4（DSH 数据外发补丁） | 同上 | **替代（P-D6）** | `@earendil-works/pi-telemetry` 为纯本地 noop/内存接口，默认零外发；显式关闭 `identity.attribution` |
| D5（双标签页使用 DSH 界面） | 同上 | **替代（P-D3）** | 在 DC 内构建轻量 Project Agent 侧栏，直接消费表格选区与实时事件流 |
| D7（DSH 0.2.x rc 锁定策略） | 同上 | **替代（P-D7）** | 锁定 MIT 协议、稳定 1.x semver 的 `@earendil-works/pi-agent-core` 与 `@earendil-works/pi-ai` |
| D2（工具契约归 DC，单源生成多出口） | 同上 | **继承并简化（P-D4）** | Zod 契约仍是唯一事实源，同时生成 Pi 内置 `AgentTool[]` 与薄 MCP Server 出口 |
| D3（02 停在阶段 B，先打通 Agent 通道） | 同上 | **继承（P-D5）** | 保持先打通 Agent 通道 + ChangeSet，再做 02 阶段 C 与 03 实时，并**彻底移除原 S6 合部署阶段** |
| D6（认证加固排在 Agent 写入之前） | 同上 | **继承** | 仍作为 P2 写入通道前置条件 |
| ADR-1~6、8~12、14~16 | `00/decisions.md` | **继承** | Next.js 原地治理、表格/画布审阅、operations 唯一写入者、规则即 Skill 等全部不变 |

---

## P-D1 核心引擎选用 `@earendil-works/pi-agent-core` + `@earendil-works/pi-ai`，不引入 `pi-coding-agent`

**背景。**
- `@mariozechner/pi-agent-core` / `pi-ai` 已正式迁移并废弃旧包名，当前活跃维护命名空间为 `@earendil-works/pi-agent-core@1.6.1` 与 `@earendil-works/pi-ai@1.6.1`（MIT 协议，`engines.node >= 22.19.0`，当前本机 Node 24.6.0 直接兼容）。
- `pi-agent-core` 仅 5 个核心模块（`agent.js`、`agent-loop.js`、`proxy.js`、`stream-fn.js`、`types.d.ts`），不绑定终端、不假设本地文件系统、不内置 `bash`/`write`/`edit` 工具。
- `pi-coding-agent` 面向本地代码仓库 CLI，会引入不适用于 Web 多租户数据平台的文件系统与 Shell 工具面。

**选择。**
- 仅在 DC 服务端依赖 `@earendil-works/pi-agent-core` 与 `@earendil-works/pi-ai`；不引入 `pi-coding-agent`。
- 涉及复杂脚本计算/清洗时，通过受控工具委托给 DC 既有的隔离 `python-executor` 服务，而非给 Agent 分配宿主机 Shell。

**代价。**
- 需要自己在 DC 服务端封装一层极薄的 `AgentSessionService`（会话读写、工具装配、事件桥接），约 200–400 行代码。

**何时重新评估。** 仅当业务明确需要“让 Agent 在持久化 Linux 容器内操作本地 git 仓库或任意二进制文件”时，才针对该能力单独引入沙箱容器工作区。

---

## P-D2 部署形态：服务端内嵌多租户 + 既有 BullMQ 队列，取消每用户容器合部署

**背景。**
- DC 的数据构建工具全部是经 `src/lib/operations` 操作 PostgreSQL 与 `python-executor`，不存在必须独占宿主 OS 的本地状态。
- 实测（`spikes/pi-agent-core/check.mjs` P5、P6）：多个 `(projectId, userId)` 的 `Agent` 实例可在同一 Node.js 进程内并发运行且状态完全隔离，消息记录 `agent.state.messages` 可直接 JSON 序列化存入 PostgreSQL 并在下一次请求恢复。

**选择。**
- 短交互（问答、小批量写、单条审阅辅助）：在 DC 后端直接运行 `Agent`，经 SSE 流式推送给前端。
- 长批处理（百行/千行级抽取、清洗、分类）：入队 DC 既有的 BullMQ（Redis）/ 内存队列，由后台 Worker 驱动 `Agent` 逐批写入并向项目内所有协作者实时广播进度。
- 原路线中的 S6（每用户一容器 + 网关 + 出口代理 + socket 代理）**彻底取消**。

**代价。**
- 服务端需要承载模型 API 密钥或项目级 BYOK 配置，并做基础的并发/Token 限额控制。

---

## P-D3 界面形态：DC 内嵌可折叠 Project Agent 侧栏

**背景。**
- 多人协作构数的核心动作是“在表格/画布上选中范围 → 指示 Agent 按规则处理 → 边看表格实时变化边纠偏/停止 → 审阅 Diff 并整批撤销”。
- DSH 无法内嵌导致双标签页割裂；而 `pi-agent-core` 通过 `agent.subscribe(event)` 暴露完整的流式事件（`message_update`、`tool_execution_start`、`tool_execution_update`、`tool_execution_end`、`turn_end`、`agent_end`）。

**选择。**
- 在 Build（表格）与 Review（画布）右侧增加可折叠的 **Project Agent 侧栏**（基于 DC 现有 shadcn/ui + Tailwind 实现）。
- 侧栏自动感知当前上下文：选中行 ID 列表、选中列 ID、当前视图筛选条件、当前审阅行 ID。
- 提供 4 个一级交互控件：流式工具进度卡片（利用 `onUpdate`）、高风险写操作审批确认卡（利用 `beforeToolCall`）、**停止**按钮（`abort()`）与**中途纠偏**输入框（`steer()`）。
- 同一项目的协作者可在侧栏查看本项目共享的 Agent 运行记录与对应 `ChangeSet`（只读查看或按权限撤销）。

**代价。**
- 相比复用 DSH Web 界面，需要一次性投入一个轻量侧栏 UI（不引入重量级富文本/桌面 IDE 壳，控制在现有组件体系内）。

---

## P-D4 工具契约与权限：单源 Zod 契约直调 `operations`，薄 MCP 出口保留为外部通道

**背景。**
- 实测（`spikes/pi-agent-core/check.mjs` P1、P2、P7）：`AgentTool.parameters` 直接接受标准 JSON Schema（即 Zod 4 自带的 `z.toJSONSchema` 产物）；`execute` 支持 `structuredContent`（回传 `changeSetId` 给 UI 而不污染模型上下文）和 `image` 内容块；`beforeToolCall` 接收已校验的 `args` 并可阻断执行。

**选择。**
- 工具定义以 DC 侧 Zod 契约为唯一事实源，直接编译出两套出口：
  1. **主出口（内置 Pi 工具）**：工具 `execute` 直接调用 `src/lib/operations`，请求上下文在服务端强类型注入 `{ projectId, userId, role, sessionId, changeSetId }`——无需 HTTP 折返、无需作用域令牌中转、100% 精准归组 ChangeSet、直接受角色权限与持久锁约束。
  2. **次出口（薄 MCP Server）**：复用同一份工具清单 + 现有 API Key / 作用域令牌，供外部 Claude Code / Codex / DSH 用户连接。
- 写工具默认声明 `executionMode: "sequential"` 与 `replay: "safe"`（配合幂等键），只读工具允许 `parallel`。

---

## P-D5 推进顺序：保留先建 Agent 通道的思路，精简为 P0–P6

**选择。**
- `P0` 本架构包与离线 Spike（已完成 P1–P7 验证）
- `P1` `02` 阶段 B（字段类型注册表） + 认证加固（并行）
- `P2` **内嵌 Pi Agent 核心通道**（`ChangeSet` + `AgentSession` 持久化 + Pi 工具绑定 + `beforeToolCall` 审批 + SSE 流式侧栏 v0 + `abort`/`steer`）
- `P3` `02` 阶段 C 与 `03` 实时流（事件信封带 `actor` 与 `changeSetId`，协作者实时看到 Agent 写入）
- `P4` 审阅体验与 `ProjectRule`（表格/画布 Diff、署名、按运行筛选、整批撤销、规则按需加载）
- `P5` 首批数据 Skill、长批处理接 BullMQ 队列、真实项目试运行与修正率指标回收
- `P6` 薄 MCP 出口与 Visualize 引擎增强（可与 P5 后半段并行）

---

## P-D6 隐私、遥测与多模型策略

**背景。**
- 直接查验 `@earendil-works/pi-telemetry@1.6.1/dist/index.js`：该包仅导出 `NOOP_TELEMETRY_CONTEXT`、`InMemoryTelemetryContext` 等本地接口，不含任何上报端点或网络请求。
- `@earendil-works/pi-agent-core` 的 `AgentOptions.identity` 支持 `{ attribution: null }` 关闭供应商请求归因头。

**选择。**
- 构造 `Agent` 时统一传入 `identity: { attribution: null }`。
- 通过 `@earendil-works/pi-ai` 支持多模型配置（DeepSeek、OpenAI 兼容、Anthropic、Google、私有部署模型等），允许按项目或任务类型切换模型（例如批量抽取用低成本模型，复杂审阅用高推理模型）。
- 模型密钥支持两级配置：服务端环境变量（团队统一托管）与项目/用户级加密 BYOK（按需启用，绝不暴露给 Agent 工具或前端）。

---

## P-D7 依赖版本与隔离策略

**选择。**
- 正式进入 `P2` 实施前，按 `CLAUDE.md` 单独申请新增根目录依赖 `@earendil-works/pi-agent-core` 与 `@earendil-works/pi-ai`（锁定精确 minor 版本，如 `1.6.1`）。
- 所有 Pi 调用收敛在 `src/lib/agent/**` 单一适配层内，业务组件与 `src/lib/operations` 不直接 import `@earendil-works/*`；架构边界门禁（`arch-boundaries`）同步约束。
- 单元测试默认使用 `@earendil-works/pi-ai` 内置的 `fauxProvider`，确保 CI 与本地门禁零外网依赖、零模型费用。
