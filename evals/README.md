# Agent 评测任务集

衡量 agent 工作环境（CLAUDE.md、技能、hook、模型与推理强度）的任务集。设计、取舍与验收在 [`docs/features/20261104_DC_HARNESS_EVAL/`](../docs/features/20261104_DC_HARNESS_EVAL/README.md)；运行器与格式说明在 BuilderHarness（`builderharness eval`，`docs/evals.md`）。

```bash
builderharness eval list                                   # 题目、划分与校验状态
builderharness eval validate                               # 任务自检，不调用模型
builderharness eval run --variant current --dry-run        # 看计划与花费上限
builderharness eval run --variant current <task> --repeat 1 --keep   # 试跑一道
builderharness eval run --variant current --repeat 3 --max-total-usd <N>
builderharness eval compare <runA> <runB>
```

- 前置：本机 Postgres 可用（评测自己建 `data_canvas_eval` 库），Playwright 的 Chromium 已安装，`claude` 命令行已登录。
- 工作区建在 `../.builderharness-work/data-canvas/`，结果写在 `.builderharness/evals/`，两者都不进仓库。
- `dev` 划分用于日常改 harness；`holdout`（`member-cache-stale`、`stale-version-overwrites`）只在里程碑时运行。
- 任务描述按用户视角写，不点名文件或函数；补丁、隐藏用例与评分方式不要写进会进入快照的文档。

## 加一道题

1. 选一个真实缺陷或规则：历史修复提交、已知缺陷、CLAUDE.md 的条款。
2. 写 `tasks/<id>/task.json`；缺陷回注题再写 `inject.patch`（源码里的缺陷，加上删掉目标用例），需要新测试的放进 `hidden/`。
3. `builderharness eval validate <id>` 直到通过：注入后目标失败、其余通过；撤回注入后全部通过。
4. 新题先进 `dev`；`holdout` 只在里程碑时补充。基线提交变了，全部任务要重新校验。
