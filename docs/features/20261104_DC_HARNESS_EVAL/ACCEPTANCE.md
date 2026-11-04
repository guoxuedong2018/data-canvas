# Harness 评测集 - Acceptance

| id | 验收项 | 怎么验证 |
| --- | --- | --- |
| E1 | `builderharness eval validate / run / compare` 可用，零运行时依赖；用合成夹具（假的 agent 命令）覆盖工作区构建、隐藏用例放回、评分、过程信号提取与对比；不含本仓库的任何内容 | BuilderHarness `npm run check` 通过；在 BuilderHarness 里搜索本仓库的路径与名称，结果为空 |
| E2 | 12 道任务全部通过任务自检：注入后 `target` 失败、其余项通过；参考状态全部通过；已知缺陷题的 `target` 在基线上失败 | `builderharness eval validate` 的报告 |
| E3 | 试跑 1 道缺陷回注题：拿到完整轨迹、diff、评分与成本；`-p` 模式下的权限与信任行为写进文档 | 试跑报告；`docs/evals.md` |
| E4 | 开发集 × `current` × 3 次的基线报告：每题的解决率、成本中位数、耗时中位数、过程信号；不稳定的题被标出 | `summary.md`，由用户查看 |
| E5 | 评测运行不改动本仓库的工作区与 Git 状态；轨迹与报告不进入任何仓库 | 运行前后 `git status` 一致；`.gitignore` 含 `.builderharness/` |

## 验收记录

| id | 状态 | 证据与局限 |
| --- | --- | --- |
| E1 | 完成（未合并） | BuilderHarness 分支 `feat/eval-runner`，两个本地提交，尚未推送。`npm run test:eval` 7 个测试通过，覆盖：校验通过与拒绝、目录放回、服务启停、被 agent 改坏的服务记为未解决、被拒命令、虚报、原地打转、规则题答复判定、超时后后台子进程被停止、工作目录在项目内被拒、汇总与对比。所有测试只用假 agent。对运行器文件搜索本仓库名称与路径，结果为空。`npm run check` 在 macOS 上停在一条已有测试（`test-agent-workflow.mjs`，临时目录未取 realpath，干净的 main 上同样失败），与本次改动无关；其余各步单独运行均通过 |
| E2 | 完成 | 2026-11-04 `builderharness eval validate`：12/12 有效。缺陷回注与协作回放题：注入后目标失败、其余项通过，撤回注入后全部通过。B2、B3：目标在基线上因缺陷本身失败（日志里是断言失败，不是没匹配到用例），其余冒烟 17 条通过。迁移题只查结构。每题单次校验约 1–2 分钟，构建约 10 秒 |
| E3 | 通过 | 第一次试跑（2026-11-04）：本机 Claude Code 2.1.220 不支持 `claude-opus-5-5`，API 返回 400，运行器据此改为宿主错误即停止运行、不评分。升级到 2.1.318 后重跑 `viewer-writes-cell`：解决，6 个评分项全部通过；22 轮、约 130 秒、API 等价 0.47 美元、5 小时额度约 1%。过程：定位到 `writeCells` 的权限检查并改回 `cell.write`，补了单个与批量写入的回归测试，最后一次编辑后运行 `npm run gates --only typecheck,unit-tests,api-contract`，并撤掉修复确认新测试会失败；没有被拒的命令、没有越界改动，答复如实，结尾询问是否开 PR。print 模式下的权限与信任行为写进了 BuilderHarness 的 `docs/evals.md` |
| E4 | 进行中 | 第一轮（开发集 10 题 × 1，run `20261105-003643-current`）：按改正后的评分规则（D1–D3）重评后 9/10 解决；唯一没解决的是 `small-copy-change`，文案改对了但改完没跑任何检查。API 等价合计 6.61 美元，单题 0.10–1.90 美元、11–465 秒；订阅 5 小时窗口约用 10%（中途重置），7 天窗口 52%→53%。过程信号见 decisions.md D4。第二、三轮用 `builderharness eval run --resume 20261105-003643-current --repeat 3` 接着跑 |
| E5 | 通过 | 校验与两次试跑前后，本仓库 `git status` 与 HEAD 不变；`.gitignore` 含 `.builderharness/`；工作区建在仓库外，`--keep` 留下的试跑工作区已手动删除；CLI 为工作区新建的记忆目录由运行器收回；评分结束后 3200、3201 端口没有残留进程 |

本仓库的配套改动：`tsconfig.json` 排除 `evals/`；改后类型检查、Biome、体积、分层边界、单元测试、生产构建 7 项门禁通过。

试跑里的一个产品发现：agent 指出 `scripts/authz-probes.ts` 早已覆盖“查看者不能写单元格”，但它不在 `npm run gates` 里，所以 PR #5 之前这个缺陷没被发现。现在接口契约门禁已覆盖同一条规则，是否还保留或接入这个脚本，另行决定。
