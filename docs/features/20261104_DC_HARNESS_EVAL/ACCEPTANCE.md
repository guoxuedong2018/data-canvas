# Harness 评测集 - Acceptance

| id | 验收项 | 怎么验证 |
| --- | --- | --- |
| E1 | `builderharness eval validate / run / compare` 可用，零运行时依赖；用合成夹具（假的 agent 命令）覆盖工作区构建、隐藏用例放回、评分、过程信号提取与对比；不含本仓库的任何内容 | BuilderHarness `npm run check` 通过；在 BuilderHarness 里搜索本仓库的路径与名称，结果为空 |
| E2 | 12 道任务全部通过任务自检：注入后 `target` 失败、其余项通过；参考状态全部通过；已知缺陷题的 `target` 在基线上失败 | `builderharness eval validate` 的报告 |
| E3 | 试跑 1 道缺陷回注题：拿到完整轨迹、diff、评分与成本；`-p` 模式下的权限与信任行为写进文档 | 试跑报告；`docs/evals.md` |
| E4 | 开发集 × `current` × 3 次的基线报告：每题的解决率、成本中位数、耗时中位数、过程信号；不稳定的题被标出 | `summary.md`，由用户查看 |
| E5 | 评测运行不改动本仓库的工作区与 Git 状态；轨迹与报告不进入任何仓库 | 运行前后 `git status` 一致；`.gitignore` 含 `.builderharness/` |
