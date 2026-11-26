# Data Canvas 二期前端重构

> Status: draft，未批准
> Feature Key: `DATA_CANVAS_PHASE2_FRONTEND_REFACTOR`
> Level: composite · Milestone: Phase 2 · M0–M3
> 标题是 2026-09-03 建立时的旧名。现在的范围是 agent 原生化加前端架构治理，以 Goal 为准。
> 2026-11-06：DSH 已从 0.1.5-rc.2 演进到 0.2.2-rc.1。用户确认融合决策 D1 至 D8 后，子需求的拆分与顺序以 `../20261106_DC_DSH_FUSION/` 为准。
> 2026-11-26：围绕“单人/多人协作构建一个 Project 下的数据”重新评估后，起草 `../20261126_DC_PI_AGENT_ARCHITECTURE/`（draft，待批准 P-D1~P-D7），拟以内嵌 `@earendil-works/pi-agent-core` + `@earendil-works/pi-ai` 替代 DSH 主运行时与每用户容器合部署（S6），并已完成 7/7 离线 Spike 验证。批准后路线以新包 P0–P6 为准。

## Problem

1. **人的时间花在重复操作和非结构化数据上。** 用户逐格抄录图片里的信息，逐行清洗文本，逐条打标签。现有的 AI 功能只有单元格级的执行与代码辅助，没有能承接整批工作的 agent。历史只记录危险操作，逐格写入没有署名，无法按一次运行整批审查或撤销。
2. **前端的现状撑不住 agent 原生的改造。** 00 在 commit 012802a 上实测：最大源文件 3005 行，`store.ts` 2978 行，Biome 错误 1239 个，核心链路的 E2E 覆盖为 0，构建跳过类型校验，项目页 First Load JS 为 gzip 1368 KB，最大 client chunk 3043 KB。
3. **实时协作没有统一的事件流。** 服务端的写入只经 SSE 到达同一进程的客户端，页面收到后整页重新加载，WebSocket 通道收不到；成员变更不发任何事件；兜底轮询只挂在首页，不在项目页。在 src/lib/realtime 与 server 之外直接创建实时传输的文件有 3 个。事件里没有 actor，人和 agent 的写入区分不开。SSE 与 WebSocket 都不校验项目成员关系。

## Goal

把 Data Canvas 升级为 agent 原生的数据画布：重复操作与非结构化数据处理交给建立在 deepseek-harness 上的 agent，人只定义规则和审查交付结果。前端在 Next.js 16 内原地治理，对外 API 保持向后兼容，WebSocket 协议在 03 内经版本协商平滑切换，由 8 个子需求按依赖顺序交付。

## Non-Goals

- 总需求自己不改任何代码。它的 scope 只有本包目录，代码改动都在子需求里，各自审批。
- 不自建 agent 运行时，不按项目建 agent。模型选择、skill、工具、MCP、插件、审批、后台任务与 agent 界面都复用 dsh。
- 不建审查队列和 Proposal 审批流。人在现有的表格与画布里审查和修正。
- 不做 Next.js 到 Vite 的迁移，见 ADR-1。
- 不破坏对外 API 的向后兼容。WebSocket 协议只有与服务端一起部署的前端这一个客户端，它在 03 内经版本协商平滑切换，结束时移除旧的消息词汇。Prisma 迁移、依赖变更、CI 与部署配置的改动由对应子需求单独申请批准。
- 下列事项是后续候选，不在二期内：组件域拆分，Tailwind 4 与 TypeScript 6 升级，开源就绪，按数据变化触发 skill 的反应式 agent，合部署的生产编排与弹性伸缩。

FRS.json 里的 nonGoals 还是 2026-09-03 Codex 起草时的三条旧内容。云端的 `doveloop_ensure_feature` 没有 nonGoals 参数，目前无法更新，以本节为准。

## Sub-Requirements

2026-11-06 起按融合包 `../20261106_DC_DSH_FUSION/` 的分阶段路线 S0 至 S7 推进（D3）。状态取自各包的 STATE.md；2026-11-04 退出 DoveLoop 后不再有云端状态。

| 阶段 | Key | 内容 | 依赖 | 状态（2026-11-06） |
| --- | --- | --- | --- | --- |
| — | DC_P2_00_DESIGN_BASELINE | 设计与基线（基于 dsh 0.1.5-rc.2，保留为历史基线） | 无 | delivered |
| — | DC_P2_01_QUALITY_GATES | 底座与门禁：测试、CI、棘轮、React 19、代码切分 | 00 | delivered |
| S0 | DC_DSH_FUSION | 融合基线：D1 至 D8、DSH 再基线、本机 spike | 无 | draft |
| S1 | DC_P2_02_DATA_LAYER 阶段 B | 字段类型注册表 | 02 阶段 A | 阶段 A 已合并，B 未开始 |
| 前置 | DC_AUTH_HARDENING | 认证加固 | 无 | draft，待对照 main 重写 |
| S2 | DC_P2_04_AGENT_CHANNEL | agent 写入通道：作用域令牌、ChangeSet、工具清单、插件包、MCP 出口（取代原 04 的大部分） | S0、S1、认证加固 | 未写包 |
| S3 | DC_P2_02_DATA_LAYER 阶段 C、DC_P2_03_REALTIME_STREAM | 查询层与状态切片；实时事件流，信封带 actor 与 changeSetId | S2 | 未开始 |
| S4 | DC_P2_05_RULES_AND_REVIEW | 审阅体验、规则存储与入口、远程规则 provider | S3 | 未写包 |
| S5 | DC_P2_07_DATA_SKILLS | 首批数据 skill，人工基线与修正率的实测 | S4 | 未写包 |
| S6 | DC_P2_08_AGENT_CODEPLOY | 合部署 agent 平面（取代原 04 的合部署部分） | S5，以及主机决策 | 未写包 |
| S7 | DC_P2_06_VISUALIZE_ENGINE | Visualize 引擎增强与看板分析 skill | S2 的令牌与契约；S4 之后 | 未写包 |

```mermaid
flowchart LR
  F00[00 设计与基线] --> F01[01 底座与门禁]
  F01 --> F02A[02 阶段 A]
  S0[S0 融合基线] --> S2
  F02A --> S1[S1 02 阶段 B]
  S1 --> S2[S2 agent 写入通道]
  AH[认证加固] --> S2
  S2 --> S3[S3 02 阶段 C 与 03]
  S3 --> S4[S4 审阅与规则]
  S4 --> S5[S5 首批数据 skill]
  S5 --> S6[S6 合部署]
  S4 --> S7[S7 Visualize]
```

S2 交付后，本机 DSH 已经能按规则批量写入并整次撤销；S4 交付后，可以做第一次完整的纵切演示。

2026-09-15 至 11-04 的旧拆分（00 至 07 线性依赖，04 包含合部署）见 git 历史。

已被取代、不计入的两条：DC_P2_05_AGENT_WORKSPACE_UI 由 05 取代，DC_P2_07_ANALYSIS_AGENT 由 07 取代，分析内容并入 06。两条都已登记 retirement_request，等用户在 Studio 确认。

## Readiness Checklist

- [x] FRS.json 的 scope.include 只含本包目录，代码路径全部排除。
- [x] 五份标准文档齐全。
- [x] 8 个子需求的合同在云端齐全，依赖图无环，由 00 的审计脚本检查。
- [x] 16 条 ADR 已定案：2026-09-20 用户全部按推荐方案批准。
- [x] 00 交付：2026-09-24 delivered，交付 commit `c331b82`，11 条验收的证据绑定该 commit。
- [ ] 用户批准总需求。批准的含义是认可方向、拆分与结果指标，不等于批准任何子需求开工。
- [ ] 01 至 07 在各自送审前补齐标准文档包。2026-09-19 用户决定这一步放在 ADR 定案之后。

批准记录：

| 日期 | 决定 |
| --- | --- |
| 2026-09-13 | 用户认可在 Next.js 内原地治理、不迁移到 Vite 的思路。对应 ADR-1，正式批准随 00 的审阅进行 |
| 2026-09-15 | 用户确定方向：agent 建立在 deepseek-harness 上；审查回到表格与画布；目标拓扑为合部署。对应 ADR-7、ADR-8、ADR-13，正式批准随 00 的审阅进行 |
| 2026-09-19 | 用户批准按 DoveLoop 标准包重整：goal 缩短，包目录为 `docs/features/20260903_DATA_CANVAS_PHASE2_FRONTEND_REFACTOR/` |
| 2026-09-20 | 用户批准全部 16 条 ADR，按内容评审后修订的推荐方案执行；批准 goal 的措辞变更：对外 API 保持向后兼容，WebSocket 协议在 03 内平滑切换 |
| 2026-11-06 | 用户确认融合决策 D1 至 D8（“Accept all D1–D8”）：工具契约归 DC；首个交付形态为本机 DSH 加托管 DC，合部署推迟；02 在阶段 B 后暂停，先做 agent 写入通道；拆分与顺序按 `../20261106_DC_DSH_FUSION/`。ADR-7 被细化、ADR-13 的交付顺序被改写，见该包的 decisions.md |

## File Navigation

| File | Purpose |
| --- | --- |
| FRS.json | 机器可读的合同，与云端逐字段一致，含 13 项结果指标 |
| README.md | 问题、目标、非目标、子需求与依赖、就绪检查 |
| DESIGN.md | 程序级的复用分析、拆分方式、批准点、风险；决策只引用不复制 |
| FLOW.md | 审批与交付的流程，目标系统的组件流，失败路径 |
| STATE.md | 总需求与各子需求的状态 |
| ACCEPTANCE.md | 结果指标的基线表，P1 至 P4 的验收场景与当前结果 |

详细设计不在本包。目标架构、拓扑、工具目录、规则形态与 16 条 ADR 都是 00 的产出，位于 `../20260914_DC_P2_00_DESIGN_BASELINE/`，那里是唯一来源。
