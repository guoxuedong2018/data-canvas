# 数据层与领域内核 - Flow

## Builder Flow

```mermaid
flowchart TD
  A[用户审阅本包，决定 D1 至 D3] --> B{批准?}
  B -- 否 --> A
  B -- 是 --> C[等 01 delivered，从最新 main 拉分支]
  C --> D[阶段 A：契约、operations 核心、路由变薄、v1 服务改调核心]
  D --> E{冒烟、视觉、api-contract 通过?}
  E -- 否 --> D
  E -- 是 --> F[检查点 A 合并]
  F --> G[阶段 B：字段类型注册表]
  G --> H{冒烟、视觉、注册表单测通过?}
  H -- 否 --> G
  H -- 是 --> I[检查点 B 合并]
  I --> J[阶段 C：查询层、实时接入、切片、迁移 61 个文件、错误边界]
  J --> K[删除 store、乐观更新表、兼容层；门禁收紧]
  K --> L{全部门禁通过，性能不超过基线 1.25 倍?}
  L -- 否 --> J
  L -- 是 --> M[交付 commit 上逐项验证，范围审查，人审，delivered]
```

## System Flow

一次单元格编辑：

```mermaid
sequenceDiagram
  participant U as 用户
  participant Q as 查询层
  participant R as 内部路由
  participant O as operations 核心
  participant DB as PostgreSQL
  participant P as 事件发布
  participant C as 协作者的查询层
  U->>Q: 提交新值
  Q->>Q: 乐观写入缓存，记下 opId 与原值
  Q->>R: PATCH cells {value, expectedVersion, opId}
  R->>R: 契约校验输入
  R->>O: writeCells(ctx, input)
  O->>O: authorize：角色与持久锁
  O->>DB: 事务：确认行与字段属于项目，比较 version，写入，version 加一
  DB-->>O: 提交
  O->>P: publish cell-updated {actorId, opId, version}
  O-->>R: 新 version
  R-->>Q: 200 {version}
  Q->>Q: 用服务端 version 确认缓存
  P-->>Q: 事件 opId 与本端相同，忽略
  P-->>C: 事件，精确更新那一格的值与 version
```

版本冲突：

```mermaid
sequenceDiagram
  participant A as 用户 A
  participant B as 用户 B
  participant O as operations 核心
  A->>O: 写入 expectedVersion=3
  O-->>A: 200 version=4
  B->>O: 写入 expectedVersion=3
  O-->>B: 409 {current: A 的值, version: 4, lastWriter: A}
  B->>B: 编辑器换成 A 的值，提示里给出 B 的输入与“用我的值覆盖”
  B->>O: 选择覆盖：写入 expectedVersion=4
  O-->>B: 200 version=5
```

## Failure Paths

| Failure | Visible behavior | Recovery |
| --- | --- | --- |
| 版本冲突 | 编辑器换成最新值，提示给出你的输入与最后写入者 | 点“用我的值覆盖”，或放弃 |
| 无权限（D1 矩阵） | 与现在一样的提示，例如“只有项目所有者可以删除字段”；服务端返回 403 | 联系项目所有者 |
| 单元格被持久锁锁定 | 单元格显示锁定样式，编辑被拒绝；服务端返回 423 | 等锁定者解锁 |
| 契约校验失败（输入） | 服务端返回 400 与字段路径；界面提示保存失败并回滚乐观值 | 修正输入 |
| 契约校验失败（响应） | 所在 feature 的错误边界显示“数据格式异常”与重试按钮，其他 feature 照常可用 | 重试；仍失败时上报 |
| 写入成功但事件发布失败 | 作者看到新值；协作者要到下次查询才看到 | 服务端记日志；补偿策略归 03 |
| 网络失败 | 乐观值回滚，提示保存失败 | 重试 |
| 导入时部分行不合法 | 导入前在预览里标出不合法的行；服务端拒绝整批并返回行号 | 修正文件后重试 |
| 回滚的快照引用了已删除的字段 | 这些列跳过并在结果里列出 | 按结果决定是否重建字段 |
