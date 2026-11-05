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

当前：完成（2026-11-05）。基线 27/30：9 道题 3/3，`small-copy-change` 0/3。

下一步的变体对比（例如完成前自检）属于 harness 的迭代，在哪里推进另行决定（见 decisions.md D6）；本仓库回到 data-canvas 与 DSH 的集成。
