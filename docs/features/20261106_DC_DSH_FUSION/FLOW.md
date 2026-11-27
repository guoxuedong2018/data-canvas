# DC 与 DSH 融合 - Flow

## 1. 一次 agent 运行（目标形态，S2 至 S4 逐步实现）

```mermaid
sequenceDiagram
  autonumber
  actor U as 用户
  participant D as DSH（本机）
  participant P as DC 插件包
  participant A as DC API
  participant C as operations 核心
  participant R as 实时发布
  actor O as 协作者

  Note over D,P: 插件启动
  P->>A: 拉取工具清单，带 If-None-Match
  A-->>P: 清单与 ETag，或 304
  P->>D: 按清单注册原生工具；注册规则 provider；挂上 DC 预设与审批策略

  U->>D: 按规则抽取标签图片里的字段
  D->>P: skill provider 列出规则，模型加载规则正文
  D->>P: dc_query_rows、dc_read_attachment
  P->>A: GET，带令牌、会话 id、调用 id
  A-->>P: 行数据、图片
  P-->>D: JSON 与图片附件
  D->>P: dc_update_cells，共 800 格
  P->>D: pre-execute：超过阈值，ask，附 displayReason
  D->>U: 审批卡片：项目、范围、操作
  U-->>D: 允许本次
  P->>A: PATCH，带 expectedVersion、opId、Idempotency-Key 与会话头
  A->>C: 校验令牌、作用域与角色的交集，再查锁与版本
  C->>C: 写入，并归入该会话打开的 ChangeSet
  C->>R: 提交后发布：actor、changeSetId、version
  R-->>O: 表格里出现带署名的新值
  A-->>P: 逐项结果：applied、conflict、rejected，加 changeSetId
  P-->>D: 结果摘要

  O->>A: 修正若干格（记为人的 CellChange，计入修正率）
  U->>A: 不满意：整次撤销这个 ChangeSet
  A->>C: 按 00 architecture.md 5.2 逐格判断后恢复；之后被改过的格子记为冲突
```

阶段的对应：
- 插件启动、读写工具、审批、写入与 ChangeSet、经 API 的整次撤销：S2 实现。
- 协作者看到新值：S3 之前经现有的提交后事件路径，S3 之后经单一 WebSocket 权威。
- 规则来自 DC，以及界面上的署名、按运行筛选与撤销按钮：S4 实现。S2 期间规则用本机的 `SKILL.md`。

## 2. S0 的执行流程

```mermaid
flowchart TD
  A[本包批准] --> B[本机安装 Node 24.9 以上]
  B --> C[锁定 DSH 版本，写 spike 的 package.json 与 lockfile]
  C --> D[mock-llm：Messages 流式剧本]
  C --> E[mock-dc：清单、读写端点、MCP 端点、嵌入探测页]
  C --> F[bundle：通用适配器、DC 预设、规则 provider、审批策略、外发默认值]
  D --> G[check.mjs 用 SDK 驱动会话，断言 Q1 至 Q6]
  E --> G
  F --> G
  G --> H{连续两次通过}
  H -- 否 --> I[定位：spike 的问题就修 spike；DSH 不支持就记为答案]
  I --> G
  H -- 是 --> J[Q7 手工探测并截图]
  J --> K[spike-report.md 与 DESIGN.md 的结论同步]
  K --> L[用户审阅：本包交付，S2 写包]
```

“通过”指每个问题都得到了有证据的答案，不要求 DSH 支持某个能力。

例如 Q1 的答案如果是“拿不到会话 id”，检查脚本断言的是“请求里没有会话头，且原因已记录”，S2 随之采用备选的归组方式。

## 3. 失败路径

| 场景 | 现象 | 处理 |
| --- | --- | --- |
| 清单端点不可达 | 插件启动时拉取失败 | 保留上一次成功的清单并提示离线；从未成功过就不注册任何 DC 工具，在会话里给出明确错误 |
| 清单版本不受支持 | `manifestVersion` 超出适配器支持的范围 | 拒绝注册，提示升级插件包 |
| 令牌缺失、过期或吊销 | 401 | 工具失败，提示在 DC 重新生成令牌，并说明在 DSH 里在哪里填 |
| 角色或作用域不足 | 403 | 工具失败，说明缺少哪个作用域或角色；不重试 |
| 版本冲突 | 409 或逐项的 conflict | 不覆盖；返回冲突的格子与当前值，模型应先重新读取 |
| 被锁定 | 423 或逐项的 rejected | 不覆盖；返回锁的持有者类型与范围 |
| 超过单次上限 | 413 或读取被截断 | 读取返回 `nextCursor`；写入整批拒绝，提示分批 |
| 审批被拒或无人应答 | DSH 不执行工具 | DC 不会收到请求；会话里说明被拒 |
| 结果未知（超时或连接中断） | DSH 提示先核实副作用再重试 | 写工具都有幂等键，重试不会重复写入；提供按 opId 查询结果的只读工具（S2 设计） |
| DSH 版本不在 `engines.dsh` 范围内 | 安装或启动时被 DSH 拒绝 | 按 D7 评估升级；用户侧提示安装匹配的插件包版本 |
| DSH 升级后适配器失效 | 插件包契约检查失败 | 不升级，先按升级指南修适配器；DC 侧不受影响 |
| 用户重新打开数据外发 | 会话日志随官方 API 请求上传 | 这是用户在自己运行时上的选择；插件说明里写明后果 |
| 整次撤销遇到之后被改过的格子 | 部分撤销 | 冲突的格子跳过并列出；ChangeSet 标为部分撤销 |
