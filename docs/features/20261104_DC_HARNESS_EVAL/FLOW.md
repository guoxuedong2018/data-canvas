# Harness 评测集 - Flow

## 一次运行

```mermaid
sequenceDiagram
  participant U as 用户
  participant R as builderharness eval
  participant W as 临时工作区
  participant C as claude -p
  participant G as 评分命令

  U->>R: eval run --tasks dev --variant current --repeat 3
  loop 每道任务 × 每次重复
    R->>W: git archive 基线，打注入补丁，删隐藏用例，git init
    R->>W: 克隆 node_modules，覆盖变体文件
    R->>C: 任务描述 + 变体参数（预算、超时、允许的工具）
    C->>W: 读代码、改代码、跑命令
    C-->>R: stream-json 轨迹与 result 事件
    R->>W: 记录 diff，放回隐藏用例
    R->>G: 依次运行评分项
    G-->>R: 每项通过或失败与日志
    R->>R: 提取过程信号，写 result.json
  end
  R-->>U: summary.md
  U->>R: eval compare 基线 新变体
  R-->>U: 逐题的变好、变坏、不稳定
```

## 加一道任务

1. 从历史提交或已知缺陷里选题，写 `task.json`、注入补丁与隐藏用例。
2. 运行 `builderharness eval validate <id>`，直到通过任务自检。
3. 新题先进开发集；留出集只在里程碑时补充。
