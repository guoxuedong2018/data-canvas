# 底座与门禁：测试安全网、CI、棘轮、React 19 与代码切分 - Design

现状数字来自 00 的工程基线（commit 012802a）与 2026-09-21 的补充调研，补充调研的命令与结果记在 ACCEPTANCE.md 的 Baseline 一节。

## Reuse Analysis

| Area | Existing asset | Reuse strategy |
| --- | --- | --- |
| 基线口径 | 00 的 `.doveloop/scripts/collect-engineering-baseline.mjs`：First Load JS 的算法、Biome 按规则计数、300×60 数据集与性能采样协议 | 01 的包体预算、Biome 棘轮与性能项目沿用同一口径，数字才能与 00 对照。算法移到 `scripts/gates/lib/`，00 的脚本不改 |
| 契约 | API v1 的 Zod schema，`src/lib/openapi/**` | MSW 处理器从 schema 生成响应并校验请求，不另写一套类型 |
| 测试账号与隔离库 | `prisma/init-data.sql` 的测试账号；隔离库的约定与 `check.mjs` 里拒绝开发库的保护 | 种子脚本用 bcrypt 写入自己的测试账号，不依赖明文密码兜底；同样拒绝名为 `data_canvas` 的库 |
| 静态检查 | Biome 1.9.4 已安装并锁定版本 | 保留为唯一的 linter，只改配置 |
| 验证登记 | `.doveloop/verifications.json` 已有 typecheck、production-build、ui-static-check | typecheck 与 production-build 沿用；ui-static-check 保留为最终状态的检查，不映射到 01 |
| CI 模板 | `ci-cd/github-actions.yml` 是未启用的模板，用 Node 20、legacy-peer-deps，并包含镜像构建与部署 | 不复用。01 的 ci.yml 只做门禁，Node 24，不带 legacy-peer-deps |
| 占位组件 | `src/components/ui/LoadingSpinner.tsx` 的 `PageLoading` | 视图占位用骨架而不是转圈，避免布局跳动；`PageLoading` 继续用于整页加载 |

## Approach

九个工作包，顺序就是提交顺序：先装安全网，再做有风险的改动。

### 1. 底座清理（T8）

- `tsconfig.json` 删除 `jsxImportSource`，回到 React 自带的 JSX 运行时。现在的 `same-runtime/dist` 在每个含 JSX 的模块里引入 `bippy`，它会挂接 React 的内部钩子。
- `src/app/layout.tsx` 删除从 `//unpkg.com/same-runtime/dist/index.global.js` 加载的脚本。这是一段不锁版本的第三方脚本，运行在存放登录令牌的来源里。
- `next.config.js` 删除 `allowedDevOrigins` 里的 same-app 域名和 `images.remotePatterns` 里的两个 same-assets 域名。
- `package.json`：`lint` 改为 `biome check .`，`format` 改为 `biome format --write .`，都直接调用本地的 biome，不再经过 bunx；移除 README 第 3 条列出的依赖；删除 `eslint.config.mjs`。
- `.gitignore`：删除第 71 行单独的 `package.json`（它会忽略任何目录下新建的 package.json，04 的插件包会因此无法提交），删除 `/.github`，新增 `.doveloop/review/`、`.doveloop/context/`、`playwright-report/`、`test-results/`、`coverage/`。
- `scripts/gates/base-hygiene.mjs` 逐项检查上面的结果，并在构建产物里搜索 `bippy`。

### 2. Biome 对齐与一次性机械修复（T1）

Biome 现在的配置与代码风格不符，所以先改配置再修复。在 src 的临时副本上实测了三组设置：

| 设置 | 改动的文件 | 增删行 | 修复后总行数 | CanvasView.tsx |
| --- | --- | --- | --- | --- |
| 现配置：双引号，80 列 | 314 | +29805 / -19697 | 78472（+15%） | 3005 → 3520 |
| 单引号，100 列 | 282 | +17730 / -14180 | 71914（+5%） | 3005 → 3185 |
| **单引号，120 列** | 285 | +15243 / -15151 | 68456（+0.1%） | 3005 → 3028 |

采用单引号、120 列。改动最小，行数几乎不变，总需求里以行数为口径的指标仍然可比。无论哪组设置都要改 280 个以上的文件，因为现有代码的分号与换行本来就不一致，这一次格式化躲不掉。

- `biome.json`：`quoteStyle` 改为 single，`lineWidth` 改为 120；`files.include` 扩大到 `server/**/*.ts`、`scripts/**`、`tests/**` 与根目录的配置文件；`vcs.useIgnoreFile` 打开。
- 机械修复只用 `biome check --write`，不带 `--unsafe`，单独成为一个提交，提交里不夹带任何手工改动。验收时在它的父提交上重跑同一条命令，得到的树必须与该提交完全一致。
- 这个提交的 SHA 写入 `.git-blame-ignore-revs`。
- `server/**` 不在 01 的范围内，只计数不修复，它的格式错误留在基线里，由 03 重写 WebSocket 服务时清掉。
- `biome-ratchet.mjs` 用 JSON 报告逐条统计，按规则比较 `.doveloop/baselines/biome.json`：任何一条规则的计数上升就失败；下降时提示运行 `--update` 下调基线，`--update` 拒绝上调。

### 3. 单元与组件测试底座（T7）

- Vitest 用 jsdom 环境。JSX 由 esbuild 按 tsconfig 处理，`@/` 别名在 `vitest.config.ts` 里手写，不为此再加依赖。
- 测试文件与被测代码同目录，命名 `*.test.ts(x)`；公共的 setup 与 MSW 放在 `tests/setup/`、`tests/msw/`。
- 首批是特征测试：记录现有行为，给 02、03 的重构当护栏，不借机改行为。纯逻辑模块的候选：`filterRules`、`aggregationRules`、`aggregation`、`dashboardTemplate`、`layout/utils`、`layout/generator`、`cellLimits`、`fileTypes`、`sanitize`、`urlExpiration`、`exportUtils`、`ai/identifier`、`auth` 的令牌函数。组件候选：`ExportDataDialog`、`KpiWidget`、表格的筛选弹层。
- MSW 处理器对 API v1 复用 Zod 契约。内部路由没有契约，先按现有响应形状手写，02 补齐共享契约后替换。
- 覆盖率用 v8 采集，只报告不拦截。

### 4. 种子数据、服务编排与端到端冒烟（F1）

- 数据库用独立的 `data_canvas_e2e`，本地与 CI 同名。`prisma/seed.ts` 每次先清空再写入：两个编辑者、一个查看者，密码用 bcrypt；一个含文本、数字、单选、Markdown、图片字段的演示项目；一个 300×60 的性能项目，生成规则与 00 相同（seed 20260915，40 个文本、12 个数字、4 个 URL、4 个 Markdown 字段）。脚本拒绝连接名为 `data_canvas` 的库。
- 被测对象是生产构建：`next build` 之后 `next start -p 3100`，WebSocket 服务在 3101。`NEXT_PUBLIC_WS_PORT` 是构建期内联的，所以门禁用的构建固定带 `NEXT_PUBLIC_WS_PORT=3101`。端口避开开发用的 3000 与 3001，本地开着开发服务时也能跑门禁。
- `scripts/gates/serve.mjs` 负责迁移、种子、构建、起停两个服务，Playwright 的 `webServer` 与性能项目、包体预算共用它，构建只做一次。
- 选择器只用角色、可见文字与占位符，不为测试给产品代码加 `data-testid`。确实找不到可访问的把手时，记为该组件的可访问性缺口，由负责它的子需求处理。
- 7 条链路各一个文件，互不依赖，每条自己准备数据。协作那一条用两个浏览器上下文。
- **已知缺陷**：按正确行为断言并标记为预期失败，缺陷修复后用例会意外通过并让门禁失败，提醒去掉标记；每条都配一条对照用例，防止选择器失效冒充已知失败。实现时钉住的是 B1（“支持”按钮压住“分析”标签）与 B2（图表配置 300 毫秒内点“完成”丢改动）。00 记录的 A1（连续编辑卡死）用真实浏览器输入在清理前后的构建上都无法复现，改为回归用例。
- 无 flaky 的判定：`node scripts/gates/e2e-repeat.mjs 5` 本地连续 5 次整套运行通过，CI 连续 5 次运行通过。不开自动重试，重试会掩盖 flaky。不用 `--repeat-each`：它把同一用例的副本放到并行 worker 上，副本会争同一份种子数据与单元格锁。

### 5. 视觉回归基线（T5）

- 4 张截图：登录页、Build、Review、Visualize，视口 1440×900，关闭动画，数据来自种子，时间与头像这类不稳定区域打遮罩。
- macOS 与 Linux 的字体渲染不同，所以基线按平台各存一套：`tests/visual/__screenshots__/darwin/` 与 `linux/`。Linux 那套由 CI 的手动任务生成并以构建产物交回，审阅后提交。CI 镜像要装中文字体，否则截图里全是方块。
- 基线图片的更新必须经人审，见 STATE.md。

### 6. React 19 升级与构建类型校验（F2）

- 依据 ADR-5：Next.js 16 的 App Router 本来就用自带的 React 19 canary 渲染页面，安装的 18.3.1 只影响类型和 Next 之外的运行环境。升级是让类型、测试环境与生产一致，不是换运行时。
- react、react-dom、@types/react、@types/react-dom 升到当时的 19 稳定版，版本号写进 ACCEPTANCE.md。`react-is` 已经是 19。
- @types/react 19 的破坏性变化（`useRef` 必须带初始值、`ReactElement` 的 props 变为 unknown、全局 JSX 命名空间移除等）带来的类型错误就地修正，只改类型，不改行为。
- 类型错误清零后删除 `ignoreBuildErrors`，构建从此校验类型。
- 这一步放在安全网之后：升级前后第 4、5 步的用例与截图必须全部通过，不更新任何基线。

### 7. 性能项目（T5）

- 沿用 00 的协议：300×60 数据集，预热 2 次，采样 12 次，每个样本用新标签页，首屏样本清空并禁用缓存（与 00 相同，编辑样本不禁用），nearest-rank 取 p95；三项指标是首屏可交互、进入编辑、输入反馈。
- 新增节流口径：4 倍 CPU 降速加 Fast 4G，经 CDP 设置，只测首屏可交互。
- 结果写入 `.doveloop/baselines/perf.json`，按机器档案分开存（本机与 CI 各一份）。与 00 的 358 ms、50 ms、16 ms 对照，偏差与原因写进 ACCEPTANCE.md。
- 阈值按 ADR-12：同机同口径 p95 不超过基线的 1.25 倍；节流口径下首屏可交互不超过 2000 ms，首次实测后确认。CI 的机器性能会波动，所以 CI 的基线取 5 次运行的中位数，并记录离散度；离散度超过 25% 时，CI 上的相对阈值降为只报告，绝对阈值照常拦截，这个判断写进 perf.json 而不是写死在脚本里。本机基线同样按这个规则录制，取 3 次运行。GitHub 分配的机器 CPU 型号会变，所以 CI 的机器档案不含 CPU 型号与内存。
- **2026-09-27 用户决定（调整 ADR-12 的 CI 部分）**：节流首屏 2000 ms 的绝对阈值只在基准机（本机 M4 档案）上拦截，交付验证在基准机上运行；CI 档案上只报告。原因是 GitHub 的 2 核机器同时运行应用、WebSocket、数据库与浏览器，测到的是资源争用而不是目标设备（CI 实测 2321 ms，本机 1660 ms）。这个判断写在 perf.json 的 CI 档案里（`absolute: report`），重录时保留。
- 这一步在按需加载之前先采一次，用来对照按需加载的效果。

### 8. 按需加载与占位（F3）与包体预算（T4）

最大的 chunk（3043 KB）里有 xlsx、exceljs、recharts、CodeMirror、react-data-grid、pinyin-pro 和 Radix；第二大的 chunk（846 KB）是 Markdown 渲染栈（katex、highlight、micromark）和 react-grid-layout。切分点：

| 切分点 | 文件 | 移出首屏的内容 |
| --- | --- | --- |
| 三个视图各自 `next/dynamic` | `src/app/[projectId]/page.tsx`、`src/app/page.tsx` | CanvasView 与它带的布局库、全部 widget、Markdown 栈；VisualizeView 与 recharts。默认的 Build 视图只加载表格 |
| 导入时再加载 xlsx | `src/components/ImportDataDialog/LocalFileSource.tsx` | xlsx |
| 导出时再加载 exceljs | `src/lib/exportUtils.ts` | exceljs |
| 打开编辑器时再加载 | `src/components/FieldConfigPanel.tsx`、`src/components/workflow/WorkflowManagerButton.tsx` | CodeMirror、Python 语法与 lint、AI 面板和它带的 pinyin-pro |
| Markdown 渲染器懒加载 | `src/components/widgets/MarkdownWidget.tsx` 拆出渲染器 | unified、remark、rehype、katex、highlight。拆出去的部分让这个巨型文件变短 |
| 分享页同样处理 | `src/app/share/[token]/page.tsx` | Markdown 栈（随 MarkdownWidget 拆分生效）。布局库是分享页的主体内容（约 15 KB gzip），保持静态引入 |

- 占位是与最终布局同尺寸的骨架：表格骨架带表头与行，画布骨架带卡片网格，看板骨架带图表卡片。尺寸固定，内容到达时不发生位移。验收用 Playwright 在限速下截取加载过程，检查没有白屏，布局位移分数为 0。
- 视图切换时预取：鼠标移到视图切换按钮上就开始加载对应的 chunk。
- `bundle-budget.mjs` 沿用 00 的算法，检查四项：`/[projectId]` 首屏加载的单个 chunk 不超过 800 KB（raw）；First Load JS 不超过 820 KB（gzip），即 1368 KB 下降 40%；上表各切分点的重型库（exceljs、xlsx、CodeMirror、pinyin-pro、Markdown 栈、react-grid-layout、recharts）都不在 `/[projectId]` 的首屏里；按需加载的 chunk 不超过基线文件里记录的上限。归属靠 source map：只有门禁构建（`GATES_BUNDLE_SOURCEMAPS=1`，由 `serve.mjs` 设置）产出浏览器 source map，部署用的构建不带。超限时列出超限 chunk 里最大的模块与包。
- **为什么按需加载的 chunk 单独设限**：exceljs 的浏览器构建是一个 925 KB 的文件，xlsx 是 861 KB，打包器不能拆开单个文件，所以按需加载的 chunk 不可能低于 800 KB。它们只在用户点导入或导出时才下载，不影响首屏。上限取首次实测值，只降不升。客户端同时带两个表格库是负债，但换库会改变导出文件的细节，留给 02 评估，01 不换。

### 9. 行数棘轮、分层边界、聚合审计、统一入口与 CI（T2、T3、T9、E1、T6）

- **行数棘轮**：六个文件的基线取格式化之后的行数，只减不增；git 里新增的源文件超过 600 行就失败。
- **分层边界**：用 TypeScript 编译器 API 扫描 `src/components/**` 与 `src/app/**`（不含 `src/app/api/**`）的语法树，同时检查对 `collaborationManager` 的引用（含动态 import）与 WebSocket、EventSource、setInterval 这些全局调用。实现时发现一个工具就能覆盖两类规则，所以不再引入 dependency-cruiser，少一个依赖。现存违规是 10 个文件依赖 collaborationManager、2 处 `new EventSource`、4 处 `setInterval`，逐条写入 `.doveloop/baselines/boundaries.json`，只减不增。02、03 交付时把它们清零，规则随之收紧。
- **聚合审计**：读取 `docs/features/*/FRS.json`，子需求名单取自 00 的 `frs-export.json`。检查两件事：已 delivered 的需求，每条证据的 commit 等于交付 commit；结果指标没有用 0 冒充未测。`--progress` 只查一致性并打印进度表；默认模式另外要求 8 个子需求全部 delivered，供总需求交付时使用。
- **统一入口**：`npm run gates`（`scripts/gates/run-all.mjs`）按快慢排序运行：typecheck、base-hygiene、biome-ratchet、size-ratchet、arch-boundaries、unit-tests、production-build、bundle-budget、visual-regression、perf-baseline、e2e-smoke、program-audit-progress。视觉回归与性能在冒烟之前，对刚种好的数据运行，因为冒烟的“新建项目”链路会改侧边栏。命令一律取自 `.doveloop/verifications.json`，入口只决定顺序，未登记的门禁记为失败。生产构建用门禁环境只做一次（客户端包内联了 WebSocket 端口），三个浏览器门禁共用一套服务。前面的失败不阻止后面的运行，最后统一汇总；每条失败给出门禁名、输出末尾（规则、文件与行号由各门禁自己打印）、完整日志路径 `.gates/logs/<id>.log`，以及复现这一条的命令。`--only` 与 `--skip` 用于单跑，`--ci` 另写 GitHub 的步骤摘要与错误注解。
- **CI**：GitHub Actions，触发条件是 pull request 与 main 的 push，同一分支的旧运行自动取消。步骤：Node 24、`npm ci`、安装 Chromium 与中文字体、Postgres 16 服务、`npm run gates -- --ci`、`npx @doveloop/cli@0.4.1 review --ci --enforce`，失败时上传 Playwright 报告、trace 与门禁日志。范围审查按 CLI 自带模板绑定 FRS：PR 描述或提交说明里的 `Delivers: <KEY>`，或仓库变量 `DOVELOOP_FEATURES`。手动触发并勾选 `record_baselines` 时不跑门禁，改为重录 Linux 视觉基线与 CI 性能基线并作为附件上传。CI 用的 JWT 密钥是工作流里的一次性假值，不进仓库机密。把 ci 设为 main 的必过检查属于仓库设置，由用户在 GitHub 上操作。

## Scope

允许修改的路径见 FRS.json，共 25 项。要点：

- `src/**` 整体进入范围，但只允许四类改动：Biome 的机械修复、React 19 的类型修正、第 8 步列出的按需加载与占位、同目录的测试文件。`store.ts` 与 `collaborationManager.ts` 只允许机械格式化，原合同对这两个文件的排除因此取消。
- 00 的 `verification-plan.md` 与 `frs-export.json`、以及 `.doveloop/verifications.proposal.json` 只在交付时刷新一次：把 01 改动后的验证 ID、归属与映射写回去，让设计审计的交叉检查继续成立。不改 00 的其他文件。
- 不修改 `server/**`、`agent/**`、`prisma/schema.prisma`、`prisma/migrations/**`、两个 docker-compose 文件、`.env*`。
- `.github` 下只动 `ci.yml` 与 `deploy-sae.yml`。

## Data Model Impact

不改 schema，不加迁移。`prisma/seed.ts` 只写入 `data_canvas_e2e`，并拒绝名为 `data_canvas` 的库。`package.json` 增加 `prisma.seed` 配置。

`.doveloop/baselines/` 下新增五个 JSON 基线文件，生命周期见 STATE.md。

## API / MCP / CLI Contract

不改任何 HTTP 接口与 WebSocket 协议。新增的是命令与文件：

| 命令 | 作用 |
| --- | --- |
| `npm run gates` | 跑完全部门禁并汇总。`--ci`、`--only <id>`、`--skip <id>` |
| `npm run test` | `vitest run` |
| `npm run test:e2e` | `playwright test --project=smoke` |
| `npm run lint` | `biome check .` |
| `node scripts/gates/<gate>.mjs --update` | 下调该门禁的基线，拒绝上调 |

| 验证 ID | 命令 | 映射 | 登记 |
| --- | --- | --- | --- |
| typecheck | `./node_modules/.bin/tsc --noEmit` | F2 | 已登记 |
| production-build | `npm run build` | F2 | 已登记 |
| unit-tests | `./node_modules/.bin/vitest run` | T7 | 已登记 |
| e2e-smoke | `./node_modules/.bin/playwright test --project=smoke` | F1、F2、F3 | 已登记 |
| visual-regression | `./node_modules/.bin/playwright test --project=visual` | F2、T5 | 已登记 |
| perf-baseline | `node scripts/gates/perf-baseline.mjs` | T5 | 已登记 |
| biome-ratchet | `node scripts/gates/biome-ratchet.mjs` | T1 | 01 交付前 |
| size-ratchet | `node scripts/gates/size-ratchet.mjs` | T2 | 01 交付前 |
| arch-boundaries | `node scripts/gates/arch-boundaries.mjs` | T3 | 01 交付前 |
| bundle-budget | `node scripts/gates/bundle-budget.mjs` | T4 | 01 交付前 |
| base-hygiene | `node scripts/gates/base-hygiene.mjs` | T8 | 已登记 |
| program-audit-progress | `node scripts/gates/phase2-program-audit.mjs --progress` | T9 | 已登记 |
| phase2-program-audit | `node scripts/gates/phase2-program-audit.mjs` | 总需求 P1、P3 | 01 交付前登记，总需求交付时才要求通过 |

T6 与 E1 是人工验收项：T6 的证据是 CI 运行记录的链接，E1 的证据是一次完整运行的耗时与失败输出的样例。

与 00 的验证计划相比有三处变化：`unit-tests` 原来没有映射验收项，CLI 会拒绝执行没有映射的验证，现在映射到新增的 T7；新增 `base-hygiene` 与 `program-audit-progress`；`phase2-program-audit` 的默认模式在总需求完成之前必然失败，所以 01 自己用 progress 模式验收。

门禁用到的环境变量全部由 `serve.mjs` 在启动子进程时传入，不读写任何 `.env*` 文件：`DATABASE_URL` 指向 `data_canvas_e2e`，`JWT_SECRET` 为本次运行随机生成的值，`NEXT_PUBLIC_WS_PORT=3101`，`WS_PORT=3101`，`LOCAL_STORAGE_DIR` 指向临时目录。

## Execution Logic

```text
前提：00 已 delivered，PR #5 已合并，没有其他未合并的分支；从最新的 main 拉分支
1  底座清理                         -> base-hygiene 通过
2  biome.json 对齐；单独一个机械修复提交；写入 .git-blame-ignore-revs
3  Vitest 底座与首批特征测试         -> unit-tests 通过
4  种子、服务编排、7 条冒烟、预期失败用例 -> e2e-smoke 重复 5 次通过
5  视觉基线（darwin）               -> visual-regression 通过
6  React 19 升级、类型修正、移除 ignoreBuildErrors
                                    -> typecheck、production-build、第 3 至 5 步全部通过，基线一张不改
7  性能项目首次采样（按需加载之前）
8  按需加载与占位                    -> 第 4、5 步仍然通过；再采一次性能；bundle-budget 通过
9  行数棘轮、分层边界、各基线文件落盘
10 聚合审计、npm run gates、docs/TESTING.md
11 ci.yml、删除 deploy-sae.yml；CI 生成 linux 视觉基线与 CI 性能基线，审阅后提交
12 登记验证 ID；CI 连续 5 次通过；在交付 commit 上逐项 doveloop verify
```

第 2 步完成后立即单独开一个 PR 合并。格式化改动几乎所有源文件，拖得越久，与其他工作的冲突越多。

## Risks

| Risk | Level | Mitigation | Verification |
| --- | --- | --- | --- |
| 一次性格式化与其他分支冲突 | 高 | 只在没有未合并分支时做；单独提交、尽早合并；之后的分支从它之后拉出。Google 登录与鉴权加固两条需求排在它后面开工 | 机械修复提交可以在父提交上重放出同一棵树 |
| 机械修复改变行为 | 中 | 只用安全修复，不带 `--unsafe`；提交里不夹带手工改动 | 修复前后 typecheck 与生产构建通过；安全网在第 3 至 5 步补上之后，对格式化之前的提交回跑一次冒烟，两边结果一致 |
| React 19 类型修正牵涉面大 | 中 | 只改类型；安全网先于升级就位 | 升级前后用例与截图全部通过，不更新基线 |
| 端到端用例 flaky，拖慢所有后续需求 | 高 | 每条链路自己备数据；等待条件用可观察的界面状态，不用固定延时；不开自动重试；已知缺陷单独钉住 | `--repeat-each=5` 与 CI 连续 5 次 |
| 视觉基线跨平台不一致 | 中 | 按平台各存一套；CI 装中文字体；不稳定区域打遮罩 | 两个平台各自通过 |
| CI 机器性能波动导致相对阈值误报 | 中 | 基线取 5 次中位数并记录离散度，离散度过大时相对阈值只报告 | perf.json 里有离散度与生效的判定方式 |
| 按需加载造成闪烁或位移 | 中 | 同尺寸骨架、悬停预取 | 限速下的加载截图与位移分数 |
| npm 11 的 allowScripts 跳过新依赖的安装脚本 | 低 | 新引入的带安装脚本的包逐个登记到 `allowScripts`，例如新版本的 esbuild 与 msw | `npm ci` 之后 vitest 与 msw 可用 |
| 删除依赖后才发现有隐式引用 | 低 | 每个包删除前全仓搜索；删除后跑完整门禁 | production-build、e2e-smoke |
| 门禁总时长超过 10 分钟 | 中 | 构建只做一次并共用；冒烟并行 4 个 worker；性能采样数不变但只跑一个数据集 | E1 的计时 |

## Decisions

| Question | Decision | Rationale |
| --- | --- | --- |
| 格式化设置 | 单引号、120 列 | 三组设置实测，这一组改动最小且行数几乎不变 |
| 机械修复怎么做 | 单独一个可重放的提交，记入 blame 忽略清单，尽早单独合并 | 审阅者无法逐行看 15000 行改动，可重放是唯一可验证的保证 |
| 测试放哪里 | 单元与组件测试与代码同目录，端到端、视觉与性能放 `tests/` | 重构搬动文件时测试跟着走 |
| 端到端测什么构建 | 生产构建，端口 3100 与 3101，独立数据库 | 与用户实际运行的一致；不与开发服务抢端口；不碰开发库 |
| 选择器 | 角色与可见文字，不加 `data-testid` | 不为测试改产品代码；找不到把手本身就是可访问性缺口 |
| 已知缺陷怎么处理 | 预期失败的用例 | 不掩盖缺陷，也不让它阻塞门禁；修复后门禁会提醒去掉标记 |
| 视觉基线 | 按平台各一套 | 本机的 Docker 不稳定，统一到容器里跑的方案在这台机器上不可靠 |
| 分层边界 | 基线加棘轮，引用与全局调用都用 TypeScript 语法树扫描 | 现存 16 处违规要等 02、03 才能清；dependency-cruiser 看不到全局对象，一个工具覆盖两类规则更简单，因此不引入它 |
| 包体预算 | 首屏与按需加载分两层 | exceljs 单文件 925 KB，按需加载的 chunk 压不到 800 KB |
| 覆盖率 | 只报告 | 特征测试阶段设阈值只会催生凑数的用例 |
| Biome 版本 | 保持 1.9.4 | 计数要与 00 的 1239 对照 |
| 部署工作流 | 删除 `deploy-sae.yml` | 已失效且已停用；留着只会让人以为推 main 会部署。需要用户批准 |
| 分支保护 | 由用户在 GitHub 上设置 | 属于仓库设置，不由 agent 操作 |
