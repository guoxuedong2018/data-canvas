# 数据层与领域内核 - State

## State Machine

2026-11-04 起项目不再使用 DoveLoop，状态以本文件为准；FRS.json 里的 status 停在 executing，不再更新。

```mermaid
stateDiagram-v2
  [*] --> Draft: 2026-09-14 起草，2026-09-24 按 00 架构与现状调研重写
  Draft --> Ready: 2026-09-24 用户批准需求与 D1 至 D3
  Ready --> Executing: 01 已 delivered，从最新的 main 拉分支
  Executing --> CheckpointA: 阶段 A 完成，冒烟、视觉、api-contract 通过
  CheckpointA --> CheckpointB: 阶段 B 完成，注册表单测通过
  CheckpointB --> Reviewing: 阶段 C 完成，全部门禁通过，兼容层已删除
  Reviewing --> Executing: 人审发现问题
  Reviewing --> Delivered: PR 上全部门禁通过，用户审阅并合并
  Delivered --> [*]
```

CheckpointA 与 CheckpointB 只是执行中的合并点。

2026-11-06 用户确认融合决策 D3（`../20261106_DC_DSH_FUSION/decisions.md`），并由 2026-11-26 新包 `../20261126_DC_PI_AGENT_ARCHITECTURE/decisions.md`（P-D5）继承：阶段 B 完成并合并后，02 停在 CheckpointB。之后先做内嵌 Pi Agent 写入通道（P2），阶段 C 再与 03 连着做（P3）。CheckpointB 不存在兼容层，所以暂停不留过渡实现。暂停期间核心之外不新增 CellData 写入、客户端不新增自行广播的约束照常由门禁检查。

单元格写入：

```mermaid
stateDiagram-v2
  [*] --> Optimistic: 用户提交，缓存先显示新值
  Optimistic --> Confirmed: 200，缓存记下服务端 version
  Optimistic --> Conflicted: 409
  Optimistic --> RolledBack: 403、423、400 或网络失败
  Conflicted --> Optimistic: 用户选择覆盖，带新 expectedVersion 重新提交
  Conflicted --> Discarded: 用户放弃
  Confirmed --> [*]
  RolledBack --> [*]
  Discarded --> [*]
```

## State Table

| State | Entry condition | Allowed action | Exit condition |
| --- | --- | --- | --- |
| Draft | 需求起草 | 修改合同与文档 | 用户明确批准 |
| Ready | 用户批准 | 等依赖门 | 01 delivered |
| Executing | 在 scope 内实现 | 三个阶段依次执行，每个检查点合并一次 | 阶段 C 完成 |
| Reviewing | 实现完成 | 修正审阅意见 | 发现问题回到 Executing；证据齐全且人审批准则 Delivered |
| Delivered | 交付 commit 上 9 项验证通过，11 条验收都有证据 | 03、04 开始使用核心与查询层 | 无 |

迁移期间的约束：

| 约束 | 检查方式 |
| --- | --- |
| 兼容层只在阶段 C 存在，交付前删除 | arch-boundaries 检查旧导出为 0 |
| 每个检查点合并时 01 的冒烟与视觉基线全部通过 | e2e-smoke、visual-regression |
| 核心之外不再新增 CellData 的直接写入 | arch-boundaries：`prisma.cellData` 的写方法只允许出现在 `src/lib/operations` |
| 客户端不再自己广播写入 | arch-boundaries：`broadcastCellUpdate` 等调用只允许出现在实时接入模块 |

## 中断与恢复

- 每个检查点是一次合并，中断后从最近的检查点继续。
- 阶段 C 的迁移逐个文件进行，每个文件一个提交；兼容层保证未迁移的文件仍能工作。
- 写入的中断：乐观值在失败时回滚；服务端事务要么全部提交要么全部回滚。
