# DC Pi-agent 架构 - Design

本文给出以 `@earendil-works/pi-agent-core` + `@earendil-works/pi-ai` 作为 Data Canvas 内嵌多用户 Agent 框架层的程序级设计，覆盖架构、边界、数据模型草案、工具契约、审批与控制机制、以及分阶段路线。具体实施细节在 `P2` 及后续子包中展开。

## Reuse Analysis

| 领域 | 现有资产 | 复用策略 |
| --- | --- | --- |
| 写入与权限 | `src/lib/operations`（02 阶段 A） | Agent 与人类写入走完全同一条路径：角色校验、持久锁、乐观锁版本号、提交后发布事件；P2 在核心内补齐 `ChangeSet` |
| 契约校验 | `src/lib/contracts`（Zod 4.4.3） | 使用 `z.toJSONSchema()` 直接生成 `AgentTool.parameters`，零额外 schema 依赖 |
| 实时协作 | `server/collaboration-server.ts` + SSE | 广播 Agent 运行进度、审批请求与提交后的 `ChangeSet` 变更给项目内所有在线协作者 |
| 长任务队列 | `src/lib/queue`（BullMQ / 内存队列） | 百行/千行级 Agent 批处理复用现有队列与 Worker，避免 HTTP 请求超时 |
| 代码计算沙箱 | `server/python-executor` | Agent 需要做复杂统计/正则清洗/数据转换时，经受控工具调用独立 Python 容器，不开放宿主机 Shell |
| 字段级 AI | `src/app/api/execute/ai/route.ts` | 保留作为逐格确定性函数；Pi Agent 负责跨行、跨字段、带规则和审阅的协作构建 |
| 质量门禁 | `npm run gates`（12 项门禁） | P2 借助 `pi-ai` 内置 `fauxProvider` 将 Agent 工具流纳入 `unit-tests` 与 `api-contract`，零外网依赖 |

## 目标架构

```mermaid
flowchart LR
  subgraph Users[多用户浏览器：同一 Project]
    UA[用户 A：表格/画布 + Agent 侧栏]
    UB[用户 B：表格/画布实时审阅]
  end

  subgraph DC[Data Canvas 服务端 - Next.js / Node Worker]
    API[Agent API<br/>POST /runs · SSE 流 · /abort · /steer · /approve]
    SVC[src/lib/agent<br/>AgentSessionService<br/>按 projectId+userId 实例化]
    PI[pi-agent-core 1.6.x<br/>Agent Loop · beforeToolCall<br/>abort / steer / followUp]
    AI[pi-ai 1.6.x<br/>DeepSeek / OpenAI / Anthropic / Gemini]
    TOOLS[DC 工具注册表<br/>Zod -> JSON Schema]
    CORE[src/lib/operations<br/>唯一写入者：角色 · 持久锁 · 版本 · ChangeSet]
    QUEUE[BullMQ / 内存队列<br/>长批处理 Worker]
    PY[python-executor<br/>独立隔离容器]
    MCP[薄 MCP Server 出口<br/>同一份工具清单]
    RT[实时通道 WS / SSE]
  end

  DB[(PostgreSQL<br/>Project / CellData / ChangeSet<br/>AgentSession / ProjectRule)]
  EXT[外部 Agent<br/>Claude Code / Codex / DSH]

  UA -->|选中行 + 指令 / 审批 / abort / steer| API
  API --> SVC
  SVC --> PI
  SVC -->|长任务| QUEUE --> PI
  PI --> AI
  PI -->|强类型 ctx: projectId, userId, changeSetId| TOOLS
  TOOLS --> CORE --> DB
  TOOLS -->|受控脚本| PY
  SVC -->|会话持久化| DB
  CORE --> RT --> UA
  CORE --> RT --> UB
  EXT -->|API Key / 作用域令牌| MCP --> TOOLS
```

## 模块边界与红线

| 归属 | 职责 |
| --- | --- |
| `@earendil-works/pi-agent-core` | Agent 循环状态机、工具调用编排（`sequential`/`parallel`）、`beforeToolCall`/`afterToolCall` 钩子、`abort`/`steer`/`followUp` 队列、流式事件发射 |
| `@earendil-works/pi-ai` | 多模型流式调用、Tool Call 解析、Token/费用统计、错误重试、离线测试用 `fauxProvider` |
| `src/lib/agent/**`（DC 适配层） | `Agent` 实例装配与运行注册表（支持跨请求 `abort`/`steer`/`approve`）、PostgreSQL 会话持久化、上下文裁剪（`transformContext`）、规则注入、SSE 事件桥接 |
| `src/lib/operations/**`（DC 领域核心） | 唯一数据写入者、权限与持久锁校验、`ChangeSet` / `CellChange` / `RowChange` 落库与整批撤销 |
| `src/components/agent/**`（DC 侧栏 UI） | 项目内对话流、选中行/列上下文芯片、工具进度卡、高风险审批确认卡、停止/纠偏按钮、ChangeSet 跳转高亮 |

**架构红线：**
1. 仅 `src/lib/agent/**` 允许 import `@earendil-works/*`；前端组件与 `src/lib/operations/**` 严禁直接依赖 Pi 包。
2. Agent 工具绝不绕过 `src/lib/operations/**` 直接操作 Prisma 写表，确保角色、持久锁、版本冲突与审计日志完全一致。
3. 严禁暴露本地文件系统或 Shell 执行工具；所有外部数据计算走 `python-executor` 白名单沙箱。
4. 多租户隔离：每次运行创建独立 `Agent` 实例，工具闭包绑定经服务端鉴权后的 `{ projectId, userId, role, sessionId, changeSetId }`，不信任客户端传入的 `userId` 或 `role`。

## 工具契约与审批设计

### 1. 核心工具清单（P2 初稿，由 Zod 契约单源生成）

| 工具名 | 模式 | 幂等 | 权限 | 审批策略（`beforeToolCall`） |
| --- | --- | --- | --- | --- |
| `dc_get_schema` | `parallel` | `safe` | `viewer+` | `never` |
| `dc_read_rows` | `parallel` | `safe` | `viewer+` | `never`（分页上限 100 行/次） |
| `dc_read_attachment` | `parallel` | `safe` | `viewer+` | `never`（图片直接返回 `ImageContent` 块） |
| `dc_load_rule` | `parallel` | `safe` | `viewer+` | `never`（读取项目内 `ProjectRule` 正文） |
| `dc_write_cells` | `sequential` | `safe` | `editor+` | 单次写入超过阈值（如 > 50 格或覆盖非空格 > 20 格）触发人工审批 |
| `dc_add_rows` | `sequential` | `safe` | `editor+` | 单次新增超过阈值（如 > 50 行）触发人工审批 |
| `dc_delete_rows` | `sequential` | `never` | `owner` | `always`（必须展示受影响行数与行摘要） |
| `dc_run_python` | `sequential` | `never` | `editor+` | 复用 `python-executor` 校验与超时，按结果写入仍走 `dc_write_cells` |

### 2. 带参数的审批机制（`beforeToolCall`）

与 DSH 审批“不带参数、无法按阈值判断”不同，`pi-agent-core` 的 `beforeToolCall({ toolCall, args }, signal)` 在参数经 JSON Schema 校验后触发：
- 低于阈值：直接放行，进入 `execute()` 并经 `onUpdate` 向侧栏流式回报写入进度；
- 超过阈值或敏感操作（如删行）：向前端 SSE 推送 `approval_required` 事件（附带结构化摘要：项目名、受影响行数/字段、覆盖非空格数、样例预览），挂起 Promise 等待用户点击“批准/拒绝”或 `signal` 中止；
- 拒绝时返回 `{ block: true, reason: '用户拒绝了本次写入（可调整范围后重试）' }`，模型收到明确反馈而不是硬崩溃。

### 3. ChangeSet 精确归组

每次 `POST /api/projects/[id]/agent/runs` 在首次写操作时创建一条 `ChangeSet`（`actorType = 'agent'`, `triggeredBy = userId`, `agentSessionId = sessionId`, `model = modelId`），该次 run 内所有 `dc_write_cells` / `dc_add_rows` / `dc_delete_rows` 自动绑定同一个 `changeSetId`；工具返回 `structuredContent: { changeSetId, written, skippedLocked }` 供侧栏渲染“查看改动 / 整批撤销”卡片。

## 持久化数据模型草案（P2 单独送审 Prisma 迁移）

不修改现有业务表，仅在 P2 申请新增 2 张轻量会话表（与 `00` 既定的 `ChangeSet` / `CellChange` / `RowChange` 配合）：

- **`AgentSession`**：`id`, `projectId`, `createdBy`, `title`, `visibility`（`project` | `private`，默认 `project` 便于协作复盘）, `modelId`, `messages`（`Json`，存储 `agent.state.messages` 快照）, `status`（`idle` | `running` | `aborted` | `error`）, `updatedAt`。
- **`AgentRun`**：`id`, `sessionId`, `projectId`, `triggeredBy`, `changeSetId?`, `status`, `tokenUsage`（`Json`）, `startedAt`, `completedAt`。

*(注：多实例水平扩展时，`abort`/`steer`/`approve` 控制信令可经 Redis Pub/Sub 路由到持有活跃 `Agent` 实例的进程；单实例部署直接命中进程内 `Map<runId, ActiveRun>`。)*

## 重排后的分阶段路线（P0–P6）

| 阶段 | 承载的包 | 核心内容 | 依赖 | 需单独批准事项 | 完成标志 |
| --- | --- | --- | --- | --- | --- |
| **P0** | 本包 `DC_PI_AGENT_ARCHITECTURE` | 选型重构、ADR（P-D1~P-D7）、离线 Spike（P1–P7） | 无 | 批准选型切换 | 文档评审通过 + Spike 7/7 连续通过 |
| **P1** | `02` 阶段 B + `DC_AUTH_HARDENING` | 字段类型注册表；认证加固（可并行） | 02 阶段 A | 认证改动 | CheckpointB + 认证加固验收通过 |
| **P2** | 新包 `DC_P2_04_PI_AGENT_CHANNEL` | `ChangeSet` + `AgentSession`/`AgentRun` 迁移；`src/lib/agent` 嵌入 `pi-agent-core`/`pi-ai`；核心数据工具；`beforeToolCall` 审批；Project Agent 侧栏 v0（含 `abort`/`steer`） | P0、P1 | Prisma 迁移；新增 `pi-agent-core`/`pi-ai` 依赖 | 浏览器侧栏选行触发 Agent 批量写入、可中途停止/纠偏、可按 ChangeSet 整批撤销；`fauxProvider` 测试进 `npm run gates` |
| **P3** | `02` 阶段 C + `DC_P2_03_REALTIME_STREAM` | 前端查询层与状态切片（拆掉 `store.ts`）；统一实时事件信封（带 `actor` 与 `changeSetId`） | P2 | WS 协议切换 | 用户 A 触发 Agent 写入，用户 B 实时看到带署名的单元格更新 |
| **P4** | `DC_P2_05_RULES_AND_REVIEW` | 表格/画布 Diff 与署名审阅、按运行筛选、修正率统计；`ProjectRule` 存储与 `dc_load_rule` 按需注入 | P3 | Prisma 迁移 | 规则在 DC 编辑并版本化，Agent 按规则执行，协作者在表格内审阅 |
| **P5** | `DC_P2_07_DATA_SKILLS` | 抽取/清洗/分类模板；长批处理接入 BullMQ Worker；真实项目人工基线与修正率回收 | P4 | 无 | 核心结果指标拿到实测数据 |
| **P6** | `DC_P2_06_VISUALIZE_ENGINE` + 薄 MCP 出口 | Visualize 引擎增强；复用同一 Zod 清单暴露 MCP Server | P2 契约；P4 后任意时点 | MCP SDK（按需） | 外部 Claude Code/Codex/DSH 可通过 MCP 接入 DC |

```mermaid
flowchart LR
  P0[P0 Pi 选型与 Spike] --> P2
  P1A[P1 02 阶段 B] --> P2
  P1B[P1 认证加固] --> P2
  P2[P2 内嵌 Pi Agent 通道 + 侧栏 v0] --> P3[P3 02 阶段 C + 03 实时流]
  P3 --> P4[P4 规则与表格审阅]
  P4 --> P5[P5 数据 Skill + BullMQ 批处理]
  P4 --> P6[P6 Visualize + 薄 MCP 出口]
```

## 隔离验证 Spike 结果（2026-11-26 实测）

位置：[spikes/pi-agent-core/check.mjs](../../../spikes/pi-agent-core/check.mjs)，基于 `@earendil-works/pi-agent-core@1.6.1` + `@earendil-works/pi-ai@1.6.1`（内置 `fauxProvider`，零外网、零模型费用），在 Node `v24.6.0` 连续运行两次 **7/7 全部通过**：

| 编号 | 验证问题 | 实测结果 | 对 P2 设计的结论 |
| --- | --- | --- | --- |
| P1 | 标准 JSON Schema 工具 + 闭包上下文/ChangeSet 绑定 + `structuredContent` + `onUpdate` 流式进度 | **PASS** | Zod 4 `z.toJSONSchema()` 可直接作为工具参数；侧栏可实时展示批处理进度与 ChangeSet 卡片 |
| P2 | `beforeToolCall` 拿已校验参数按阈值阻断高风险写入 | **PASS** | 审批策略完全在 DC 服务端控制，拒绝时不执行写库并把原因回传给模型 |
| P3 | 运行中 `abort()` 向执行中工具传播 `AbortSignal` | **PASS** | 侧栏“停止”按钮可立即中止正在运行的批处理循环 |
| P4 | 运行中 `steer()` 在当前工具批次完成后注入纠偏指令 | **PASS** | 用户发现规则跑偏可直接纠偏，无需重开会话或丢弃前文 |
| P5 | `agent.state.messages` JSON 往返序列化并跨 `Agent` 实例恢复 | **PASS** | 会话可直接落 PostgreSQL `Json` 字段，支持无状态多轮恢复与多人查看 |
| P6 | 单进程内两租户 `(projectId, userId)` 并发运行隔离 | **PASS** | 零状态串扰，彻底证明无需每用户容器 |
| P7 | 工具返回 `image` 内容块进入下一轮模型请求 + `identity: { attribution: null }` | **PASS** | 附件图片可直接交由多模态模型抽取，且不发送归因头 |

## Risks

| Risk | Level | Mitigation | Verification |
| --- | --- | --- | --- |
| 服务端直连模型产生费用滥用 | Medium | P2 实施项目/用户级配额与单次 run 最大轮次/Token 上限，支持 BYOK | API 契约测试断言超限拒绝 |
| 长时间 Agent 批处理导致 Next.js 请求超时 | Medium | P2 先限制单次交互批大小并强制流式心跳；P5 将大批量任务迁入现有 BullMQ Worker | 压测 + 超时恢复测试 |
| `pi-ai` 传递依赖含多个云厂商 SDK 增大服务端依赖体积 | Low | 仅服务端加载（不打入浏览器 client bundle），不影响 `bundle-budget`；必要时排查 tree-shaking | `bundle-budget` + `arch-boundaries` 门禁 |
| 多实例部署下 `abort`/`steer`/`approve` 落到不同实例 | Low | 初期单实例内存 Map；多实例时经既有 Redis Pub/Sub 转发控制信令 | 单元/集成测试覆盖控制通道 |
