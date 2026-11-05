# data-canvas

以下规则优先于本文件后面的 BuilderHarness 段落。

## 改动的边界

- 界面在 `src/**`，协作与实时在 `server/**`，持久化在 `prisma/**`，运维自动化在 `scripts/**` 与部署配置。先复用现有模式，再考虑新抽象或新依赖。
- 以下改动先说明理由并取得用户明确同意：Prisma 迁移、认证与授权、WebSocket 协议、新增或升级依赖、部署配置。
- 不提交密钥或凭据。

## 设计与交付

- 非平凡改动先在 `docs/features/YYYYMMDD_KEY/` 写设计（README、DESIGN、FLOW、STATE、ACCEPTANCE），用户确认后再实现；小而明确的改动直接做。已有包里的 FRS.json 保留为目标、范围与验收的结构化记录，不再有工具读取，也不再维护状态与证据字段。
- 重要的取舍记在对应功能包的 DESIGN.md 或 decisions.md：背景、备选、代价、何时重新评估。
- 验证用 `npm run gates`（开发中可用 `--only` 先跑相关门禁），说明见 `docs/TESTING.md`；基线只能往好的方向改。CI 是权威门禁。
- 交付是开 PR 到 main，用户审阅并合并。
- 代码约定见 `.github/copilot-instructions.md`（写于 Next.js 15 时期，与代码不符时以代码为准）。

## BuilderHarness

只用于需求判断：`builderharness-review` 技能与只读的 `builderharness context`。S 级直接做；M/L 级按上面写功能包设计。`docs/features` 不是 BuilderHarness 的规格格式，不要运行 `builderharness check-frs` 或 `builderharness init --scaffold`。

<!-- builderharness:begin sha256=23ecf2569f1fc294bf1080d7603307c8547aec242c02cec86cde7f2e932d58f2 sep=1 created=0 -->
## BuilderHarness
For product behavior changes, read docs/builderharness/WORKFLOW.md and use the builderharness-review skill. Preserve this project's existing instructions and permissions. Small, clear changes may proceed directly. Cite evidence when challenging a proposal; check whether historical premises still hold.
<!-- builderharness:end -->
