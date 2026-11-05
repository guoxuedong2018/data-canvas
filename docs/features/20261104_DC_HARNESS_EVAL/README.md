# Harness 评测集：用 data-canvas 的真实缺陷与规则衡量 agent 的工作环境

> Status: approved（2026-11-04 用户按推荐确认）
> Feature Key: `DC_HARNESS_EVAL` · 执行者: Claude
> 背景：2026-11-04 退出 DoveLoop 后，用户选择“先建评测集”，作为“产品开发与运维全生命周期 harness”的第一步。参考 LangChain《Improving Deep Agents with Harness Engineering》：模型不变，只改提示、工具与中间件，Terminal Bench 2.0 从 52.8% 提到 66.5%；前提是有 89 个能重复打分的任务。

## Problem

1. **harness 改动没有可比的数据。** CLAUDE.md、技能、hook、模型与推理强度都会影响 agent 的结果，但改了之后是变好还是变坏，现在只能凭感觉。DoveLoop 的流程设计得很完整，却没有任何信号说明哪一步有用，这是它被放弃的原因之一。
2. **历史修复几乎都没留下测试。** PR #4、#5、#6 等修复提交只改了源码；能判定对错的用例是 02 阶段 A 才补齐的接口契约测试（`tests/api/*.api.ts`），它们恰好覆盖了这些历史缺陷。
3. **只看结果不够。** 文章里最大的收益来自“完成前自检”：agent 写完代码、读一遍就宣布完成，不跑测试。评测需要从执行轨迹里看到这类过程问题，而不只看最终通过与否。

## Goal

建一套可重复打分的任务集与运行器：同一组任务，在不同的 harness 配置下各跑数次，得出通过率、成本、轮数、耗时与过程信号，并且两次运行可以直接对比。第一版的产出是当前 harness 的基线，供下一步（完成前自检 hook）对照。

## Non-Goals

- 不给模型排名，也不做通用 benchmark；任务只取自 data-canvas。
- 不接云端。结果与轨迹先存本地；云端资产库等有数据后再定。
- 不在 CI 上运行：需要已登录的 Claude Code，并且每次运行都花钱。
- 第一版只评测 Claude Code；任务格式预留宿主字段，Codex 以后再接。
- 不把评测里 agent 产出的修复直接合进产品。已知缺陷题即使做对，也要按正常流程另开 PR 审阅。

## Deliverables

| # | 产出 | 位置 | 验收项 |
| --- | --- | --- | --- |
| 1 | 通用评测运行器：`builderharness eval validate / run / compare`，零运行时依赖，用合成夹具自测 | BuilderHarness 仓库 `pipeline/eval*.mjs`、`docs/evals.md` | E1 |
| 2 | 首批 12 道任务：任务描述、注入补丁、隐藏用例、评分命令 | 本仓库 `evals/tasks/**` | E2 |
| 3 | harness 变体：`current`（当前 CLAUDE.md 与技能） | 本仓库 `evals/variants/**` | E3 |
| 4 | 试跑与基线报告 | 本地 `.builderharness/evals/<runId>/`（不进仓库） | E3、E4 |

## 已确认的事项（2026-11-04）

1. **代码放哪。** 运行器放 BuilderHarness（公开仓库，只含通用代码），任务集、补丁、轨迹留在本仓库（私有）。未选的备选：第一版全部放本仓库，验证有效后再抽到 BuilderHarness，代价是之后要搬一次。
2. **花费。** 每次运行用 `--max-budget-usd` 封顶；先试跑 1 道题测出真实成本，再按 12 题 × 3 次 定基线规模；基线的总上限在试跑后按实测成本报给用户定。付费账号用用户重新登录的 `claude` 命令行。
3. **已知缺陷题。** B2、B3 收入任务集，作为没有参考答案的开放题。
4. **被测配置。** 基线用当前日常开发的模型 `claude-opus-5-5` 与默认推理强度。

## 前置条件

- 本机 `claude` 命令行需要重新登录：2026-10-29 试跑时报 OAuth 会话过期。登录要你在终端里完成，或者提供 API Key 环境变量。
- 本机 Postgres 与 Playwright 的 Chromium 已就绪（2026-11-04 补装后，全部门禁通过）。
