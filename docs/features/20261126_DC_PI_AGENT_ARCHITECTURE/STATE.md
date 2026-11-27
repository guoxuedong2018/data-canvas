# DC Pi-agent 架构 - State

## 本包状态

```mermaid
stateDiagram-v2
  [*] --> Draft: 2026-11-26 起草选型重构并完成离线 Spike (7/7 PASS)
  Draft --> Approved: 用户批准 P-D1 至 P-D7
  Approved --> Delivered: PR 合并到 main，正式开启 P1/P2
  Delivered --> [*]
```

当前状态：**Draft（2026-11-26）**。离线 Spike（`spikes/pi-agent-core/check.mjs`，P1–P7）已连续两次实测通过，待用户审阅并批准 `P-D1` 至 `P-D7`。

## 分阶段路线状态

| 阶段 | 承载的包 | 当前状态（2026-11-26） | 下一步 |
| --- | --- | --- | --- |
| **P0** 架构选型与 Spike | 本包 `DC_PI_AGENT_ARCHITECTURE` | delivered（PR #16，Spike 7/7 已通过） | 等待批准 P-D1~P-D7 后写 P2 包 |
| **P1** 数据层阶段 B | `20260914_DC_P2_02_DATA_LAYER` | **阶段 B 完成（CheckpointB）**：16 种规范字段类型注册表及消费方迁移完成，12/12 门禁通过 | 合并 P1 PR 后可进入 P2 |
| **P1** 认证加固 | `DC_AUTH_HARDENING` | **已完成**：去除明文密码兜底、修复退出吊销令牌、校验型令牌黑名单与可选 Redis 共享安全状态 | 合并 P1 PR 后可进入 P2 |
| **P2** 内嵌 Pi Agent 通道 | 新包 `DC_P2_04_PI_AGENT_CHANNEL` | 未写包 | P0 批准且 P1 就绪后写包送审（含 Prisma 迁移与依赖申请） |
| **P3** 数据层阶段 C + 实时流 | `02` 阶段 C + `DC_P2_03_REALTIME_STREAM` | 未开始 | P2 之后 |
| **P4** 规则与表格审阅 | `DC_P2_05_RULES_AND_REVIEW` | 未写包 | P3 之后 |
| **P5** 数据 Skill 与批处理队列 | `DC_P2_07_DATA_SKILLS` | 未写包 | P4 之后 |
| **P6** Visualize 引擎与薄 MCP | `DC_P2_06_VISUALIZE_ENGINE` | 未写包 | P4 之后任意时点 |
