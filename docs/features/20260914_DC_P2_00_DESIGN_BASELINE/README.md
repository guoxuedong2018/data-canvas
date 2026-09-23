# 设计与基线：目标架构、agent 运行时与验收口径

> Status: delivered（2026-09-24，交付 commit c331b82）
> Feature Key: `DC_P2_00_DESIGN_BASELINE`
> Parent: `DATA_CANVAS_PHASE2_FRONTEND_REFACTOR` · Milestone: M0 · 设计与门禁
> 基线 commit: 012802a · 执行者: Claude · 产品代码零改动

## Problem

二期要把 Data Canvas 升级为 agent 原生的数据画布，并在 Next.js 内原地治理前端。开工之前缺四样东西，缺任何一样，后面的子需求都会建在假设上：

1. **收益无法验证。** 没有可复现的工程基线，也没有人工处理时间的基线口径。二期的核心价值是减少人在重复操作和非结构化数据上的时间，没有基线就无法证明。
2. **agent 运行时的边界没有核实。** 方向是整体复用 deepseek-harness，但哪些能力复用、哪些扩展、缺什么、合部署是否可行，都还停留在读文档的层面。
3. **子需求之间没有共同的设计。** 分层、状态归属、实时事件信封、署名与撤销模型、领域工具目录、规则形态，需要一份所有子需求共用的设计和一份待用户批准的决策清单。
4. **本地治理工作区不存在。** `.doveloop` 的配置只存在于 git stash 里，本地没有登记任何可信验证，后续需求无法交付。

## Goal

不改产品代码，为二期产出可验证的设计与基线：工程与人工基线、目标架构、deepseek-harness 复用边界、部署拓扑与合部署 spike、领域工具目录、审查体验缺口、决策清单与验证计划。同时恢复本地 DoveLoop 工作区，使后续子需求可以运行可信验证。

## Non-Goals

- 不修改产品代码：`src`、`server`、`prisma`、依赖与部署配置都在 scope.exclude 内。
- 不修复基线中发现的产品缺陷，只记录并移交。已发现：同页连续编辑后表格卡死；经 API v1 创建的图片字段在画布里显示为文本。
- 不估算人工基线数值。实测值只来自用户的计时试验或运营记录。
- 不调用外部模型，不使用真实凭据，不触碰开发库 `data_canvas`。
- 不取回 Codex 旧 FRS 包、`.codex` 与 `.doveloop/skills`。
- spike 代码只用于验证，不进入产品，DC_P2_04 按结论重新实现。

## Deliverables

全部产出位于本包内，另有 `spikes/dsh-codeploy/` 与 `.doveloop/` 下的脚本和配置。每项对应 ACCEPTANCE.md 里的一条验收。

| # | 产出 | 文件 | 验收项 |
| --- | --- | --- | --- |
| 1 | 工程基线 | `baseline/engineering.json`、`baseline/engineering.md`，由 `.doveloop/scripts/collect-engineering-baseline.mjs` 生成 | F1 |
| 2 | 人工处理基线口径 | `baseline/human-work.json`、`baseline/human-work.md`、`baseline/tasks/` | F2 |
| 3 | 前端与实时架构 | `architecture.md` | F3 |
| 4 | dsh 复用边界 | `dsh-reuse.json`、`dsh-reuse.md` | F4 |
| 5 | 部署拓扑 | `topology.md` | F5 |
| 6 | 合部署 spike | `spikes/dsh-codeploy/`、`spike-report.md`、`spike-evidence/` | F6 |
| 7 | 领域工具目录与规则形态 | `tool-catalog.json`、`tool-catalog.md`、`rules-as-skills.md` | F7 |
| 8 | 本地 DoveLoop 工作区 | `.doveloop/` 的配置、宪法、agent 说明、记忆、`verifications.json` | F8 |
| 9 | 审查体验缺口 | `review-ux-gaps.md`、`screenshots/` | E1 |
| 10 | 决策清单 | `decisions.md`，ADR-1 至 ADR-16，二期程序级决策的唯一来源 | E2 |
| 11 | 验证计划与审计 | `verification-plan.md`、`frs-export.json`、`.doveloop/verifications.proposal.json`、`.doveloop/scripts/check-phase2-design.mjs` | T1 |

## Readiness Checklist

- [x] FRS.json scope.include 列出允许修改的边界，包含本包目录。
- [x] DESIGN.md 覆盖复用分析、数据与接口影响、风险和本需求自身的方法决策。
- [x] FLOW.md 覆盖执行流程、系统流程与失败路径。
- [x] STATE.md 覆盖需求状态、各产出的状态与中断恢复。
- [x] ACCEPTANCE.md 逐条列出验收场景、实际结果与证据，没跑的标为 Pending。
- [x] 内容评审：三个独立的只读审阅加主笔复核，发现的事实错误已更正，设计缺口已修订或登记，见 `REVIEW.md`。
- [x] 用户对 `decisions.md` 的 16 条 ADR 作出决定：2026-09-20 全部按推荐方案批准。
- [x] 用户同意提交：2026-09-21。
- [x] 在交付 commit `c331b82` 上运行两项可信验证并登记证据：2026-09-21 两项都通过，11 条验收都有绑定该 commit 的证据，见 ACCEPTANCE.md。
- [x] 用户人审批准交付：2026-09-23 会话里批准，2026-09-24 在 DoveLoop Studio 记录；云端随即转为 delivered。

批准记录：

| 日期 | 决定 | 依据 |
| --- | --- | --- |
| 2026-09-15 | 用户批准 00 开工 | 会话指令“开工”，云端 userApproved=true |
| 2026-09-19 | 用户批准范围变更：产出从 `docs/phase2/00-design-baseline` 迁入本 FRS 包，goal 缩短，包目录放在 `docs/features/` | 按 DoveLoop FRS 标准包规范 v4 重整，验收项与验证 ID 不变 |
| 2026-09-20 | 用户批准全部 16 条 ADR，按内容评审后修订的推荐方案执行 | 会话答复“全部按建议”，云端已登记 decision 记录 |
| 2026-09-21 | 用户同意提交 00 的产出，并要求开始准备 01 | 会话指令“00提交 开启 01” |

## File Navigation

标准文件：

| File | Purpose |
| --- | --- |
| FRS.json | 机器可读的执行合同，与云端逐字段一致 |
| README.md | 问题、目标、非目标、产出清单、就绪检查 |
| DESIGN.md | 本需求怎么做：复用分析、方案、范围、影响、风险、方法决策 |
| FLOW.md | 执行流程、系统流程、失败路径 |
| STATE.md | 需求与各产出的状态、中断与恢复 |
| ACCEPTANCE.md | 验收场景、实际结果、证据与评审记录 |

设计文档，与标准文件并列：

| File | Purpose |
| --- | --- |
| architecture.md | 分层与依赖方向、状态归属、实时事件信封与回放、署名与整次撤销模型 |
| dsh-reuse.md / dsh-reuse.json | 锁定的 dsh 版本，21 项能力的复用决策、限制与缺口 |
| topology.md | 本地开发与合部署拓扑，插件包一致性约束，spike 回填的结论 |
| spike-report.md | 合部署 spike 的逐项结果、发现、复现命令与日志摘录 |
| tool-catalog.md / tool-catalog.json | 23 个领域工具的 schema 来源、令牌 scope、审批、批量与幂等 |
| rules-as-skills.md | 规则 skill 的文件格式、远程 provider 接口、版本与权限 |
| review-ux-gaps.md | 表格与画布审查体验的 9 个缺口与 4 个附加发现 |
| decisions.md | ADR-1 至 ADR-16，2026-09-19 经事实核对后修订，2026-09-20 全部批准 |
| REVIEW.md | 内容评审记录：方法、结论、发现与处理、对 01 至 07 合同的影响 |
| verification-plan.md | 22 个验证 ID 的命令、归属、注册时点与验收映射 |
| frs-export.json | 云端 9 个需求的结构导出，供审计比对 |

子目录：`baseline/` 工程与人工基线及三类任务的数据集，`screenshots/` 现状截图，`spike-evidence/` spike 的结果与界面截图。

云端同步说明：云端只接收 Markdown 与 HTML 文本。JSON、CSV 与图片只保存在 Git 里。当前推送到云端的文档清单记录在 ACCEPTANCE.md 的评审记录中。
