# <功能名称> — 状态流转与恢复（State）

> 仅涉及多阶段生命周期、异步任务、草稿同步或协议状态机时保留本文件；纯无状态小改造直接删除本文件。

## 1. 状态机

```mermaid
stateDiagram-v2
  [*] --> idle
  idle --> running: 触发执行
  running --> succeeded: 完成写入
  running --> failed: 校验或执行异常
  running --> cancelled: 用户中止
  failed --> running: 修正后重试
```

## 2. 状态定义与转换不变量

| 状态 | 进入条件 | 界面表现与允许的用户动作 | 离开条件 | 刷新 / 断网恢复行为 |
| :--- | :--- | :--- | :--- | :--- |
| `idle` | 初始态 | | | |
| `running` | | | | |
| `succeeded` | | | | |
| `failed` | | 展示原因 + 重试，保留用户输入 | | |
