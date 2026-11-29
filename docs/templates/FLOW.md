# <功能名称> — 核心流程与异常分支（Flow）

## 1. 主任务端到端旅程

> 必须同时覆盖正常完成路径与关键异常恢复分支（无权限、持久锁/临时锁冲突、空数据、网络超时、用户中途取消或按 Esc 放弃草稿）。

```mermaid
flowchart TD
  Start["用户进入入口"] --> CheckAuth{"角色与锁校验"}
  CheckAuth -->|"无权限 / 他人持锁"| Blocked["紧邻目标提示原因，保留只读视图"]
  CheckAuth -->|"允许操作"| Act["执行操作（乐观反馈或流式进度）"]
  Act -->|"成功"| Commit["operations 落库 + version 递增 + 实时广播"]
  Act -->|"失败 / 冲突 / 取消"| Recover["展示错误三要素 + 保留原输入供重试或回滚"]
```

## 2. 跨端 / 多人协作时序（涉及服务端、队列、WS/SSE 或 Agent 时必填）

```mermaid
sequenceDiagram
  participant UA as 用户 A (浏览器)
  participant API as Next.js API / Operations
  participant DB as PostgreSQL
  participant WS as 实时通道 (WS / SSE)
  participant UB as 协作者 B (浏览器)
```
