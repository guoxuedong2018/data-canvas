# DC 与 DSH 融合：重定基线、首个交付形态与新的分阶段路线

> Status: **superseded（2026-11-26）**。核心场景聚焦为“单人/多人协作构建一个 Project 下的数据”后，本包中以 DSH 为主运行时的选型（D1、D4、D5、D7 与 S0/S6）已被 `../20261126_DC_PI_AGENT_ARCHITECTURE/` 替代（待用户批准 P-D1~P-D7）。本包与 `dsh-rebaseline.md` 保留为历史调研证据，不再实施 S0 DSH spike。
> Feature Key: `DC_DSH_FUSION` · Level: program · 执行者: Claude
> Parent: `DATA_CANVAS_PHASE2_FRONTEND_REFACTOR`。本包取代 parent 中 04 的定义，并重排 03 至 07 的顺序
> 依据：2026-11-06 的调研报告。DSH 事实整理在 `dsh-rebaseline.md`，决策在 `decisions.md`

## Problem

1. **DSH 的基线过时了。** 二期的 agent 设计建立在 dsh-v0.1.5-rc.2（2026-09-10）上。到 2026-11-04 的 0.2.2-rc.1，DSH 有 9476 个提交、23 个版本。0.2.1 至 0.2.2 一个区间就有 53 项破坏性变更。00 记录的 24 条事实里有 11 条变化、1 条失效，00 spike 的配置在新版本上会启动失败（`dsh-rebaseline.md` 第 4、5 节）。
2. **合部署优先的计划又重又不稳。**
   - 合部署要自建网关、运行时管理器、出口代理与 socket 代理，还要一台有容器 API 的主机。生产仍在 SAE，主机没有确认。
   - 它的设计两个月里过时了一半：通配监听被拒绝、预设目录根被删除、凭据优先级反转、新增默认开启的会话日志上传、`web_fetch` 能访问私网。
3. **agent 的价值路径排在前端重构之后。** 按原顺序，02 阶段 C、03 都完成后才开始 04，agent 第一次跑通要等整个客户端迁移结束，这期间 DSH 还会变好几轮。
4. **价值还没被证明。** 00 的人工基线至今是 Blocked（00 `ACCEPTANCE.md` F2），二期的核心指标没有实测起点。

## Goal

在 DSH 的当前版本上重新确立融合的事实基线与决策：
- 工具契约归 DC，DSH 插件包是通用适配层；
- 首个交付形态是本机 DSH 加托管 DC；
- 按新路线推进：S0 至 S7，agent 写入通道先于客户端重构。

用一个本机 spike 回答新版本上影响 S2 设计的未知项，然后进入 S2。

## Non-Goals

- 本包不改产品代码。`src/**`、`server/**`、`prisma/**`、`scripts/**`、根目录的 `package.json` 与 lockfile 都不在范围内。S2 及以后的实现各自建包送审。
- 不做合部署（推迟到 S6），不自建聊天面板，不做 DSH 界面里的 DC 卡片（D5）。
- 不改 00 的文件。00 是 0.1.5-rc.2 的历史基线，替代关系记在 `decisions.md`。
- 不改 parent 的目标与结果指标，只改子需求表与链接（D8）。
- spike 不连接 DC 的数据库或真实接口，不调用真实模型，不访问外网（安装依赖除外）。

## Deliverables

| # | 产出 | 位置 | 验收项 |
| --- | --- | --- | --- |
| 1 | D1 至 D8 的决策记录，以及与 ADR-7、ADR-13、旧顺序的替代关系 | `decisions.md` | F1 |
| 2 | DSH 再基线：版本、稳定性、能力变化、24 条事实与 11 个缺口的复核、合部署要重写的部分、未核实项 | `dsh-rebaseline.md` | F2 |
| 3 | 程序级设计：架构、边界、工具清单草案、ChangeSet 归组、DC 预设、版本策略、分阶段路线、旧 key 的去向 | `DESIGN.md` | F3 |
| 4 | parent 的子需求表与依赖图按新路线更新；02 的 STATE 记下阶段 C 的暂停 | parent `README.md`、`STATE.md`；02 `STATE.md` | F3 |
| 5 | 本机 spike：mock-llm、mock-dc、DC 插件包原型、检查脚本 | `spikes/dsh-fusion/**` | T1、T2、T3 |
| 6 | spike 报告：Q1 至 Q7 的答案、证据，以及对 S2 设计的影响 | `spikes/dsh-fusion/spike-report.md`，结论同步到 `DESIGN.md` | T1、E1、E2 |

产出 1 至 4 随本包一起写好；5、6 在本包批准后实施。

## 需要显式批准的事项

1. **spike 自带依赖。** `spikes/dsh-fusion/package.json` 里锁定版本的 DSH 包（D7）与 MCP 的 TypeScript SDK（用于 Q6 的 mock 服务器）。只装在 spike 目录，不进根目录的 `package.json`。
2. **本机 Node 升级。** DSH 0.2.2 要求 Node 24.9 以上，本机现在是 v24.6.0。用 nvm 安装新版本，不改仓库里的任何版本声明；DC 自己的开发与门禁随之在新 Node 上运行，CI 已经是 24.21。

## 前置输入

这几项不阻塞 S0，但影响后续阶段，详见 `decisions.md` 末尾：

1. 目标用户能否在本机安装 Node 24.9 以上与 DSH。
2. 人工基线怎么测。
3. 生产是否还在 SAE 上运行、有没有线上用户。

## Readiness Checklist

- [x] D1 至 D8 已由用户确认，2026-11-06。
- [x] 五份标准文档、`decisions.md` 与 `dsh-rebaseline.md` 齐全。
- [x] parent 的子需求表与 02 的 STATE 已按新路线更新。
- [ ] 用户批准本包，含上一节的两项。
- [ ] S0 spike 实施并通过 ACCEPTANCE.md 的检查。

## File Navigation

| File | Purpose |
| --- | --- |
| README.md | 问题、目标、非目标、产出、需要批准的事项 |
| DESIGN.md | 架构、边界、工具清单、ChangeSet 归组、预设、版本策略、分阶段路线、S0 spike 设计、范围、风险 |
| FLOW.md | 一次 agent 运行的时序、S0 的执行流程、失败路径 |
| STATE.md | 本包的状态，以及 S0 至 S7 各阶段的状态 |
| ACCEPTANCE.md | 验收项与检查方式 |
| decisions.md | D1 至 D8 的正文、替代的旧决策、待用户补充的事实 |
| dsh-rebaseline.md | DSH 0.2.2-rc.1 的事实基线 |
