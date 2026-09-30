# 底座与门禁：测试安全网、CI、棘轮、React 19 与代码切分 - Acceptance

## Baseline

| 项 | 值 |
| --- | --- |
| 现状调研 | 2026-09-21，产品代码 commit `012802a20f7c76427a43d26e0a350e5e9b7c721c` |
| 开工的基线 | 00 delivered 且 PR #5 合并之后的 main，开工时记录 |
| 交付 commit | 还没有。2026-09-24 00 交付后转为 executing；格式化一步等 PR #5 合并 |
| 机器 | darwin 25.5.0 arm64，Apple M4 10 核，32 GB；Node v24.6.0，npm 11.5.1 |
| 数据库 | 本地与 CI 都用独立的 `data_canvas_e2e`；不触碰开发库 `data_canvas` |

00 测得、01 要对照的数字：

| 指标 | 00 的值 | 01 的目标 |
| --- | --- | --- |
| `/[projectId]` First Load JS | 1368 KB gzip，4533 KB raw | 不超过 820 KB gzip |
| 最大的 client chunk | 3043 KB raw | 首屏加载的单个 chunk 不超过 800 KB raw |
| dynamic import | 0 处 | 不少于 4 处 |
| Biome 错误 | 1239，其中格式 314、导入排序 245 | 机械修复后的实测值，按规则锁定 |
| tsc 错误 | 0，但构建不校验类型 | 0，构建校验类型 |
| 端到端核心链路 | 0 条 | 7 条 |
| 首屏可交互、进入编辑、输入反馈 p95 | 358 ms、50 ms、16 ms | 同机同口径不超过各自基线的 1.25 倍 |
| 六个巨型文件的行数 | 3005、2978、1977、1676、1623、1122 | 格式化后的行数，只减不增 |

2026-09-21 补充调研的事实：

| 事实 | 怎么得到的 |
| --- | --- |
| `tsconfig.json` 的 `jsxImportSource` 是 `same-runtime/dist`，它的 jsx-runtime 第一行就引入 `bippy`；`src/app/layout.tsx` 从 unpkg 加载 `same-runtime/dist/index.global.js` | 读 `node_modules/same-runtime/dist/` 与 `layout.tsx` 第 43 至 46 行 |
| Biome 配置要求双引号，代码是单引号；三组格式化设置的改动量见 DESIGN.md | 在 src 的临时副本上运行 `biome format --write` 后用 `git diff --no-index --shortstat` 统计，仓库本身未改动 |
| 最大的 chunk 里有 xlsx、exceljs、recharts、CodeMirror、react-data-grid、pinyin-pro；第二大的里是 katex、highlight、micromark 与 react-grid-layout | 在 00 的构建产物里按库的特征字符串计数 |
| exceljs 的浏览器构建 925 KB，xlsx 861 KB | `node_modules` 里两个库的 dist 文件大小 |
| 仓库里没有 `next/dynamic` 或 `React.lazy` | 全仓搜索 |
| components 与 app 里有 10 个文件依赖 collaborationManager，2 处 `new EventSource`，4 处 `setInterval` | 全仓搜索，不含 `src/app/api` |
| `npm ls` 没有 peer 依赖问题，本地没有 `.npmrc` | 命令输出 |
| better-sqlite3、@prisma/driver-adapter-utils、@svgr/webpack 在代码与配置里没有引用；bun 只被两条脚本里的 bunx 用到 | 全仓搜索 |
| `package.json` 有 npm 11 的 `allowScripts` 清单 | 读文件 |

全部验收目前都是 Pending。

## Functional Acceptance

| ID | 场景 | 期待结果 | 实际结果 | 证据 |
| --- | --- | --- | --- | --- |
| F1 | 本地运行 `node scripts/gates/e2e-repeat.mjs 5`（5 次顺序的整套运行）；CI 连续运行 5 次 | 7 条链路全部通过，没有一次失败或重试；已知缺陷 B1、B2 各有一条预期失败的用例，A1 作为回归用例，都不计入 7 条 | 通过。本地 `e2e-repeat.mjs 5` 多轮 5/5 干净（2026-09-26 起 17 条用例）；CI 上 e2e-smoke 连续 5 次通过：[36292525391](https://github.com/guoxuedong2018/data-canvas/actions/runs/36292525391)（该次性能门禁失败）、[36325814290](https://github.com/guoxuedong2018/data-canvas/actions/runs/36325814290)、[36326364363](https://github.com/guoxuedong2018/data-canvas/actions/runs/36326364363) 的第 1 至 3 次运行。O1 偶发失败见下文，未计入 | e2e-smoke；5 次 CI 运行的链接 |
| F2 | 升级 react、react-dom 与类型包到 19，删除 `ignoreBuildErrors`；用全新的 `npm ci` 安装 | `npm ci` 不带 legacy-peer-deps 或 force；tsc 0 错误；`next build` 通过且执行了类型校验；升级之前建立的冒烟用例与视觉基线全部通过，没有更新任何基线 | 通过，2026-09-26：React 19.3.0，tsc 0 错误，`ignoreBuildErrors` 已删，构建校验类型；E2E 与视觉基线未改通过；CI 的 `npm ci` 不带 legacy-peer-deps 或 force | typecheck、production-build、e2e-smoke、visual-regression |
| F3 | 在限速下依次打开 Build、Review、Visualize，打开导入、导出、Python 编辑器，渲染一个 Markdown 字段 | 功能与改动前一致；每个加载过程都有与最终布局同尺寸的占位，没有白屏，布局位移分数为 0 | 通过，2026-09-26：`tests/e2e/loading.spec.ts` 在限速下逐个打开审阅、分析、Python 编辑器、AI 面板，占位先出现且填满容器，Markdown 渲染与 xlsx 导入正常，布局位移 0.000（3 位小数） | e2e-smoke 里的加载过程用例与截图 |

## Technical Acceptance

| ID | 场景 | 期待结果 | 实际结果 | 证据 |
| --- | --- | --- | --- | --- |
| T1 | 在机械修复提交的父提交上重跑 `biome check --write`；故意引入一个格式错误与一个 lint 错误后运行棘轮；用 `--update` 尝试上调基线 | 重放得到的树与该提交一致；棘轮非零退出并指出规则、文件与行号；上调被拒绝；`biome.json` 的检查范围含 src、server、scripts、tests | 通过，2026-09-26：格式化提交在父提交上重放得到相同的树；Biome 基线 620 个错误、36 条规则，新增错误与上调基线都会被拒绝 | biome-ratchet；重放记录为检查证据 |
| T2 | 给 `store.ts` 加一行后运行行数棘轮；新建一个 601 行的源文件后再运行 | 两次都非零退出，给出文件、基线行数与当前行数；六个文件的基线是格式化之后的行数 | 通过：20 个文件的行数基线；MarkdownWidget 从 2021 行降到 1244 行，拆出的文件都在 600 行以内 | size-ratchet |
| T3 | 在一个组件里新增对 collaborationManager 的依赖；新增一处 `new EventSource`；新增一处 `setInterval` | 三种情况都非零退出并给出文件与行号；基线里的 16 处旧违规不报错；从基线里删掉一条已修复的违规后通过 | 通过：14 处现存违规逐条入基线，新增违规非零退出 | arch-boundaries |
| T4 | 构建后运行包体预算；临时把 xlsx 改回静态引入后再运行 | 第一次通过并打印四项实测值；第二次因首屏 chunk 或 First Load JS 超限而非零退出，并列出超限 chunk 里最大的模块 | 通过，2026-09-26：首屏最大 chunk 293.6 KB，First Load 316.7 KB gzip（-77%），重型库都不在首屏，按需 chunk 上限 909.6 KB；把 xlsx 改回静态引入后非零退出并列出 xlsx | bundle-budget |
| T5 | 运行视觉回归与性能项目；改动一个视图的样式后再跑视觉回归 | 4 张截图在 darwin 与 linux 各有基线并通过；样式改动被检出并输出差异图；性能项目输出三项指标的 p95、节流口径下的首屏可交互、与 00 的对照和偏差说明；相对阈值与 2000 ms 的绝对阈值生效 | 通过：darwin 与 linux 视觉基线各 4 张；性能本机档案 167 / 34.2 / 16.1 ms、节流 1660 ms，CI 档案已录；CI 上节流绝对阈值只报告（用户决定） | visual-regression、perf-baseline |
| T6 | 开一个 PR；向 main 推送一次；让一条用例失败一次 | 两种触发都运行 CI，跑完全部门禁（DoveLoop 范围审查改为交付前在本机运行，见下文）；失败的那次上传了 Playwright 报告；`.gitignore` 不再忽略 /.github；`deploy-sae.yml` 已删除 | PR 触发已通过（见 F1 的运行链接），失败的运行上传了报告（[36292525391](https://github.com/guoxuedong2018/data-canvas/actions/runs/36292525391) 的 gate-reports）；main 推送的运行在 #8 合并后产生 | 人工验收：CI 运行记录的链接 |
| T7 | 运行 `vitest run` | 通过；用例覆盖不少于 8 个纯逻辑模块与 3 个组件；MSW 对 API v1 的处理器由 Zod 契约生成，响应不符合契约时用例失败 | 通过：13 个测试文件、71 条用例，覆盖 8 个纯逻辑模块与 3 个组件，MSW 处理器由 Zod 契约生成 | unit-tests |
| T8 | 运行底座检查；在构建产物里搜索 `bippy`；在任意子目录新建一个 package.json 并查看 git 状态 | 检查通过；搜索无结果；新文件出现在未跟踪列表里；README 列出的依赖已不在 package.json 里；`npm run lint` 运行的是 Biome | 通过：base-hygiene 8/8 | base-hygiene |
| T9 | 在 01 的交付 commit 上分别运行 progress 模式与默认模式；把某个指标的实测值改成 0 后再运行 | progress 模式通过并打印进度表；默认模式非零退出并列出未交付的子需求；出现 0 填充时两种模式都非零退出 | 通过：progress 模式通过；5 条夹具用例证明各失败规则会触发 | program-audit-progress |

| 验证 ID | 命令 | 映射 | 当前状态 |
| --- | --- | --- | --- |
| typecheck | `./node_modules/.bin/tsc --noEmit` | F2 | 已登记 |
| production-build | `npm run build` | F2 | 已登记 |
| unit-tests | `./node_modules/.bin/vitest run` | T7 | 已登记，2026-09-23 |
| e2e-smoke | `./node_modules/.bin/playwright test --project=smoke` | F1、F2、F3 | 已登记，2026-09-24 |
| visual-regression | `./node_modules/.bin/playwright test --project=visual` | F2、T5 | 已登记，2026-09-24；darwin 基线 4 张已录，linux 基线由 CI 生成 |
| perf-baseline | `node scripts/gates/perf-baseline.mjs` | T5 | 已登记，2026-09-24；2026-09-26 按需加载后重录本机基线，四项全部通过 |
| biome-ratchet | `node scripts/gates/biome-ratchet.mjs` | T1 | 已登记，2026-09-26；格式化后基线 620 个错误、36 条规则 |
| size-ratchet | `node scripts/gates/size-ratchet.mjs` | T2 | 已登记，2026-09-26；基线 20 个文件 |
| arch-boundaries | `node scripts/gates/arch-boundaries.mjs` | T3 | 已登记，2026-09-26；基线 14 处（10 个文件依赖 collaborationManager、4 处 setInterval） |
| bundle-budget | `node scripts/gates/bundle-budget.mjs` | T4 | 已登记，2026-09-24；2026-09-26 按需加载后 4 项全部通过，按需 chunk 上限 909.6 KB |
| base-hygiene | `node scripts/gates/base-hygiene.mjs` | T8 | 已登记，2026-09-23 |
| program-audit-progress | `node scripts/gates/phase2-program-audit.mjs --progress` | T9 | 已登记，2026-09-24；5 条夹具用例证明各失败规则会触发 |

## Experience Acceptance

| ID | 场景 | 期待结果 | 实际结果 | 证据 |
| --- | --- | --- | --- | --- |
| E1 | 在本机从干净状态运行一次 `npm run gates` 并计时；再让两个不同的门禁各失败一次 | 总时长不超过 10 分钟；汇总表逐项列出结果与耗时；每条失败都给出门禁名、规则、文件、行号与单跑命令 | 通过：本机完整运行 2 分 05 秒；失败样例见“统一入口与 CI”一节（性能门禁与类型检查各一次） | 人工验收：计时与输出样例 |

## Review Notes

- **批准范围。** 2026-09-23 用户批准本需求，需求转为 ready。README 的“需要显式批准的事项”列了 7 条：新增与移除依赖、React 19、`.github` 的改动与删除 `deploy-sae.yml`、`next.config.js`、`src/**` 进入范围、总需求指标口径。批准需求即视为批准这些；不同意的条目会从合同里拿掉。
- **开工顺序。** 01 依赖 00 delivered，这是 DoveLoop 的依赖门。另外要等 PR #5 合并：它与 01 改同两个页面文件，而且 01 的一次性格式化只能在没有其他未合并分支的时候做。Google 登录与鉴权加固两条需求建议排在格式化合并之后开工，否则它们的分支会与格式化冲突。
- **与 00 验证计划的差异。** `unit-tests` 映射到新增的 T7；新增 `base-hygiene` 与 `program-audit-progress`；`phase2-program-audit` 由 01 实现并登记，但只在总需求交付时才要求通过。00 的包是已交付的快照，不回改。
- **合同相对 2026-09-14 草稿的变化。** goal 缩短为两句；验收从 9 条变为 13 条：T3 改为基线加棘轮，T4 分成首屏与按需加载两层，T5 加入节流口径与按平台的视觉基线，CI 从 T5 拆为 T6，新增 T7 单元测试底座、T8 底座清理、T9 聚合审计；scope 去掉了两个并不存在的 index.ts，加入本包目录、`src/**`、`tsconfig.json`、`eslint.config.mjs`、`.git-blame-ignore-revs`、`deploy-sae.yml`、`docs/TESTING.md`，取消了对 `store.ts` 与 `collaborationManager.ts` 的排除（只允许机械格式化）。
- **调研中发现的安全问题。** 根布局从 unpkg 加载不锁版本的第三方脚本，运行在存放登录令牌的来源里。它从项目初始就在，01 的第 1 步就删除它。如果想更早处理，可以单独提一个只删这一行的小改动。
- **实现中补充的事实（2026-09-23）。**
  - npm 不会为只作为 peer 被安装的包解析 optionalDependencies。vite 是 vitest 的 peer，所以 vite 整棵子树里的平台二进制都没有进 lockfile：先是 rolldown 拿不到本机绑定，vitest 启动失败，当时把 `rolldown` 显式写入 devDependencies 绕过。2026-09-26 第一次 CI 运行又报 lightningcss 的 11 个平台包缺失：CI 的 npm 11.19.0 比本机的 11.5.1 严格，`npm ci` 直接拒绝。根因是同一个，所以改为把 vitest 的 peer `vite`（^8.3.0）显式写入 devDependencies，并去掉 `rolldown`。lockfile 只多了 11 个 lightningcss 平台包，没有任何版本变化，rolldown 的 15 个绑定仍在；用 npm 11.19.0 运行 `npm ci --dry-run` 通过。lockfile 的改动此后都用 CI 同版本的 npm 做。
  - vitest 5 要求 `@types/node` 22 以上，而仓库钉在 20；因为不允许用 legacy-peer-deps，把 `@types/node` 升到 ^24，与实际运行的 Node v24.6.0 对齐。类型检查仍为 0 错误。
  - 一次从零重建 lockfile 的尝试会把 180 个包抬版本（Next 16.0.10 → 16.3.6、recharts 3.5.0 → 3.10.1 等），并引入 3 个 recharts 类型错误，也会让 00 的基线失效。已恢复到已提交的 lockfile 再叠加测试依赖，现在相对已提交的依赖树零漂移。以后只在有明确理由时才重建 lockfile。
  - 第二处可访问性缺口：登录对话框的邮箱与密码输入框没有可访问名称（`<label>` 没有 `htmlFor`），端到端用例只能用占位符定位。同样不为测试加 `data-testid`，留给负责该组件的子需求。
  - 发现一处可访问性缺口：`NumberWidget` 的编辑、保存、取消三个按钮只有图标，没有可访问名称，测试只能按位置取。按 DESIGN 的约定不为测试加 `data-testid`，这一条留给负责该组件的子需求。
- **端到端冒烟的实现记录（2026-09-24）。**
  - 7 条核心链路共 10 条用例全部通过，另有 5 条缺陷相关用例；本地用 `node scripts/gates/e2e-repeat.mjs 5` 连续跑 5 次全部干净，每次约 31 秒，不开重试。
  - “连续 5 次”按 5 次顺序的整套运行执行，不用 `--repeat-each`：后者把同一用例的多个副本放到并行 worker 上，副本之间会争同一行数据与同一单元格锁，这种碰撞在真实运行里不存在。
  - 种子为每条链路建一个独立项目（edit、import、review、viz、collab、defects），并行 worker 互不干扰；头像改为内联 SVG，截图与可访问名称不再依赖外网。
  - **新发现的产品缺陷 B1**：1440×900 下右上角的“支持/客服”按钮压住“分析”标签，指针点击被它拦截，用户点不到“分析”。核心链路改用键盘切换视图（不受影响），B1 用预期失败的用例钉住。
  - **新发现的产品缺陷 B2**：图表配置面板里改完字段后 300 毫秒内点“完成”，改动被丢弃。核心链路等改动出现在卡片上再点“完成”，B2 用预期失败的用例钉住。
  - **00 记录的 A1（连续编辑卡死）用真实浏览器输入无法复现**：当前构建与 01 清理脚手架之前的构建（commit 2c2da71，含 bippy 与 unpkg 脚本，已确认脚本实际加载）在 300×60 项目上连续 5 轮都正常响应。A1 很可能是 00 自研 CDP 采集脚本的产物。它因此不作为预期失败，而是作为回归用例保留：一旦重现，门禁直接失败。
  - 为让用例按可访问名称定位，给 6 个只有图标的按钮加了 `aria-label`（账号菜单、两个新建项目按钮、审阅视图的上一条/下一条、NumberWidget 的编辑/保存/取消），只加属性、不改行为。这超出了批准时列出的 `src/**` 四类改动，作为第 9 项请用户确认。NumberWidget 的可访问性缺口因此关闭；登录对话框输入框没有可访问名称的缺口仍在，用例用占位符定位。
- **视觉基线的运行顺序。** 端到端的“新建项目”链路会在侧边栏里留下项目，所以视觉回归必须在冒烟之前、对刚种好的数据运行；`npm run gates` 按这个顺序执行，CI 同样。演示项目不被任何链路修改，头像区域打遮罩。
- **三个棘轮门禁（2026-09-24）。** `biome-ratchet`、`size-ratchet`、`arch-boundaries` 已实现，并用临时基线证明：新增一处违规、文件变长、新 lint 错误都会非零退出并指出规则与具体文件，`--update` 拒绝上调基线。正式基线在格式化提交之后用 `--init` 记录，因为格式化会改变行数与格式错误数。当前实测：分层边界 16 处（与调研一致），Biome 1251 个错误（比 00 多 12 个，来自新加入检查范围的 tests 与 scripts）。不再引入 dependency-cruiser：TypeScript 编译器 API 一个工具就能同时检查引用与全局调用。
- **性能门禁与按需加载前的基线（2026-09-24）。**
  - 协议照搬 00：同一份 300×60 数据（种子数据逐值复现 00 的生成器，mulberry32 种子 20260915）、1440×900、2 次预热加 12 次采样、每次采样新开标签页、首屏冷缓存、nearest-rank p95。浏览器换成 Playwright 自带的 Chromium，不再依赖本机安装的 Chrome，CI 上也能运行。
  - 节流口径：CPU 4 倍降速，网络 9 Mbps 下行、1.5 Mbps 上行、165 ms 延迟（DevTools "Fast 4G" 的实际参数），数值写在脚本里，不依赖预设名称。
  - 本机（Apple M4，Node 24）基线，3 次运行的 p95 中位数：首屏可交互 362 ms（00：358）、打开编辑器 34.1 ms（00：50.3）、输入回显 15.9 ms（00：16.3）、节流首屏可交互 3234 ms；3 次之间的离散度 6%、9%、3%、1%。前三项与 00 同量级；打开编辑器比 00 快，差别来自浏览器版本与驱动方式（00 用系统 Chrome 加自研 CDP 脚本），所以相对阈值只和同一机器档案下录的基线比较，不和 00 的绝对值比较。
  - 12 个样本的 nearest-rank p95 就是最慢的那一个，单次运行波动大：打开编辑器两次单跑分别是 33.9 ms 与 40.9 ms。所以基线取多次运行的中位数（本机 3 次、CI 5 次），离散度超过 25% 的指标在该档案下只报告不拦截；这一规则已用临时基线验证，`REPORT` 与 `FAIL` 各自按预期出现。
  - 节流首屏 3229 ms，超过 2000 ms 的绝对阈值，这是按需加载要解决的问题，所以 perf-baseline 在第 8 步之前是红的。第 8 步完成后重录基线，并在这里写明前后对比。
  - 阈值已验证两个方向：用录好的基线复跑通过；把基线里打开编辑器的值临时改成 10 ms 后复跑，报出 `p95 26.9 ms > 12.5 ms` 并非零退出。
  - 一次完整运行约 1 分 45 秒。基线按机器档案分别记录在 `.doveloop/baselines/perf.json`：本机档案含平台、CPU 型号与核数、内存、Node 主版本；CI 档案不含 CPU 型号与内存，因为 GitHub 分配的机器型号会变。CI 的基线由手动触发的 `record_baselines` 运行录制（5 次），下载审阅后提交。
- **统一入口与 CI（2026-09-24）。**
  - `npm run gates` 本机从干净状态完整运行一次 2 分 23 秒（性能 1 分 44 秒、冒烟 19 秒、构建 9 秒），远低于 10 分钟。当时 4 个门禁尚未登记（三个棘轮等格式化提交后录基线，bundle-budget 等按需加载），记为失败；性能门禁因节流首屏超限失败。两个不同门禁的失败样例：性能门禁打印指标表与 `FAIL throttledBuildFirstInteractive: p95 3201.9 ms > 2000 ms`；临时加入一处类型错误后，typecheck 打印 `src/lib/__gate_probe.ts(1,14): error TS2322`。两者都附完整日志路径与单跑命令。
  - 入口的命令一律取自 `.doveloop/verifications.json`，入口本身只决定顺序，两处不会不一致。生产构建必须用门禁环境做：客户端包在构建期内联 WebSocket 端口，普通 `npm run build` 的产物连不上 3101。所以入口用 `serve.mjs build` 构建一次，再以 `--reuse-build` 起服务；Playwright 的 `reuseExistingServer` 改为始终复用，CI 里也不会重复构建。
  - 在本机试跑 `doveloop review --ci` 时，CLI 会把被审查的 FRS 在本地从 executing 改为 reviewing。已用 git 恢复。在 CI 里这只影响一次性的检出目录；本地不要对执行中的需求运行它。
  - ci.yml 与删除 deploy-sae.yml 已完成。T6 的证据（PR 与 main 各一次运行、一次失败上传报告）要等分支推送，推送需要用户授权。
- **包体预算（2026-09-24）。**
  - 按需加载之前的实测：`/[projectId]` 首屏最大 chunk 3043.6 KB（00：3043 KB）；First Load JS gzip 1364.5 KB（00：1367.9 KB，差值来自第 1 步清掉的脚手架）；7 个切分点的重型库全部在首屏里，合计 2680 KB（exceljs 909、Markdown 栈 548、代码编辑器 454、xlsx 303、recharts 220、pinyin-pro 211、react-grid-layout 36）。
  - 第 3 项检查原定为“源码里的 dynamic import 不少于 4 处”。实测时源码里已有 54 处，全是按需取 `notify` 这类小模块，没有一处拆出重型库，这一项永远通过，起不到作用。所以改为按切分点检查：DESIGN 第 8 节表里的重型库不能出现在 `/[projectId]` 的首屏里。仍是四项检查，意图不变，只是换成能失败的口径。
  - 模块归属用 source map。Turbopack 的生产 chunk 只有数字模块 id，没有路径；`next.config.js` 只在门禁环境变量 `GATES_BUNDLE_SOURCEMAPS=1` 下打开 `productionBrowserSourceMaps`，部署构建不产出 source map。尺寸统计扣除 source map 注释那一行，与 00 的口径一致。解析用脚本内置的 VLQ 解码，不新增依赖。
- **合并 PR #5 之后门禁发现的问题（2026-09-26）。**
  - **B3，新的产品缺陷，归 02**：文本编辑器把每次按键都记成乐观更新，按 Esc 取消时不撤销；取消后 5 秒内只要行数据刷新一次（保存别的单元格就会触发），取消掉的内容就会重新显示在单元格里，但并没有保存，页面与服务端、与其他用户看到的都不一致。用例先输入再取消，再保存另一个单元格，稳定复现；对照组不输入，原值不变。用 `test.fail` 钉住。02 会重写乐观更新层。
  - 这次暴露 B3 的是一处用例隔离错误：B2 与小项目 A1 用例共用 defects 项目并行运行，B2 新建图表触发项目重载，恰好落在 A1 取消编辑之后。共用 defects 项目的用例现在编在一组里按顺序运行。小项目 A1 改为在未被编辑过的单元格上检查页面是否响应，是否重现取消的内容由 B3 负责。
  - **PR #5 引入的回归，已修复待合并**：加入项目前要先换取项目令牌，等待期间锁请求被直接丢弃。用户在这段时间打开编辑器，5 秒后锁请求超时，编辑器被当作“他人正在编辑”而关闭，输入丢失。把令牌响应延迟 1.5 秒可以稳定复现。修复在独立分支 `fix/realtime-lock-during-join`（从 main 拉出，只改 collaborationManager 与 CHANGELOG），不进 01 的范围。
  - **O1，未查明的偶发失败**：编辑链路约每 20 次完整运行失败 1 次（合并后约 40 次中 2 次），单独连跑 30 次全部通过，加了时间线记录后 15 次也未复现。trace 显示编辑器在打开后约 50 毫秒内、按 Enter 之前关闭，没有保存。已排除：锁请求被丢弃（修复后仍出现）、join 晚到、SSE 连接、`recordOptimisticUpdate`、加载状态切换。只在并行负载下出现，怀疑是项目刚加载完时某次行数据替换让表格关闭了编辑器。F1 的“连续 5 次干净”仍能达到。不用重试掩盖，保留为开放项，02 重写数据加载时一并确认。
- **格式化与棘轮基线（2026-09-26）。**
  - 一次性格式化按设计单独成 PR（#7，叠在锁修复 #6 之上）：`biome.json` 对齐（单引号、120 列、扩大 include、遵守 .gitignore），机械提交由 `biome check --write src` 运行两次产生。Biome 1.9 对两处链式调用要第二遍才稳定，第三遍不再变化；在父提交上重跑同样两条命令得到完全相同的树。296 个文件，+16037 / −15936 行，除格式外只有安全修复（import 排序、`Number.parseInt`、`Number.NEGATIVE_INFINITY`、去掉可推断的类型注解），没有 `isNaN` 改写，副作用 import 顺序未变。
  - phase2 分支合并了格式化分支，3 个与本分支改动冲突的文件保留本分支版本，再对本分支自有的文件（tests、门禁脚本、种子、配置、同目录的单元测试）与这 3 个文件跑同一条命令。两个机械提交都写入 `.git-blame-ignore-revs`。格式化后门禁：类型检查、单元测试、构建、视觉回归（4/4 像素一致）、冒烟（17/17）全部通过。
  - 棘轮基线在格式化之后用 `--init` 录入：Biome 620 个错误、36 条规则（格式化前 1251 个，差值全是格式错误）；行数棘轮 20 个文件；分层边界 14 处，比调研时少 2 处 `new EventSource`，它们随 PR #5 移进了 `src/lib/projectEvents.ts`。
- **React 19（2026-09-26）。**
  - 升级到 react 19.3.0、react-dom 19.3.0、@types/react 19.3.0、@types/react-dom 19.3.0。改 package.json 的四个范围后 `npm install --prefer-dedupe`，在已提交的 lockfile 上叠加，不重建。npm 会重新解析所有以 React 为 peer 的包，所以另有 7 个版本变化：scheduler 0.23.2 → 0.28.0（react-dom 19 需要），@floating-ui/core、dom、react-dom、utils 小版本上升（1.7 → 1.8），react-draggable 4.5.0 → 4.7.2，@radix-ui/react-primitive 去重到 2.1.3；另外去掉 34 份嵌套的 Radix 重复副本。直接 `npm install react@^19` 会多出 14 个 Radix 与 react-remove-scroll 的升级，所以没有用那种方式。
  - @types/react 19 下只有 1 个类型错误：`<img>` 的 `src` 类型加入了 Blob，而 Markdown 的 URL 清洗函数只收字符串。改为只把字符串交给它；Markdown 只会产生字符串，行为不变。
  - 类型错误清零后删除了 `ignoreBuildErrors`，生产构建从此校验类型。
  - 升级后：类型检查、单元测试、构建、视觉回归（4/4，基线未改）、冒烟（17/17）全部通过；性能三项 p95 为 382.6 / 32.6 / 16 ms，都在基线的 1.25 倍以内。首屏可交互中位数比 React 18 时慢约 10%（333 → 369 ms）。ADR-5 指出 App Router 本来就用 Next 自带的 React 19 渲染，所以更可能的原因是 PR #5 在页面加载时新增的两次项目令牌请求。按需加载之后重录基线时一并确认。
- **按需加载与占位（2026-09-26）。**
  - 切分点：审阅与分析两个视图用 `next/dynamic` 加载，带同尺寸骨架，鼠标悬停或键盘聚焦视图标签时预取（`src/components/views/`）；xlsx 在第一次读取表格文件时加载，exceljs 在导出 Excel 时加载；Python 编辑器（CodeMirror）与 AI 面板（react-markdown、highlight.js、pinyin-pro）在第一次打开时加载，占位填满原容器（`src/components/python/lazyEditors.tsx`）；Markdown 渲染管线从 MarkdownWidget 拆出，第一次渲染 Markdown 块时加载，加载前用块的源文本占位。MarkdownWidget 从 2021 行降到 1244 行，拆出的 `MarkdownBlockRenderer.tsx`（553 行）与 `markdownMarks.ts`（270 行，标记定位，只依赖类型）都在 600 行以内，行数基线已下调。
  - 与设计的差异：分享页只处理了 Markdown 栈（随 MarkdownWidget 的拆分一起生效），react-grid-layout 仍是静态引入。它是分享页的主体内容，约 15 KB gzip，按需加载只会让同样的字节排在占位之后。
  - 结果：`/[projectId]` 的 First Load JS 从 1364.5 KB 降到 316.7 KB gzip（-77%，目标 820 KB）；首屏最大 chunk 从 3043.6 KB 降到 293.6 KB（Next 与 React 运行时）；7 个切分点的重型库都不在首屏。其他路由在 126 到 321 KB 之间。按需 chunk 上限录为 909.6 KB（exceljs）。
  - T4 的反向验证：临时把 xlsx 改回静态引入，包体预算非零退出，“重型库在首屏”一项列出 xlsx 402.2 KB；而首屏 chunk（651.6 KB）与 First Load（461.1 KB）都仍在限额内。这说明改用第 3 项检查是对的，原来的两项和“dynamic import 数量”都发现不了这种回退。
  - 性能（按需加载后重录，3 次中位数）：首屏可交互 p95 167 ms（之前 362 ms，00 为 358 ms），打开编辑器 34.2 ms，输入回显 16.1 ms，节流首屏 1660 ms（之前 3234 ms，低于 2000 ms 的绝对阈值）。打开编辑器 3 次之间离散度 37%，按规则在本机档案下只报告不拦截。完整门禁 12 项全部通过，耗时 2 分 05 秒。
  - F3 的用例是 `tests/e2e/loading.spec.ts`：在 4 倍 CPU 与 Fast 4G 下，并把之后请求的 chunk 统一延迟 800 毫秒，逐个打开审阅、分析、Python 编辑器、AI 面板。每个都先出现占位（宽度等于容器内容宽度，截图附在报告里），再出现内容；审阅视图里的 Markdown 字段渲染出加粗；导入 xlsx 能看到预览。布局位移按 Lighthouse 与 web-vitals 的 3 位小数精度判定为 0.000。实测的 0.00016 来自 CodeMirror 挂载后重新测量行高、移动自己的行号，0.000003 来自审阅画布重新测量宽度。两者都是内容内部的调整，改动前同样存在，只是当时发生在点击后 500 毫秒内，按定义不计入。占位尺寸不对时，分数通常在 0.01 以上。
  - 种子：演示项目的 Markdown 字段组件类型从 `markdown` 改为 `markdown-editor`，与应用新建 Markdown 字段时的默认值一致，否则没有任何种子项目会走到 Markdown 渲染器。该卡片在视口之外，视觉基线未变（4/4 通过）。
- **CI 的首次运行（2026-09-27）。**
  - 第一次运行在 `npm ci` 失败：CI 的 npm 11.19.0 比本机严格，见上文 vite 一条。
  - 用 `record-baselines` 标签录制：Linux 视觉基线 4 张，审阅后提交（内容与 darwin 一致，中文字体正常）；CI 性能档案 `ci-linux-x64-2c-node24`（5 次中位数）p95 为 582.7 / 39.8 / 15.4 ms，节流首屏 2320.8 ms。三项的离散度为 31%、28%、107%，按规则只报告。
  - 正式门禁运行：12 项中 11 项通过，总耗时约 5 分钟。性能门禁因节流首屏 2373 ms 超过 2000 ms 失败。用户决定 CI 上的绝对阈值只报告，只在基准机上拦截（见 DESIGN 第 7 节），已写进 perf.json。
  - DoveLoop 范围审查在 CI 上跑不起来：`@doveloop/cli@0.4.1` 没有发布到 npm（registry.npmjs.org 与 npmmirror 都返回 404），本机的 CLI 是单独安装的。用户决定先从 CI 去掉这一步，交付前在本机运行；T6 的合同表述随之修改，等 CLI 有了公开的安装方式再加回 CI。
- **交付前的本机范围审查（2026-09-27）。** 声明交付 00 与 01，以 main 与 d18b161 的分叉点为基准运行 `doveloop review`。只报出 19 条 `scope.out_of_bounds`，全部是另外三个需求包里的方案文档：总需求 6 个、02 数据层 6 个、Google 登录 7 个，不含代码。00 与 01 的改动全部在范围内。这三个包无法一起声明：总需求与 Google 登录仍是草稿，02 要等 01 交付。用户征询处理方式后，于 2026-09-28 同意 Claude 的建议：记为已知例外，照常交付并合并 #8。理由：批准草稿是实质的产品决定，不应为了让一项检查通过而做；总需求的包必须留在仓库里，00 的审计要用它。这三个需求的状态不变，它们自己的交付审查会覆盖各自的包。
- **交付（2026-09-30）。** #9 与 #8 以 merge commit 合并进 main（`68f9b5e`、`6e606a8`），00 与 01 的证据提交都在 main 上。main 推送触发的 CI（run 36654757012）12 项门禁全部通过，补齐了 T6。用户在 DoveLoop Studio 记录人工审核通过；`doveloop_complete_feature` 以交付 commit d18b161 交付：交付门禁没有缺失、失败或过期的证据，01 在云端转为 delivered，本地状态同步。
  - 本包文档没有推送到云端。`doveloop_push_feature_documents` 只能在一次调用里逐字发出整包全文，并整包替换云端文档；本包五份必需文档约 77 KB，一次调用可能发不完，云端会留下被截断的文档。与 00 的记录相同，文档以 Git 里的本包为准；DoveLoop 提供从磁盘推送的方式后再补推。
- **留给后续需求的事。**- **留给后续需求的事。** 客户端同时带 xlsx 与 exceljs 两个表格库，合计约 1.8 MB，01 只把它们改成按需加载，是否合并为一个库留给 02 评估。`server/**` 的 Biome 错误只计数不修复，由 03 清理。
- **00 的设计审计会在 01 开工后变红，这是预期的。** `phase2-design-audit` 里有一条“基线 commit 之后产品代码没有变化”，它看守的是 00 自己的约束（产品代码零改动）。01 第一步就改了 `src/app/layout.tsx` 与四个配置文件，这条检查随之报错，说明 00 的工程基线已经是历史值。`phase2-design-audit` 不在 01 的验证清单里，00 的证据绑定在 c331b82，那里它是 80/80；新的性能与包体基线由 01 的 perf-baseline 与 bundle-budget 重新采集。
- **验证计划的刷新。** 01 的合同把验证 ID 从 22 个增加到 24 个（新增 base-hygiene 与 program-audit-progress），并改了 unit-tests 等的映射。00 的 `verification-plan.md`、`frs-export.json` 与 `.doveloop/verifications.proposal.json` 仍是 2026-09-20 的快照，与新合同不一致；它们是 00 交付时的快照，不在交付后原地改写，由 01 在自己的交付提交里一次性刷新，设计审计的交叉检查因此继续成立。这三个文件已加入 01 的 scope。
- **云端同步。** 合同在 2026-09-21 建立，2026-09-23 随批准更新为 ready 并补入上面三个文件，本地 FRS.json 与云端逐字段一致。6 份文档合计约 60 KB，云端推送每次整包替换且要求一次调用逐字发出，所以与 00 一样：实现期间只维护 Git 里的版本，交付时把最终版本推送一次。审阅需求内容请直接看仓库里的本包。
