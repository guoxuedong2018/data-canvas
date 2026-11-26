# Data Canvas 二期前端重构 - State

## State Machine

需求状态由云端记录。本地 FRS.json 里的 status 只是镜像，不手工修改。

```mermaid
stateDiagram-v2
  [*] --> Draft: 2026-09-03 建立，2026-09-15 按 agent 原生方向重写
  Draft --> Draft: 2026-09-19 按标准包重整，写回 00 实测的两项基线
  Draft --> Draft: 2026-09-20 16 条 ADR 定案，goal 措辞与首屏阈值随之更新
  Draft --> Ready: 用户批准方向、拆分与结果指标
  Ready --> Executing: 第一个子需求开工
  Executing --> Reviewing: 8 个子需求全部 delivered，纵切演示完成
  Reviewing --> Executing: 人审发现问题，退回对应子需求
  Reviewing --> Delivered: phase2-program-audit 通过，P2 与 P4 人审通过
  Delivered --> [*]
```

总需求是 composite 级。它自己不产生代码改动，状态由子需求的进展推动。00 在总需求还是 draft 时就已开工，因为 00 不改产品代码，而且用户单独批准了它。

## State Table

| State | Entry condition | Allowed action | Exit condition |
| --- | --- | --- | --- |
| Draft | 需求建立，合同未批准 | 修改合同与本包文档；子需求可以单独送审 | 用户明确批准总需求 |
| Ready | 用户批准 | 按依赖顺序为子需求补文档包并送审 | 第一个需要改产品代码的子需求开工 |
| Executing | 至少一个子需求在实现中 | 子需求各自在 scope 内交付；回收结果指标 | 8 个子需求全部 delivered，两种拓扑的纵切演示完成 |
| Reviewing | 全部子需求已交付 | 运行 phase2-program-audit；准备 P2 与 P4 的人审材料 | 审计通过且人审通过则 Delivered；发现问题则退回 Executing |
| Delivered | P1 至 P4 都有绑定交付 commit 的通过证据 | 继续观察结果指标，登记后续事件 | 无 |

2026-11-06 起，子需求的拆分、顺序与状态原以 `../20261106_DC_DSH_FUSION/STATE.md` 为准；2026-11-26 起拟由 `../20261126_DC_PI_AGENT_ARCHITECTURE/STATE.md` 的 P0–P6 路线替代（待批准 P-D1~P-D7，取消原 S6 每用户容器合部署）。下表是 2026-09-20 的历史记录：

子需求的状态，2026-09-20。16 条 ADR 已全部批准，下表的 ADR 一栏是各需求补文档包时要落实的决策：

| 子需求 | 状态 | 涉及的 ADR | 下一步 |
| --- | --- | --- | --- |
| 00 设计与基线 | delivered | ADR-13 | 2026-09-24 delivered，交付 commit `c331b82`，两项可信验证与 11 条验收证据绑定该 commit |
| 01 底座与门禁 | executing | ADR-3、4、5 | 2026-09-23 批准，2026-09-24 00 交付后进入 executing；格式化等 PR #5 合并 |
| 02 数据层 | draft | ADR-2、12 | 依赖 01 |
| 03 实时事件流 | draft | ADR-2、6、12、16 | 依赖 02；scope 需要加入 `.doveloop/verifications.json` |
| 04 agent 运行时 | draft | ADR-7、8、9、13、14、16 | 依赖 02 与 03；scope 同上 |
| 05 规则与审查 | draft | ADR-7、8、12、14 | 依赖 03 与 04；scope 同上 |
| 06 Visualize 引擎 | draft | ADR-7、9、10、15 | 依赖 02 与 04；scope 同上 |
| 07 首批数据 skill | draft | ADR-7、14、15 | 依赖 04 与 05；scope 同上 |

ADR-1 与 ADR-11 影响全部子需求，表里不重复列出。对应关系取自 00 的 `decisions.md`。

已被取代的 DC_P2_05_AGENT_WORKSPACE_UI 与 DC_P2_07_ANALYSIS_AGENT 停在 draft，已登记 retirement_request，等用户在 Studio 确认退役。

## 中断与恢复

- 子需求之间没有共享的进行中状态。任何时候中断，都从云端读回各需求的状态与本地包的 STATE.md 继续。
- 总需求的合同变更只经 `doveloop_ensure_feature` 写云端，再把返回的合同原样写回本地 FRS.json。云端是权威来源。
- 结果指标的回收不依赖会话记忆。每项指标写明了数据来源与测量窗口，由对应的验证脚本或试运行记录产生。
