# DC Pi-agent 架构 - Flow

## 1. 多人协作构数主流程（含审批、纠偏与实时审阅）

```mermaid
sequenceDiagram
  autonumber
  actor A as 用户 A（表格 + Agent 侧栏）
  actor B as 用户 B（同项目表格）
  participant API as DC Agent API
  participant PI as pi-agent-core (Run A)
  participant OPS as operations 核心 + DB
  participant RT as 实时通道 (WS/SSE)

  A->>API: POST /agent/runs（选中 80 行 + 指令）
  API->>OPS: 校验用户 A 的项目角色（editor+）
  API->>PI: 创建 Agent 实例（绑定 projectId, userId, changeSetId）
  PI-->>A: SSE: text_delta / tool_execution_start (dc_read_rows)
  PI->>OPS: dc_read_rows（分页读取选中 80 行）
  PI->>PI: 模型生成批量写请求（80 行 > 阈值 50）
  PI->>API: beforeToolCall 触发高风险审批暂停
  API-->>A: SSE: approval_required（80 格写入摘要 + 样例）
  A->>API: POST /agent/runs/:id/approve（批准）
  PI->>OPS: dc_write_cells（单事务校验持久锁与版本，写入 ChangeSet）
  PI-->>A: SSE: tool_execution_update（进度）→ tool_execution_end（changeSetId）
  OPS->>RT: 广播变更事件（含 actor=agent, changeSetId）
  RT-->>A: 表格局部更新 + ChangeSet 高亮
  RT-->>B: 表格实时更新（显示由 A 触发的 Agent 写入）
  B->>OPS: 审阅不满意的单元格，修正或整批撤销 ChangeSet
```

## 2. 中途停止（`abort`）与中途纠偏（`steer`）

- **停止（`abort`）**：用户 A 点击“停止” → `POST /agent/runs/:id/abort` → 调用 `agent.abort()` → `AbortSignal` 立即传播到正在流式生成的 LLM 请求或正在执行的工具 → 已提交的 `ChangeSet` 保持原子完整性（可一键整批撤销），未开始的批次不再执行 → 持久化当前 `agent.state.messages` 并标记 run 为 `aborted`。
- **纠偏（`steer`）**：用户 A 看到前几批写入风格偏差，直接输入“金额统一保留两位小数，跳过已锁行” → `POST /agent/runs/:id/steer` → 调用 `agent.steer(userMessage)` → 当前正在执行的工具批次安全完成后，`pi-agent-core` 在下一次模型请求前自动注入该纠偏消息，无需中断重建上下文。

## 3. 失败与冲突路径

| 场景 | 行为 |
| --- | --- |
| **权限不足（viewer 触发写工具）** | `operations` 拒绝写入并返回 403；工具返回 `isError: true` 给模型与侧栏提示，不产生脏写 |
| **遇到持久锁（`CellLock`）或版本冲突（409）** | 单批写操作遵循 `operations` 锁策略，把被锁/冲突的单元格明细作为结构化错误返回模型；模型可跳过锁定行继续或向用户说明 |
| **用户拒绝高风险审批** | `beforeToolCall` 返回 `{ block: true, reason }`，零数据写入，Agent 暂停并等待用户调整指令 |
| **浏览器断开或刷新** | 正在执行的后端 run 不会静默丢弃历史；消息快照在 `turn_end`/`agent_end` 持续落库，用户重新打开项目侧栏可恢复会话与已生成的 `ChangeSet` |
| **模型供应商超时/限流** | 由 `pi-ai` 统一错误流与重试上限兜底，最终以明确错误事件结束 run，不破坏已落库的会话记录 |
