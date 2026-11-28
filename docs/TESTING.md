# 测试与门禁

一条命令跑完全部门禁：

```bash
npm run gates
```

本机（Apple M4）一次完整运行约 2 分 30 秒，其中性能门禁约 1 分 45 秒。前面的失败不阻止后面的运行，最后打印汇总表；每条失败给出输出末尾、完整日志路径和单跑命令。

| 参数 | 作用 |
| --- | --- |
| `--only a,b` | 只跑列出的门禁 |
| `--skip a,b` | 跳过列出的门禁，例如本地改样式时 `--skip perf-baseline` |
| `--ci` | 另写 GitHub 的步骤摘要与错误注解 |

日志在 `.gates/logs/<门禁>.log`，上一次的汇总在 `.gates/summary.json`，两者都不进仓库。

## 前置条件

- Node 24，`npm ci`，`npx playwright install chromium`。
- 本机 Postgres 16，当前系统用户能连上，并建好门禁专用库：`createdb data_canvas_e2e`。门禁拒绝连接开发库 `data_canvas`，每次运行都会清空并重新种子门禁库。
- 3100、3101 端口空闲。门禁自己起服务，开发服务（3000、3001）开着不影响。
- 不读也不写任何 `.env` 文件。需要改连接或端口时用环境变量：`GATES_DATABASE_URL`、`GATES_APP_PORT`、`GATES_WS_PORT`、`GATES_JWT_SECRET`。

## 门禁

门禁的顺序、命令与超时都登记在 `scripts/gates/run-all.mjs` 的 `GATES` 表里。

| 门禁 | 检查什么 | 单跑 |
| --- | --- | --- |
| typecheck | TypeScript 0 错误 | `./node_modules/.bin/tsc --noEmit` |
| base-hygiene | 脚手架残留、失效配置、.gitignore 规则没有回来 | `node scripts/gates/base-hygiene.mjs` |
| biome-ratchet | 按规则、按文件的 Biome 错误数不增加 | `node scripts/gates/biome-ratchet.mjs` |
| size-ratchet | 超过 600 行的文件不变长，新文件不超过 600 行 | `node scripts/gates/size-ratchet.mjs` |
| arch-boundaries | 组件层不直接依赖协作管理器、不直接建连接、不设定时器；`src/lib/operations` 之外不写单元格；现存违规为 0 且只减不增 | `node scripts/gates/arch-boundaries.mjs --list` |
| ui-quality | 基于 TypeScript AST 检查工作台交互缺陷：输入框 `Enter` 漏中文 IME 保护、纯图标按钮缺可访问标签、Radix `SelectItem` 空值、原生阻塞弹窗与 `transition-all` | `node scripts/gates/ui-quality.mjs --list` |
| unit-tests | Vitest 单元与组件测试 | `npm run test` |
| production-build | 生产构建成功 | `npm run build` |
| bundle-budget | 首屏单个 chunk ≤ 800 KB、First Load JS ≤ 820 KB gzip、重型库不在首屏、按需 chunk 不超过记录的上限；超限时列出最大的模块 | `node scripts/gates/bundle-budget.mjs` |
| visual-regression | 登录页与三个视图的截图与基线一致 | `npm run test:visual` |
| perf-baseline | 首屏可交互、打开编辑器、输入回显的 p95，节流口径下的首屏 | `node scripts/gates/perf-baseline.mjs` |
| e2e-smoke | 7 条核心链路、按需加载过程（限速下的占位与布局位移）与已知缺陷的预期失败用例 | `npm run test:e2e` |
| api-contract | 内部接口与 API v1 的契约：权限矩阵、跨项目引用、持久锁、版本冲突、导入与回滚、导出 | `npm run test:api` |

在 `npm run gates` 里，生产构建用门禁环境只做一次（客户端包内联了 WebSocket 端口），视觉回归、性能、冒烟与接口契约共用一套服务。视觉回归与性能在冒烟之前运行，因为冒烟会新建项目、改动侧边栏。单跑浏览器门禁时，Playwright 与性能脚本发现 3100 端口没有服务，会自己执行 `node scripts/gates/serve.mjs up`（迁移、种子、构建、启动）；已有服务时直接复用，这时数据可能已被上一次冒烟改过。

## 基线

基线文件在 `scripts/gates/baselines/`，与代码一起提交、一起审阅。

- **棘轮**（biome、size、boundaries、ui-quality）：`--update` 只能把基线往好的方向改，变差的改动会被拒绝。修掉违规后运行一次 `--update` 并提交。
- **上下文检索辅助**（非阻断工具）：执行 `npm run context -- "<任务描述>"` 可只读收集与当前任务相关的规范锚点、`docs/DECISIONS.md`、功能规格、契约与测试摘录（自动脱敏且拒绝跟随软链）。
- **性能**（`perf.json`）：按机器档案（平台、CPU 型号与核数、内存、Node 主版本、是否 CI）分别记录。三项指标的 p95 不超过同档案基线的 1.25 倍；节流口径（CPU 4 倍降速，9 Mbps 下行、1.5 Mbps 上行、165 ms 延迟）的首屏 p95 不超过 2000 ms。新机器第一次运行只检查绝对阈值，用 `--record --runs 3` 录入本机档案：整套采样跑 3 次，基线取 p95 的中位数（12 个样本的 nearest-rank p95 就是最慢的一个，单次运行波动大）。CI 用 `--runs 5`。某项指标各次 p95 的离散度（(最大 − 最小) / 中位数）超过 25% 时，它的相对阈值记为只报告（`REPORT`），绝对阈值照常拦截。有意的性能变化同样重录，并在提交说明里写明前后数值。
- **视觉**（`tests/visual/__screenshots__/<平台>/`）：macOS 与 Linux 字体渲染不同，各有一套。确认界面改动是有意的之后，用 `./node_modules/.bin/playwright test --project=visual --update-snapshots` 更新本平台的基线；Linux 基线由 CI 生成，下载审阅后提交。

## 测试的写法

- **单元与组件**：与被测代码同目录，命名 `*.test.ts(x)`；公共 setup 在 `tests/setup/`，MSW 处理器在 `tests/msw/`，API v1 的处理器由 Zod 契约生成。首批是特征测试，记录现有行为，不借机改行为。
- **端到端**：`tests/e2e/`，每条链路一个文件，在 `prisma/seed.ts` 里有自己的项目，互不依赖。账号是 `gates-a/b/c@test.local`（见 `tests/e2e/fixtures.ts`）。
- **接口契约**：`tests/api/*.api.ts`，用 Playwright 的 request 客户端直接打服务，不起浏览器。每个文件经 API 建自己的项目（A 为 owner，B 为 editor，C 为 viewer），结束时删除，种子数据与视觉基线不受影响。三个账号在一个文件里只登录一次、依次登录：登录限流每分钟 5 次，成功后清零，并行文件同时登录会触发它。需要 API Key 的用例在测试里新建、结束时删除。
- **选择器**：只用角色、可见文字与占位符，不为测试加 `data-testid`。找不到可访问的把手时，把它记为该组件的可访问性缺口。
- **已知缺陷**：用 `test.fail()` 钉住，并配一条对照用例证明链路其余部分正常。修好缺陷后这条用例会“意外通过”而报错，届时去掉 `test.fail()`。
- **性能数据**：性能项目逐值复现 00 的 300×60 数据集（mulberry32，种子 20260915），改种子时保持这份数据不变，否则与 00 的对照失效。

## 偶发失败

怀疑用例不稳定时，顺序跑整套冒烟 5 次：

```bash
npm run test:e2e:repeat
```

不要用 `--repeat-each`：它把同一用例的多个副本放到并行 worker 上，副本之间会争同一行数据与同一单元格锁，这种碰撞在真实运行里不存在。

## CI

`.github/workflows/ci.yml` 在 pull request 与 main 的 push 上运行，同一分支的旧运行自动取消：

1. Postgres 16 服务、Node 24、`npm ci`、Chromium 与中文字体。
2. `npm run gates -- --ci`，与本地同一个入口。CI 的机器档案带 `-ci` 后缀；GitHub 的机器型号会变，没有同档案基线时性能门禁只检查节流口径的绝对阈值。
3. 失败时上传 Playwright 报告、trace 与 `.gates/` 日志，保留 14 天。

**录制 Linux 基线**：给 pull request 加上标签 `record-baselines`，或者在 Actions 页面手动运行 ci 并勾选 `record_baselines`（手动运行要等 ci.yml 进入 main 后才可用）。录制模式不跑门禁，而是重录 Linux 的视觉基线与 CI 的性能基线（5 次运行），作为附件 `linux-baselines` 上传，下载审阅后提交，再去掉标签。

把 ci 设为 main 的必过检查属于仓库设置，在 GitHub 上操作。

## Agent 评测（不属于门禁）

`evals/` 是衡量 agent 工作环境（CLAUDE.md、技能、hook、模型）的任务集，由 BuilderHarness 的 `builderharness eval` 运行，说明见 `evals/README.md` 与功能包 `docs/features/20261104_DC_HARNESS_EVAL/`。它不进 CI，也不是交付门禁：真实运行要调用付费模型。评测使用自己的 `data_canvas_eval` 库与 3200、3201 端口，可以和门禁同时运行；轨迹与报告只存在本地被忽略的 `.builderharness/evals/`。
