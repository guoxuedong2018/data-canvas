# DC 与 DSH 融合 - State

## 本包

```mermaid
stateDiagram-v2
  [*] --> Draft: 2026-11-06 起草，D1 至 D8 已确认
  Draft --> Approved: 用户批准本包，含 spike 依赖与本机 Node 升级
  Approved --> Spiking: 实施 S0 spike
  Spiking --> Reviewing: check.mjs 连续两次通过，Q7 探测完成，结论同步到 DESIGN
  Reviewing --> Spiking: 审阅发现问题
  Reviewing --> Delivered: 用户审阅通过，PR 合并
  Delivered --> [*]
```

当前：**Superseded（2026-11-26）**。主运行时选型已切换为内嵌 Pi-agent 方案，详见 `../20261126_DC_PI_AGENT_ARCHITECTURE/`；D2（工具契约归 DC）、D3（先建 Agent 通道）、D6（认证加固前置）由新包继承。

| State | Entry condition | Allowed action | Exit condition |
| --- | --- | --- | --- |
| Draft | 起草 | 修改本包文档；更新 parent 的子需求表与 02 的 STATE | 用户批准 |
| Approved | 用户批准 | 安装 Node，搭 spike | spike 开始 |
| Spiking | 实施中 | 只改 `spikes/dsh-fusion/**` 与本包文档 | 检查通过并完成报告 |
| Reviewing | 报告完成 | 按审阅意见修改 | 通过则 Delivered，否则回到 Spiking |
| Delivered | PR 合并 | S2 写包 | 无 |

## 分阶段路线

| 阶段 | 承载的包 | 状态（2026-11-06） | 下一步 |
| --- | --- | --- | --- |
| S0 融合基线 | 本包 | draft | 用户批准本包 |
| S1 02 阶段 B | `20260914_DC_P2_02_DATA_LAYER` | 未开始；阶段 A 已合并（#11），#14 的修复待合并 | 从最新的 main 拉分支，做字段类型注册表；可以与 S0 并行 |
| 前置：认证加固 | `20260921_DC_AUTH_HARDENING`，在 worktree `laughing-benz-f44c4f` | draft，基于 2026-09-11 的 012802a | 对照当前 main 重写后送审 |
| S2 agent 写入通道 | 新包 `DC_P2_04_AGENT_CHANNEL` | 未写包 | S0 交付、S1 到 CheckpointB、认证加固通过后写包送审 |
| S3 02 阶段 C 与 03 实时 | 02 的包，加 03 的新包 | 未开始 | 在 S2 之后 |
| S4 审阅与规则 | 05 的新包 | 未写包 | 在 S3 之后 |
| S5 首批数据 skill | 07 的新包 | 未写包 | 在 S4 之后；需要人工基线的计时输入 |
| S6 合部署 agent 平面 | 新包 `DC_P2_08_AGENT_CODEPLOY` | 未写包 | S5 证明价值并确定主机之后 |
| S7 Visualize 引擎 | 06 的新包 | 未写包 | S4 之后任意时点 |

## 中断与恢复

- 本包的状态以本文件为准，没有云端记录。
- spike 可以随时重跑：
  - `spikes/dsh-fusion/check.mjs` 不依赖会话记忆；
  - 所有 mock 都在 spike 目录内；
  - DSH 版本由 lockfile 锁定。
- 新会话从 parent 的子需求表与本文件的分阶段路线表继续。
