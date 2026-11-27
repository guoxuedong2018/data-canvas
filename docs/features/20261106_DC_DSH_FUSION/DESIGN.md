# DC 与 DSH 融合 - Design

本文覆盖两部分：
- 融合的程序级设计：架构、边界、工具契约、版本策略、分阶段路线。
- S0 spike 的设计。

S2 及以后各阶段的详细设计在各自的包里写，本文只给出它们的输入与约束。决策正文见 `decisions.md`，DSH 的事实见 `dsh-rebaseline.md`。

## Reuse Analysis

| Area | Existing asset | Reuse strategy |
| --- | --- | --- |
| agent 运行时 | DSH 0.2.x | 模型、会话、agent 循环、工具调度与审批界面、skill、子 agent 与编排、后台任务与定时、附件、agent 界面、插件的安装与升级，全部复用 DSH。DC 不写 agent 运行时 |
| 写入 | 02 阶段 A 的 operations 核心（`src/lib/operations`） | agent 的写入与人的写入走同一条路：校验角色、持久锁与版本，提交后发布事件。S2 在核心里落 ChangeSet |
| 契约 | 02 的 Zod 契约（`src/lib/contracts`）；API v1 的 OpenAPI 契约（`src/lib/openapi`） | 工具清单的输入 schema 由 Zod 4 自带的 `z.toJSONSchema` 生成（zod 4.4.3 已安装），不新增依赖 |
| 鉴权 | `ApiKey`：SHA-256 哈希、过期、停用、单次导入行数上限 | 作用域令牌在 S2 扩展它或新建模型，由 S2 的包定；与认证加固（D6）一起送审 |
| 工具目录 | 00 的 `tool-catalog.md`：23 个工具，含作用域、审批阈值、批量与幂等 | S2 以它为初稿生成清单，后端映射按 02 的核心更新 |
| 规则 | 00 的 `rules-as-skills.md` | 文件格式与 provider 接口沿用，由 S4 实施。S2 期间规则用本机的 `SKILL.md` 文件，格式相同，不算过渡实现 |
| 审阅 | 表格与画布；00 的 `review-ux-gaps.md` | 由 S4 实施 |
| 门禁 | `npm run gates`，13 个门禁，含 api-contract | S2 扩展 api-contract；插件包的契约检查另行登记 |
| spike 经验 | `spikes/dsh-codeploy`：mock-llm、网关原型、检查脚本 | S0 沿用 mock-llm 与检查脚本的结构；DSH 一侧的配置与插件按新版本重写 |

## 架构

```mermaid
flowchart LR
  subgraph Browser[用户浏览器]
    T1[DC 标签页]
    T2[DSH 标签页<br/>127.0.0.1]
  end
  subgraph Local[用户本机：owner 就是这个用户]
    DSH[DSH 运行时<br/>D7 锁定的版本]
    PKG[DC 插件包<br/>通用工具适配器<br/>规则 skill provider<br/>DC 预设与审批策略]
    CRED[(DSH 凭据：<br/>模型账号或 Key<br/>DC 作用域令牌)]
  end
  subgraph DC[托管的 Data Canvas]
    API[API v1 与 agent 接口<br/>令牌校验、工具清单]
    CORE[operations 核心<br/>唯一写入者]
    DB[(PostgreSQL<br/>ChangeSet、CellChange)]
    RT[实时发布]
    MCP[MCP 出口<br/>同一份清单]
  end
  OTHER[Claude Code、Codex 等]
  T1 --> API
  T2 --> DSH
  DSH --- PKG
  PKG -->|启动时拉取清单，带 ETag| API
  PKG -->|调用：令牌、会话 id、调用 id| API
  API --> CORE --> DB
  CORE --> RT --> T1
  OTHER --> MCP --> CORE
```

一次运行的完整时序与失败路径见 FLOW.md。

## 边界

| 归属 | 内容 |
| --- | --- |
| DSH | 模型与供应商；会话与上下文；agent 循环；工具调度与审批界面；skill 的注册与加载；子 agent 与编排；后台任务与定时；图片、Office 与 PDF 附件；agent 界面；插件的安装与升级 |
| DC | 数据与权限：唯一写入者、角色、锁、版本；作用域令牌的签发与校验；工具契约（清单、schema、审批规则、结果形状）；ChangeSet 与整次撤销；规则的存储与版本；审阅体验（署名、旧值、按运行筛选、撤销、修正率）；音视频预处理；MCP 出口 |
| DC 插件包（唯一跨边界的代码） | 按清单生成工具的通用适配器；规则 skill provider；DC 预设；风险工具的 pre-execute 审批策略，阈值来自清单；数据外发开关的默认值（D4） |

红线：
- 插件包不访问数据库与上传目录，不硬编码地址，不缓存项目数据。
- DC 的服务端与前端不 import 任何 DSH 包，DC 的发布与 DSH 版本解耦。
- 领域逻辑只在 DC：插件包里没有针对某一个工具的代码。新增或修改工具只改 DC 的清单。
- 现有的字段级 AI（`src/app/api/execute/ai/route.ts`，用 OpenAI SDK 直连 DeepSeek）保留。它是逐格的确定性函数；agent 做跨行、跨字段的批处理与非结构化工作。两者都经 operations 核心写入，按 actor 区分。

## 工具清单（D2）

下面是草案，字段的最终形状由 S2 的包确定。

**清单本身。**
- 由 DC 服务端从注册的工具定义生成，经一个只读端点提供，带 ETag。
- 清单有 `manifestVersion`。适配器声明自己支持的版本，遇到不支持的版本时拒绝注册，并给出明确提示。

**每个工具条目的字段。**

| 字段 | 含义 |
| --- | --- |
| `name` | `dc_` 前缀的 snake_case 名称，沿用 00 的 `tool-catalog.md` |
| `description` | 给模型看的说明，包括何时使用与限制 |
| `inputSchema` | JSON Schema，由对应的 Zod 契约生成 |
| `output` | 结果形状：`json`、`attachments`（图片等，交给模型作为附件）、`file` |
| `scopes` | 需要的作用域，如 `project:read`、`project:write` |
| `approval` | `never`、`always`，或阈值规则：用参数推出的计数（行数、单元格数、覆盖的非空格数）与阈值比较，超过时 ask；附审批理由的模板，必须写出项目、范围与操作 |
| `http` | 后端映射：方法、路径模板、参数如何放进路径、查询与请求体 |
| `idempotency` | 写工具的幂等键来源，默认由调用 id 推出 |

**通用适配器的行为。**
1. 插件启动时拉取清单，并按 ETag 定期刷新。清单变化时按 DSH 的条件工具机制重新注册。
2. 调用时读取作用域令牌：本机形态用 DSH 凭据引用，合部署用每次调用重读的文件。
3. 请求附带以下头：
   - `Authorization`
   - 会话 id
   - 调用 id
   - `Idempotency-Key`
4. 把 DC 的错误映射成工具失败，并给模型可执行的提示：

   | 状态 | 含义 |
   | --- | --- |
   | 401 | 令牌缺失或过期 |
   | 403 | 角色或作用域不足 |
   | 409 | 版本冲突 |
   | 423 | 锁定 |
   | 413 | 超过单次上限 |

5. 图片类结果转成 DSH 的图片附件。
6. pre-execute 策略按清单的 `approval` 规则决定 ask 还是放行，用 `displayReason` 显示理由。

**MCP 出口。**
- 由同一份清单生成，使用同一套令牌与作用域。
- MCP 调用带不了 DSH 的会话身份，写入的归组方式由 S2 设计（见下一节）。

## ChangeSet 的归组

这一节是 S2 的设计输入。

- 原生工具的执行输入里有 `agent`、`callId` 与 `rootCallId`（DSH `packages/core/tools/src/contracts.ts` 第 174 至 224 行）。适配器把会话 id 与调用 id 放进请求头，具体取法由 S0 的 Q1 确认。
- 服务端用“令牌的用户 + 会话 id”找到或创建一个打开的 ChangeSet：
  - 第一次写入时创建；
  - 空闲超过阈值后关闭；
  - 同一会话之后的写入开一个新的 ChangeSet。
  阈值与是否按轮次切分，由 S2 根据 Q1 的结果确定。
- MCP 调用与没有会话头的 API 调用，按“令牌 + 空闲窗口”归组。
- 人在界面上的一次编辑、一次粘贴、一次导入，各自是一个 ChangeSet，沿用 00 `architecture.md` 5.2 的语义。
- ChangeSet、CellChange、RowChange 的模型以 00 `architecture.md` 5.1 为初稿。保留策略与 Prisma 迁移在 S2 送审。

## DC 预设与数据外发

**DC 预设随插件包发布。** 初稿如下，S0 定稿：

| 包含 | 不包含 | 不包含的理由 |
| --- | --- | --- |
| DC 工具、skill 工具、`read_image`、待办工具、提问工具、`present` | `plugin_manager`、`plugin_market` | 会修改整个 profile 的插件 |
| | 定时工具 | 能读、改、删整个 Host 的任务 |
| | `web_fetch` | 能访问私网，并会把数据带出去 |
| | shell 与写文件工具 | DC 的工作不需要；收窄工具面 |

- 本机形态下用户拥有整个运行时，预设的作用是收窄工具面、控制成本、改善体验，不是安全边界。
- 合部署的安全边界仍是容器与网络（S6）。

**数据外发（D4）。**
- DC 插件包的 bundle 补丁把 `dsh_session_log` 与 `dsh_plugin_packages` 默认关闭，插件说明里写明怎样重新打开。
- 补丁能否覆盖这两行由 S0 的 Q5 确认。不能覆盖时，改为在安装说明里给出 profile 补丁，并在插件启动时检测并提示。

## 版本策略（D7）

- 锁定精确版本：S0 开工时最新的 0.2.x rc。spike 与插件包的 lockfile 把全部 `@deepseek-ai/*` 包锁在同一个版本。
- 插件包的 `engines.dsh` 写在一个 minor 之内。
- 升级流程：
  1. 读新版本的升级指南；
  2. 跑插件包的契约检查与 S0 的 spike 检查；
  3. 更新 `dsh-rebaseline.md` 的版本表；
  4. 再决定升不升。
- DC 的服务端与前端不依赖任何 DSH 包。

## 分阶段路线（D3）

| 阶段 | 承载的包 | 内容 | 依赖 | 需要单独批准的事项 | 完成标志 |
| --- | --- | --- | --- | --- | --- |
| S0 融合基线 | 本包 | <ul><li>决策与 DSH 再基线</li><li>本机 spike 回答 Q1 至 Q7</li><li>更新 parent 的子需求表</li></ul> | 无，可以与 S1 并行 | spike 自带的依赖：锁定版本的 DSH 包、MCP SDK；本机 Node 升到 24.9 以上 | ACCEPTANCE.md 全部通过 |
| S1 02 阶段 B | `20260914_DC_P2_02_DATA_LAYER` | 字段类型注册表，按原计划；给工具契约提供值的校验与序列化 | 02 阶段 A | 无新增 | CheckpointB |
| 前置：认证加固 | `20260921_DC_AUTH_HARDENING`，需对照 main 重写后送审 | 明文密码兜底、登出、WebSocket 密钥、黑名单 | 无 | 认证改动；是否用 Redis 由该包定 | 该包验收通过 |
| S2 agent 写入通道 | 新包 `DC_P2_04_AGENT_CHANNEL`，取代原 04 的大部分 | <ul><li>作用域令牌</li><li>ChangeSet、CellChange、RowChange</li><li>按运行撤销的 API</li><li>agent 接口：分页读，批量写带 expectedVersion 与 opId，批量加删行等</li><li>工具清单端点</li><li>DC 插件包 v0</li><li>MCP 出口</li></ul> | S0、S1、认证加固 | Prisma 迁移；认证改动；插件包的依赖与发布方式；MCP SDK（如需要） | 本机 DSH 会话批量写入单元格；DC 能按运行查询与整次撤销；api-contract 扩展通过；插件包契约检查在锁定的 DSH 上通过 |
| S3 02 阶段 C 与 03 实时 | 02 的包，加 `DC_P2_03_REALTIME_STREAM` 的新包 | 查询层与状态切片，删除 `store.ts`；单一 WebSocket 权威；事件信封从一开始就带 actor、changeSetId | S2 | WebSocket 协议切换 | 协作者实时看到带署名的 agent 写入；02 交付 |
| S4 审阅与规则 | `DC_P2_05_RULES_AND_REVIEW` 的新包 | <ul><li>表格与画布里的署名、旧值、按运行筛选、整次撤销、修正率</li><li>ProjectRule 迁移、规则入口</li><li>远程 provider 接进插件包</li></ul> | S3 | Prisma 迁移 | 规则在 DC 编辑，agent 按版本使用，审阅在表格里完成 |
| S5 首批数据 skill | `DC_P2_07_DATA_SKILLS` 的新包 | 抽取、清洗、分类的模板；真实项目试运行；人工基线与修正率 | S4；人工基线的计时输入 | 无 | 指标有实测值 |
| S6 合部署 agent 平面 | 新包 `DC_P2_08_AGENT_CODEPLOY`，取代原 04 的合部署部分 | 在当时的 DSH 版本上重做 spike；网关、运行时管理器、出口代理；按 `dsh-rebaseline.md` 第 5 节重写拓扑 | S5，以及主机决策 | 部署配置、主机 | 两用户隔离检查通过 |
| S7 Visualize 引擎 | `DC_P2_06_VISUALIZE_ENGINE` 的新包 | 按原计划 | S2 的令牌与契约；S4 之后任意时点 | Vega-Lite 依赖 | 按原计划 |

```mermaid
flowchart LR
  S0[S0 融合基线] --> S2
  S1[S1 02 阶段 B] --> S2[S2 agent 写入通道]
  AH[认证加固] --> S2
  S2 --> S3[S3 02 阶段 C 与 03]
  S3 --> S4[S4 审阅与规则]
  S4 --> S5[S5 首批数据 skill]
  S5 --> S6[S6 合部署]
  S4 --> S7[S7 Visualize]
```

**旧 key 的去向。**

| 旧 key | 去向 |
| --- | --- |
| `DC_P2_03_REALTIME_STREAM` | 进入 S3 |
| `DC_P2_04_AGENT_RUNTIME` | 拆成 S2 的 `DC_P2_04_AGENT_CHANNEL` 与 S6 的 `DC_P2_08_AGENT_CODEPLOY`；规则的存储与 provider 移到 S4 |
| `DC_P2_05_RULES_AND_REVIEW` | 进入 S4 |
| `DC_P2_06_VISUALIZE_ENGINE` | 进入 S7 |
| `DC_P2_07_DATA_SKILLS` | 进入 S5 |

它们都还没有写包，只有 DoveLoop 时期的云端合同草稿，开工前各自按 CLAUDE.md 写包送审。

## S0：融合 spike

### 目录与隔离

位置：`spikes/dsh-fusion/`，与 00 的 `spikes/dsh-codeploy` 并列，不改后者。

| 路径 | 内容 |
| --- | --- |
| `package.json`、`package-lock.json` | spike 自己的依赖。锁定版本的 DSH 包与 MCP SDK 只装在这里，不进根目录的 `package.json` |
| `mock-llm/` | 按 DSH DeepSeek 适配器使用的 Messages 协议，用流式响应按剧本返回工具调用；记录每个请求的工具清单、附件与顶层字段 |
| `mock-dc/` | 提供清单端点、两个只读端点（其中一个返回图片）、一个写端点、一个 MCP 端点，以及一个嵌入探测页；记录每次请求的头与参数 |
| `bundle/` | 适配器原型，打成一个 DSH bundle：`dsh.bundle.patch`、`engines.dsh`、DC 预设、规则 provider（返回 1 条规则）、审批策略、数据外发默认值 |
| `check.mjs` | 用 DSH SDK 驱动会话，断言 Q1 至 Q6，把结果写进 `spike-report.md` 的数据部分 |
| `README.md` | 运行方式与已知限制 |
| `spike-report.md` | Q1 至 Q7 的答案、证据，以及对 S2 设计的影响 |

隔离约束：
- 只用 `.mjs`：根目录的 tsconfig 只匹配 `**/*.ts`，Biome 的 include 也不包含 `spikes/`，所以 spike 不进类型检查与 lint。
- spike 不连接 DC 的数据库，也不调用 DC 的真实接口。
- spike 不访问外网，只在安装依赖时用 npm 镜像。
- 模型由 mock-llm 驱动，不产生费用，也没有数据外发。

### 要回答的问题

| 编号 | 问题 | 判定方式 | 影响 |
| --- | --- | --- | --- |
| Q1 | 原生工具能否稳定取到会话 id 与调用 id | mock-dc 记录的请求头：同一会话的多次调用会话 id 相同；不同会话的不同；会话恢复后不变 | ChangeSet 的归组方式。取不到时，S2 改用“令牌 + 空闲窗口”，并在 S2 的包里记下代价 |
| Q2 | pre-execute 策略能否按参数决定 ask，并显示 `displayReason` | SDK 的审批回调收到的理由含项目、范围与操作；超过阈值时询问，没超过时放行；拒绝后 mock-dc 没有收到写请求 | 风险写入的审批方式 |
| Q3 | 工具结果里的图片能否作为图片附件交给模型 | mock-llm 收到的下一次请求含图片块 | `dc_read_attachment` 的结果形状 |
| Q4 | 规则 provider 在新版本上能否列出并加载规则 | SDK 会话里 skill 工具能加载 provider 提供的规则正文；记录 skill 名的校验规则 | S4 的 skill 命名 |
| Q5 | DC 预设与数据外发默认值 | DC 预设能否成为插件包所在 profile 的默认预设；向 mock-llm 暴露的工具集合等于预设清单；`session-log-deepseek` 与插件清单的生效配置为关闭 | D4 的实现方式；DC 预设定稿 |
| Q6 | 经 mcp-manager 接入 mock-dc 的 MCP 端点时丢掉什么 | 记录 DSH 发给 MCP 服务器的头与元数据，以及审批策略是否作用于 MCP 工具 | MCP 出口的写入归组；D2 的退路 |
| Q7 | 同站 iframe 能否嵌入 DSH 界面 | 手工探测：mock-dc 的探测页在 127.0.0.1 的另一端口（同站、跨源）与 localhost（跨站）各嵌一次 DSH，记录能否加载与鉴权，以及 frame 相关的响应头 | D5 的重新评估；留给 S6 |

关于 Q5 的补充：用 mock 地址时，DSH 可能不认为是官方 DeepSeek 端点，于是不发这两个字段。这时以生效配置为准，并在报告里注明。

### 前置条件

- 本机 Node 升到 24.9 以上，现在是 v24.6.0。用 nvm 安装，不改仓库里的任何版本声明。
- npm 镜像沿用记忆里的 npmmirror 做法。

## Scope

本包允许修改的路径：
- `docs/features/20261106_DC_DSH_FUSION/**`
- `spikes/dsh-fusion/**`（S0 实施时）
- `docs/features/20260903_DATA_CANVAS_PHASE2_FRONTEND_REFACTOR/README.md` 与 `STATE.md`：只改子需求表与链接（D8）
- `docs/features/20260914_DC_P2_02_DATA_LAYER/STATE.md`：只记阶段 C 的暂停

不改 `src/**`、`server/**`、`prisma/**`、`scripts/**`、根目录的 `package.json` 与 `package-lock.json`、00 的任何文件。

## Risks

| Risk | Level | Mitigation | Verification |
| --- | --- | --- | --- |
| DSH 在实施期间大改插件或工具机制 | 高 | 契约在 DC；适配器通用且薄；精确锁版本；按 minor 评估升级；退路是只提供 MCP | 插件包契约检查；S0 spike 检查可重跑 |
| 原生工具拿不到稳定的会话身份 | 中 | S0 的 Q1 先回答；拿不到时用“令牌 + 空闲窗口”归组 | Q1 |
| 本机形态的安装门槛挡住目标用户 | 中 | 待用户补充的事实 1；插件包提供一步安装说明；S6 是兜底 | 用户输入 |
| 价值仍无法证明 | 中 | S5 把人工基线与修正率作为验收项；没测的保持 unknown | S5 |
| agent 批量写错数据 | 高 | 所有写入经核心，带署名并归入 ChangeSet，整次可撤销；风险写入走 DSH 审批 | S2 的 api-contract 与插件包契约检查 |
| 作用域令牌引入新的攻击面 | 高 | 认证加固先行（D6）；令牌限定项目、作用域、单次上限与有效期，服务端逐次与角色取交集 | S2 的越权用例 |
| 数据经 DSH 外发 | 中 | D4 默认关闭；合部署强制关闭并由出口限制兜底 | Q5 |
| spike 的结论只代表锁定的版本 | 低 | 升级时重跑 spike 检查 | `check.mjs` |

## Decisions

| Question | Decision | Rationale |
| --- | --- | --- |
| D1 首个交付形态 | 本机 DSH 加托管 DC；合部署推迟到 S6 | DSH 单用户且变化快；合部署的基础设施重，设计已过时 |
| D2 工具契约 | 契约归 DC；插件包与 MCP 由同一份清单生成 | 隔离 DSH 的 API 变化；原生工具拿得到会话身份 |
| D3 顺序 | S0 与 S1 并行 → 认证加固 → S2 → S3 → S4 → S5 → S6；S7 在 S4 之后 | agent 通道不依赖客户端重构；03 的信封只设计一次 |
| D4 数据外发 | 插件包默认关闭会话日志上传与插件清单 | 项目数据不默认流向第三方日志 |
| D5 agent 界面 | 用 DSH 自己的界面；S0 只探测嵌入 | DSH 没有嵌入支持 |
| D6 认证加固 | 排在 S2 之前 | 作用域令牌与它是同一个攻击面 |
| D7 版本 | 精确锁定 rc，engines 限定在一个 minor 内，按 minor 评估升级 | 没有正式版，每个版本都可能有破坏性变更 |
| D8 包结构 | 新建本包，parent 只改子需求表与链接，00 不改 | 历史结论与新结论分开 |

全部于 2026-11-06 批准，正文见 `decisions.md`。
