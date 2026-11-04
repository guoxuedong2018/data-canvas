# Harness 评测集 - State

```mermaid
stateDiagram-v2
  [*] --> Draft: 2026-11-04 起草
  Draft --> Approved: 用户确认代码归属、花费与被测配置
  Approved --> Runner: E1 BuilderHarness 运行器与自测
  Runner --> Tasks: E2 12 道任务通过任务自检
  Tasks --> Pilot: E3 试跑 1 道题，得出真实成本
  Pilot --> Baseline: E4 开发集 × current × 3 次
  Baseline --> [*]
```

当前：Pilot 完成（2026-11-05）。E1、E2、E3、E5 通过；E4 基线等用户定规模（订阅额度与日常开发共用）。

基线完成后，下一步“完成前自检 hook”作为新变体运行，与基线对比，另立功能包。
