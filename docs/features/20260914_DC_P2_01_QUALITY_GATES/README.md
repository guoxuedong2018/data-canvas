# 底座与门禁：测试安全网、CI、棘轮、React 19 与代码切分

> Status: ready，2026-09-23 用户批准
> Feature Key: `DC_P2_01_QUALITY_GATES`
> Parent: `DATA_CANVAS_PHASE2_FRONTEND_REFACTOR` · Milestone: M0 · 设计与门禁 · 依赖 `DC_P2_00_DESIGN_BASELINE`
> 现状调研：2026-09-21，产品代码 commit 012802a · 执行者: Claude

## Problem

02 到 07 要拆 6 个巨型文件、换数据层、换实时协议、接入 agent。现在做这些事没有任何保护：

1. **没有测试。** 仓库里没有一条验证正确性的测试，只有压测脚本。拆 3000 行的 `CanvasView.tsx` 和 `store.ts` 只能靠手点。
2. **门禁全部失效。** `npm run lint` 调用的 `next lint` 在 Next.js 16 里已经移除，脚本跑不起来；`next.config.js` 的 `ignoreBuildErrors` 让构建不校验类型；Biome 有 1239 个错误没人看，而且它的配置要求双引号，代码用的是单引号，所以 317 个文件里有 314 个算格式错误；没有 CI，`governance.json` 却把权威门禁设为 ci；仓库里唯一的工作流是已经失效的部署脚本。
3. **运行时底座不一致，还带着脚手架残留。** 生产页面实际运行在 Next.js 自带的 React 19 上，安装的却是 React 18 的包与类型。`tsconfig.json` 的 JSX 运行时指向 same.new 脚手架留下的 `same-runtime`，它把 `bippy` 打进每个页面；根布局还从 unpkg 加载一段不锁版本的第三方脚本，而登录令牌就存在同一来源的 localStorage 里。
4. **首屏包体过大。** `/[projectId]` 的 First Load JS 是 1368 KB（gzip），最大的 chunk 3043 KB。xlsx、exceljs、CodeMirror、recharts、Markdown 渲染栈全部打在首屏里，仓库里没有一处 dynamic import。

## Goal

建立后续所有子需求依赖的测试安全网与门禁，并完成三项底座变更：清除脚手架残留与失效的 lint 配置，升级 React 19，按视图懒加载。

## Non-Goals

- 不拆分巨型文件，不改数据层与实时协议，那是 02 与 03 的事。01 只给它们上棘轮。
- 不修复需要人工判断的 Biome 存量错误，例如 `noExplicitAny`。只做机械的自动修复，然后锁住计数。
- 不修产品缺陷。已知缺陷用预期失败的用例钉住，修复后去掉标记即可。
- 不恢复部署流水线。CI 只做门禁，不做部署。
- 不设覆盖率门槛。首批用例是特征测试，覆盖率只报告，阈值等 02 之后再定。
- 不改 `server/**`、Prisma schema 与迁移、`.env*`。
- 不升级 Biome 大版本，保持 1.9.4，错误计数才能与 00 的基线对照。

## Deliverables

| # | 产出 | 位置 | 验收项 |
| --- | --- | --- | --- |
| 1 | 底座清理：去掉 same-runtime 与 unpkg 脚本，删除失效的 lint 脚本、ESLint 配置与未被引用的开发依赖，收窄 .gitignore | `tsconfig.json`、`src/app/layout.tsx`、`next.config.js`、`package.json`、`eslint.config.mjs`、`.gitignore`、`scripts/gates/base-hygiene.mjs` | T8 |
| 2 | Biome 配置对齐代码风格，一次性机械修复，按规则计数的棘轮 | `biome.json`、`src/**`、`scripts/gates/biome-ratchet.mjs`、`.doveloop/baselines/biome.json`、`.git-blame-ignore-revs` | T1 |
| 3 | 单元与组件测试底座，首批特征测试 | `vitest.config.ts`、`tests/setup/**`、`tests/msw/**`、`src/**/*.test.ts(x)` | T7 |
| 4 | 种子数据、服务编排、7 条核心链路的端到端冒烟、已知缺陷的预期失败用例 | `prisma/seed.ts`、`playwright.config.ts`、`tests/e2e/**`、`scripts/gates/serve.mjs` | F1 |
| 5 | 视觉回归基线：登录页与三视图，本地与 CI 各一套 | `tests/visual/**` | T5 |
| 6 | React 19 升级，构建恢复类型校验 | `package.json`、`package-lock.json`、`next.config.js`、`src/**` 里的类型修正 | F2 |
| 7 | 性能项目：按 00 的口径重采，增加节流口径 | `scripts/gates/perf-baseline.mjs`、`.doveloop/baselines/perf.json` | T5 |
| 8 | 按需加载与占位 | 两个页面入口与 6 处调用点，见 DESIGN.md | F3 |
| 9 | 包体预算 | `scripts/gates/bundle-budget.mjs`、`.doveloop/baselines/bundle.json` | T4 |
| 10 | 行数棘轮与分层边界棘轮 | `scripts/gates/size-ratchet.mjs`、`scripts/gates/arch-boundaries.mjs`、`.doveloop/baselines/size.json`、`.doveloop/baselines/boundaries.json` | T2、T3 |
| 11 | 总需求的聚合审计脚本 | `scripts/gates/phase2-program-audit.mjs` | T9 |
| 12 | 一条命令的门禁入口 | `scripts/gates/run-all.mjs`、`package.json` 的 `gates` 脚本、`docs/TESTING.md` | E1 |
| 13 | CI 工作流，删除失效的部署工作流 | `.github/workflows/ci.yml`、`.github/workflows/deploy-sae.yml`、`.gitignore` | T6 |
| 14 | 验证登记 | `.doveloop/verifications.json` | 全部 |

## 需要显式批准的事项

按项目宪法，下面几类改动要用户显式批准。批准本需求即视为一并批准；不同意的条目请指出，我会从合同里拿掉。

1. **新增开发依赖：** vitest、@vitest/coverage-v8、jsdom、@testing-library/react、@testing-library/jest-dom、@testing-library/user-event、msw、@playwright/test、dependency-cruiser。
2. **升级：** react、react-dom、@types/react、@types/react-dom 到 19。
3. **移除依赖：** same-runtime；eslint、eslint-config-next、@eslint/eslintrc；bun（只被两条脚本里的 bunx 用到）；没有任何引用的 better-sqlite3、@types/better-sqlite3、@prisma/driver-adapter-utils、@svgr/webpack。
4. **`.github`：** 解除 .gitignore 对 /.github 的忽略，新增 `ci.yml`；**删除 `deploy-sae.yml`**。它在 GitHub 上已被手动停用，引用的两个 Dockerfile 也已不在仓库里，重新启用会直接失败。ADR-4 原先写的是不动它，所以删除需要你点头。
5. **`next.config.js`：** 移除 `ignoreBuildErrors`，删除 same-app 的开发来源与 same-assets 的图片域名。
6. **`src/**` 进入范围，但只允许四类改动：** Biome 的机械修复、React 19 的类型修正、按需加载与占位、同目录的测试文件。不改业务逻辑。`store.ts` 与 `collaborationManager.ts` 在 01 里只允许机械格式化。
7. **总需求指标口径：** `largest_client_chunk_kb` 改为只统计首屏加载的 chunk。原因见 DESIGN.md：exceljs 单个文件就有 925 KB，按需加载的 chunk 不可能压到 800 KB 以下，除非换库。
8. **范围补充（2026-09-23 追加）：** 01 的合同变了之后，00 的 `verification-plan.md`、`frs-export.json` 与 `.doveloop/verifications.proposal.json` 里记的还是旧的验证 ID 与映射。它们是全程序的验证计划，由 01 在交付时刷新，所以这三个文件进了 01 的 scope。这一条不在你批准时的清单里，单独说明。
9. **图标按钮的可访问名称（2026-09-24 追加）：** 给 6 个只有图标的按钮加 `aria-label`，只加属性不改行为，让端到端用例按可访问名称定位，同时补上真实的可访问性缺口。它不属于上面第 6 条的四类改动，单独说明。2026-09-24 用户确认。

## Readiness Checklist

- [x] FRS.json 的 scope.include 列出允许修改的边界，包含本包目录。
- [x] DESIGN.md 覆盖复用分析、方案、范围、接口、执行顺序、风险与决策。
- [x] FLOW.md 覆盖执行流程、门禁运行流程与失败路径。
- [x] STATE.md 覆盖需求状态与基线文件的生命周期。
- [x] ACCEPTANCE.md 逐条列出验收场景，全部为 Pending。
- [x] PROTOTYPE.html 展示三个视图的加载占位与门禁命令的输出。
- [x] 用户批准本需求与上一节的事项：2026-09-23。第 8 条是批准之后追加的，需要你确认。
- [ ] 00 已 delivered。用户已在 2026-09-23 人审批准，本地记录了 reviewApprovedAt 与交付 commit；云端还需要你在 DoveLoop Studio 里记录一次人审批准，DoveLoop 没有提供给 agent 的接口。这是依赖门：在那之前 01 可以停在 ready，不能进入 executing。
- [ ] PR #5 已合并。它与 01 都要改 `src/app/page.tsx` 和 `src/app/[projectId]/page.tsx`，而且 01 的一次性格式化会改到几乎所有源文件，必须在没有其他未合并分支的时候做。

## File Navigation

| File | Purpose |
| --- | --- |
| FRS.json | 机器可读的合同，与云端逐字段一致 |
| README.md | 问题、目标、非目标、产出清单、需要批准的事项、就绪检查 |
| DESIGN.md | 复用分析、各工作包的方案与实测依据、范围、接口、执行顺序、风险、决策 |
| FLOW.md | 执行流程、门禁运行流程、失败路径 |
| STATE.md | 需求状态、基线文件的生命周期 |
| ACCEPTANCE.md | 验收场景、验证 ID 映射、评审记录 |
| PROTOTYPE.html | 加载占位与门禁输出的原型 |
