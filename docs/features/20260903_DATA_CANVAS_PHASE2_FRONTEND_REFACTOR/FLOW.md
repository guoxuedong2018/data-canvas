# Data Canvas 二期前端重构 - Flow

## Builder Flow

用户在每个子需求上参与三次：批准合同，决定该需求涉及的 ADR，交付时人审。实现与验证由 agent 完成。

```mermaid
flowchart TD
  A[用户批准 00 开工] --> B[00 交付基线、设计与 16 条 ADR]
  B --> C[用户逐条批准或驳回 ADR]
  C --> D[agent 为下一个子需求补齐标准文档包]
  D --> E{用户批准该子需求?}
  E -- 否 --> D
  E -- 是 --> F[agent 在 scope 内实现，注册验证 ID]
  F --> G[在交付 commit 上运行可信验证并登记证据]
  G --> H{验证与云端范围审查通过?}
  H -- 否 --> F
  H -- 是 --> I[用户人审，子需求 delivered，回收对应指标]
  I --> J{8 个子需求都已 delivered?}
  J -- 否 --> D
  J -- 是 --> K[运行 phase2-program-audit，用户人审 P2 与 P4]
  K --> L[总需求 delivered]
  I -.-> M[04 与 05 交付后做纵切演示，两种拓扑各一次]
  M -.-> K
```

被驳回的 ADR 不会卡住流程。每条 ADR 都写了不批准时的替代方案，受影响的子需求在补文档包时按替代方案调整。

## System Flow

二期完成后的目标系统。细节见 00 的 `topology.md` 与 `architecture.md`。

```mermaid
flowchart LR
  subgraph Browser[浏览器]
    UI[表格与画布<br/>规则入口、审查增强]
    AUI[dsh agent 界面]
  end
  subgraph DC[Data Canvas]
    APP[Next.js 应用<br/>鉴权、API、operations 核心]
    RT[实时事件流<br/>seq、actor、changeSetId]
    GW[agent 网关<br/>用户鉴权、令牌交换、转发]
    DB[(PostgreSQL)]
  end
  subgraph Runtime[每用户一个 dsh 运行时]
    DSH[dsh web]
    PLG[Data Canvas 插件包<br/>领域工具、规则 skill]
  end
  LLM[模型供应商]
  UI --> APP
  UI <--> RT
  AUI --> GW
  GW --> DSH
  DSH --> PLG
  PLG -- 作用域令牌 --> APP
  APP --> DB
  APP --> RT
  DSH --> LLM
```

人和 agent 的写入走同一个 operations 核心和同一条事件流。agent 的每次写入带署名并归属一个变更集，协作者在表格里实时看到，整次运行可以撤销。本地开发拓扑没有网关，dsh 直接在开发者本机运行，使用同一个插件包。

## Failure Paths

| Failure | Visible behavior | Recovery |
| --- | --- | --- |
| 子需求的可信验证失败 | 该需求停在 executing，云端不允许交付 | 在 scope 内修复后重跑；不修改验证来迁就实现 |
| 云端范围审查发现越界文件 | `doveloop_review_diff` 返回 outsideScope | 缩小改动，或向用户申请范围变更 |
| 某条 ADR 被驳回 | 受影响的子需求不能按原草案送审 | 按该 ADR 写明的替代方案改合同与文档包，再送审 |
| dsh 升级后插件包或合部署路径失效 | spike-codeploy-check 或 codeploy-isolation 失败 | 留在锁定版本；评估差异后再升级，并重跑检查 |
| 产品代码变化让 00 的工程基线过期 | 00 的审计报告基线 commit 之后产品代码有变化 | 由 01 的 perf-baseline 与 bundle-budget 在新 commit 上按同一口径重采 |
| 结果指标没有实测 | 指标保持 unknown 或 not_started | 不写 0，不估算；等对应子需求交付或用户提供数据 |
| 子需求没有补齐文档包就送审 | 云端给出 `frs.documents.missing` 提示 | 补齐五份标准文档并整包推送后再请用户批准 |
| 纵切演示在某一种拓扑下失败 | P2 不通过 | 定位到 04 或 05 的缺陷，修复后两种拓扑都重新演示 |
