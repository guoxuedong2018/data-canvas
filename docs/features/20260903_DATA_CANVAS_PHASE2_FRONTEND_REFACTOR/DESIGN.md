# Data Canvas 二期前端重构 - Design

本文只写程序级的设计：复用什么，怎么拆，批准点在哪，风险是什么。目标架构、拓扑、工具目录与规则形态是 00 的产出，位于 `../20260914_DC_P2_00_DESIGN_BASELINE/`，这里只引用。

## Reuse Analysis

| Area | Existing asset | Reuse strategy |
| --- | --- | --- |
| Agent runtime | deepseek-harness，00 锁定 0.1.5-rc.2 | 整体复用模型选择、skill、工具、MCP、插件、审批与权限、后台任务、子 agent、附件、hooks 与 agent 界面。Data Canvas 只以插件包贡献领域能力。21 项能力的逐项决策见 00 的 `dsh-reuse.md` |
| Review surface | 现有表格与画布 | 人审查 agent 结果的主界面。增强署名、旧值、按运行筛选、整次撤销、媒体预览等 9 个缺口，见 00 的 `review-ux-gaps.md` |
| Domain / API | API v1、OpenAPI 的 Zod 契约、operations 核心 | 领域工具的 schema 直接来自现有 Zod 契约，23 个工具中标为现有的部分逐个对到文件路径，见 00 的 `tool-catalog.md` |
| Realtime | 独立的 WebSocket 服务 `server/websocket-server.ts` | 它成为序号、锁、在线状态与回放缓冲的唯一权威，应用进程经内部入口向它发布；事件信封增加 seq、actor、changeSetId、opId。Redis 目前是可选组件，二期不依赖它。见 ADR-6 |
| Frontend | Next.js 16、React、zustand、react-data-grid | 原地治理，不换框架。分层为 app、features、entities、shared，单向依赖 |
| Governance | DoveLoop 云端项目与本地 `.doveloop/` 工作区 | 每个子需求一个 FRS 包、一个审批边界。可信验证只执行 `.doveloop/verifications.json` 里登记的命令 |

## Approach

1. **先测量再改。** 00 不改产品代码，产出基线、设计与决策清单。后面每条需求的收益都对照这份基线。
2. **先装门禁再重构。** 01 建测试、CI 与只降不升的棘轮，之后的重构才有安全网。
3. **自下而上。** 02 拆状态与数据层，03 统一实时事件流并引入署名，04 在这两层之上接入 agent 运行时，05 交付规则入口与审查体验。
4. **尽早纵切。** 04 与 05 交付后做第一次端到端演示：一个 dsh 会话按项目规则从图片字段抽取结构化字段，协作者实时看到带署名的结果并直接修正，整次运行可一键撤销。
5. **价值收口。** 06 与 07 交付分析与首批数据 skill，用真实项目试运行回收每百行人工分钟数与人工修正率。

## Scope

总需求的 scope.include 只有本包目录。`src`、`server`、`prisma`、`.github` 等代码路径全部在 scope.exclude 里，总需求不能直接改代码。

需要用户单独批准的高风险改动，集中在四个子需求的合同里：

| 批准点 | 所在子需求 |
| --- | --- |
| 新增测试与边界工具的依赖，解除 `.github` 忽略并新增 CI，React 19 升级 | 01 |
| WebSocket 协议的版本协商与切换，结束时移除旧的消息词汇 | 03 |
| 变更集、作用域令牌与项目规则的 Prisma 迁移，合部署 compose 形态，Python 执行器隔离 | 04 |
| Vega-Lite 等图表依赖 | 06 |

## Data Model Impact

总需求本身没有数据模型改动。子需求的草案如下，实施时各自申请 Prisma 迁移的批准：

- 事件信封增加 seq、actor、changeSetId、opId，支持按 seq 回放。由 03 实施，不需要数据库迁移的部分先行。
- ChangeSet、CellChange、RowChange：每次写入归属一个变更集，带 actor 与来源，支持整次撤销。由 04 实施。
- ProjectRule 与作用域令牌：规则即 skill，令牌限定用户、项目、读写、行数与过期。由 04 实施。

草案全文见 00 的 `architecture.md` 与 `rules-as-skills.md`。

## API / MCP / CLI Contract

总需求不新增接口。程序级只有一项验证：

| 验证 ID | 命令 | 归属 | 映射 |
| --- | --- | --- | --- |
| phase2-program-audit | `node scripts/gates/phase2-program-audit.mjs` | 由 01 实现并注册 | P1、P3 |

子需求新增的接口包括 API v1 面向 agent 的写入变体、dsh 插件包的领域工具、远程 skill provider 与 MCP 出口，合同在各自的 FRS 里。全部 22 个验证 ID 的命令、归属与注册时点见 00 的 `verification-plan.md`。

## Execution Logic

```text
00 交付，用户逐条决定 16 条 ADR
按依赖顺序，对每个子需求：
  补齐标准文档包，用户批准合同
  在 scope 内实现，交付前注册自己的验证 ID
  在交付 commit 上运行可信验证，登记证据，用户人审
  回收该需求对应的结果指标
04 与 05 交付后做纵切演示，本地开发与合部署拓扑各一次
8 个子需求全部 delivered 后运行 phase2-program-audit
用户人审 P2 与 P4，总需求 delivered
```

开发全部由 Claude 执行，没有人工开发周期。推进顺序只由依赖关系和每条需求的交付门禁决定。

## Risks

| Risk | Level | Mitigation | Verification |
| --- | --- | --- | --- |
| dsh 是开发预览版，接口随版本变化 | 高 | 锁定精确版本；插件包只做薄适配，领域操作留在 Data Canvas 核心；升级时重跑合部署检查 | 00 的 spike-codeploy-check，04 的 codeploy-isolation |
| 重构引入回归 | 高 | 01 先建 7 条核心链路的 E2E、视觉回归与棘轮 | e2e-smoke、visual-regression |
| agent 批量写错数据 | 高 | 每次写入带署名并归属变更集，整次可撤销；批量覆盖与删除走 dsh 审批 | 04 的 agent-tool-contract，05 的 review-e2e |
| 合部署下用户之间数据或凭据泄漏 | 高 | 每用户一个 dsh 运行时，网关代持 cookie，运行时出口只到网关与模型 | 00 已验证 5 项隔离检查，04 扩展 |
| 收益无法证明 | 中 | 00 定义人工基线口径，07 用真实项目试运行回收；没测的指标保持 unknown，不写 0 | P3 |
| 生产平台是阿里云 SAE，应用拿不到容器 API | 高 | 执行器先从 App 容器里拆出来；agent 平面部署在一台有容器 API 的主机上，App 可以留在 SAE。见 ADR-9、ADR-13 | 用户确认主机；04 的 codeploy-isolation |
| 现有接口的鉴权缺口：SSE 与 WebSocket 不校验项目成员，viewer 可以写单格，文件读取不鉴权 | 高 | 作为独立的安全缺陷先修，是 03 的前置条件 | 03 的 realtime-contract 增加越权用例 |
| 已知产品缺陷阻断审查主流程 | 中 | 同页连续编辑卡死作为独立 P0 缺陷先修，01 的 E2E 加入连续编辑用例 | e2e-smoke |
| 范围蔓延 | 中 | 每个子需求一个审批边界；非核心工作列为后续候选，见 ADR-11 | 各需求的云端范围审查 |

## Decisions

程序级决策共 16 条，唯一来源是 00 的 `../20260914_DC_P2_00_DESIGN_BASELINE/decisions.md`。2026-09-19 的内容评审更正了其中 8 条的背景事实，调整了 5 条的推荐，修订记录在该文件末尾。每条含背景、可选方案、推荐、影响的子需求与不批准时的替代方案。本文不复制内容，只记录状态：

| Question | Decision | Rationale |
| --- | --- | --- |
| ADR-1 不做 Next.js 到 Vite 的迁移 | 已批准，2026-09-20 | 实测的痛点与框架无关，换前端会让两套前端长期并存 |
| ADR-7 agent 建立在 deepseek-harness 上 | 已批准，2026-09-20 | 不重复造运行时，Data Canvas 专注领域能力 |
| ADR-8 审查回到表格与画布，不建审查队列 | 已批准，2026-09-20 | 复用已有界面，质量用人工修正率度量 |
| ADR-13 目标拓扑为合部署，每用户一个 dsh 运行时 | 已批准，2026-09-20 | dsh 在一个 home 内没有用户隔离，00 的 spike 已验证路径可行；agent 平面需要一台能运行 compose 的主机 |
| 其余 12 条，含状态库、测试栈、CI、React 19、事件扇出、执行器隔离、图表规范、后续候选、阈值、规则即 skill、首要用例、迁移漂移 | 已批准，2026-09-20，全部按各条的推荐方案 | 见各条 ADR |
| 01 至 07 的标准文档包何时补齐 | 2026-09-19 用户决定：各自送审前补齐，放在 ADR 定案之后 | ADR 的结论会改变子需求的设计，提前写会返工 |
