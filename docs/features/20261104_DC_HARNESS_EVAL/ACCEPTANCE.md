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
| E3 | 进行中 | 2026-11-04 登录后第一次试跑：本机 Claude Code 2.1.220 不支持 `claude-opus-5-5`（要求 2.1.280 或更新），API 返回 400，agent 没有开始工作，花费不到 0.001 美元。运行器原先把它记成“没解决”并照常评分，已改为宿主错误：不评分、不计入通过率、停止整次运行。另外收回了 CLI 为每个工作区新建的空记忆目录。初始化信息符合预期：模型与权限模式正确，无 MCP、无插件，项目的 `builderharness-review` 技能已加载，没有工作区信任提示。试跑前后本仓库 `git status` 与 HEAD 不变。升级 CLI 后重跑 |
| E4 | 待进行 | 开发集 10 题 × 3 次 = 30 次尝试，按单次上限累计 118.5 美元；用 `--max-total-usd` 按试跑实测另定总额 |
| E5 | 部分验证 | 校验前后本仓库 `git status` 只有本功能自己的改动；`.gitignore` 含 `.builderharness/`；工作区建在仓库外，校验结束后清空。真实运行的同一检查待 E3 |

本仓库的配套改动：`tsconfig.json` 排除 `evals/`；改后类型检查、Biome、体积、分层边界、单元测试、生产构建 7 项门禁通过。
