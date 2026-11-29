# data-canvas

本项目的架构真源、八条工作台设计法则、改动红线、六技能路由表与门禁交付流程统一维护在 [`AGENTS.md`](./AGENTS.md)。开始任何任务前请先阅读并严格遵守 [`AGENTS.md`](./AGENTS.md)。

## Claude Code / Antigravity 宿主工作流速查

- **第一步：只读证据检索**：对非琐碎任务先运行 `npm run context -- "<任务描述>"`（若本机装有 `builderharness` CLI 也可配合只读 `builderharness context "<任务>" --json`；本仓采用 `docs/templates/` 原生 Markdown 五件套，不要运行 `builderharness check-frs` 或 `builderharness init --scaffold`），必读命中的源文件与 [`docs/DECISIONS.md`](./docs/DECISIONS.md)。
- **第二步：按需加载正交六技能（`.claude/skills/`）**：
  - 需求评审、S/M/L 分级与四步设计推导：`.claude/skills/builderharness-review/SKILL.md`
  - 编写 `docs/features/YYYYMMDD_KEY/` 规格包：`.claude/skills/dc-spec-author/SKILL.md`
  - 前端视觉层级与四道交互护栏（IME/流式滚动/A11y/异步草稿）：`.claude/skills/dc-ui-craft/SKILL.md`
  - 服务端唯一写入核心与权限锁契约：`.claude/skills/dc-data-mutation/SKILL.md`
  - 16 种字段注册表与表格/画布/看板组件：`.claude/skills/dc-field-and-widget/SKILL.md`
  - Fail-to-Pass 缺陷验证、六维走查与诚实汇报：`.claude/skills/dc-quality-audit/SKILL.md`
  - 若更新了 `.claude/skills/**`，执行 `npm run skills:sync` 同步至 `.agents/skills/**`（`base-hygiene` 强制校验无软链字节级一致）。
- **第三步：完成前强制门禁（Stop Hook 守护）**：`.claude/settings.json` 已挂载 `scripts/gates/verify-before-stop.mjs`。任何非 `.md` 源码改动结束前，必须运行 `npm run check`（7 项快检）或 `npm run gates`（13 项全量门禁）使 `.gates/summary.json` 处于最新通过状态。
