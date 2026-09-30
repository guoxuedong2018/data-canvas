# Data Canvas 二期前端重构 - Acceptance

## Baseline

| 项 | 值 |
| --- | --- |
| 程序基线 commit | `012802a20f7c76427a43d26e0a350e5e9b7c721c`，即 00 采集工程基线的 commit |
| 交付 commit | 还没有。总需求是 draft，未批准 |
| 基线来源 | 00 的 `baseline/engineering.json`，2026-09-15 采集；人工基线口径见 00 的 `baseline/human-work.md` |
| 环境 | darwin 25.5.0 arm64，Apple M4，32 GB，Node v24.6.0，Chrome 153 无头模式，本机回环网络 |

结果指标的基线表，与 FRS.json 的 outcomeMetrics 一一对应。没测的写待测，不写 0。

| 指标 | 基线 | 目标 | 数据来源 | 回收时点 | 状态 |
| --- | --- | --- | --- | --- | --- |
| 每百行人工分钟数，按任务类型 | 待测 | 由 00 确认 | 00 人工基线与 07 真实项目试运行 | 00 基线，07 交付后 14 天 | unknown |
| agent 写入的人工修正率 | 待测 | 由 00 确认 | 表格历史统计 | 07 交付后 14 天 | unknown |
| 最大源文件行数 | 3005 | 600 | size-ratchet | 每次交付 | not_started |
| store.ts 行数 | 2978 | 200 | size-ratchet | 02 交付 | not_started |
| Biome 错误数 | 1239 | 0 | biome-ratchet | 每次交付 | not_started |
| 核心链路 E2E 覆盖 | 0 | 7 条 | e2e-smoke | 01 交付 | not_started |
| 在 src/lib/realtime 与 server 之外创建实时传输的文件 | 3 个，2026-09-19 按可复现的定义重数 | 0 | arch-boundaries | 03 交付 | not_started |
| 最大 client chunk | 3043 KB | 800 KB | bundle-budget | 01 交付 | not_started |
| `/[projectId]` First Load JS，gzip | 1368 KB，00 实测 | 基线减 40% | 00 的 manifest 去重求和算法，01 起由 bundle-budget 沿用 | 01 交付 | not_started |
| Build 300×60 首屏可交互 p95 | 358 ms，00 实测 | 同机同口径不超过基线的 1.25 倍；节流条件下不超过 2000 ms | perf-baseline，口径同 00；节流口径由 01 增加 | 01 在 CI 机器上重采，02 交付 | not_started |
| 任一写入路径的变更到达协作者 p95 | 待测 | 500 ms | realtime-contract | 03 交付 | unknown |
| 重连收敛 p95 | 待测 | 5 s | realtime-contract | 03 交付 | unknown |
| 分析 skill 生成的有效 widget 占比 | 待测 | 0.9 | analysis-eval | 06 交付 | unknown |

首屏可交互的实测值 358 ms 远低于原先 2000 ms 的提案值，条件是本机回环、无节流。ADR-12 于 2026-09-20 批准，合同里的目标已改为两层阈值：同一台机器上不超过基线的 1.25 倍，加上节流条件下不超过 2000 ms。

2026-09-19 的内容评审更正了两项基线。“变更到达协作者”原先写的 30000 ms 不成立：API v1 的写入已经经 SSE 到达，30 秒轮询只挂在首页，现状从未测过，改为待测。“原始实时入口点”原先的 8 是一次全文搜索的命中数，其中 7 处只是注释或日志，改为可复现的定义后是 3。

## Functional Acceptance

| ID | 场景 | 期待结果 | 实际结果 | 证据 |
| --- | --- | --- | --- | --- |
| P1 | 8 个有效子需求全部交付后，运行 phase2-program-audit | 每个子需求的状态为 delivered，验收证据与交付 commit 同 SHA，并有独立的人工审阅；两条已被取代的需求不计入 | Pending。00 为 reviewing，01 至 07 为 draft | 云端各需求的状态与证据；phase2-program-audit 的输出 |
| P2 | 纵切演示：一个 dsh 会话按项目规则从图片字段抽取结构化字段，协作者在表格里实时看到带署名的结果并直接修正，然后一键撤销整次运行。本地开发拓扑与 docker compose 合部署拓扑各做一次 | 两种拓扑下流程都完整走通 | Pending，要等 04 与 05 交付。00 的 spike 已在合部署拓扑下验证了代登录、令牌交换、工具读取与隔离 | 演示录屏或截图，操作记录。人工验收项 |

## Experience Acceptance

| ID | 场景 | 期待结果 | 实际结果 | 证据 |
| --- | --- | --- | --- | --- |
| P4 | 人与 agent 在同一个项目里并行作业 | 锁、历史与署名对两类 actor 一视同仁；agent 的运行状态与作用范围对协作者可见 | Pending，要等 03、04、05 交付 | 审阅 realtime-contract 与 review-e2e 的结果，记录人工结论。人工验收项 |

## Technical Acceptance

| ID | 场景 | 期待结果 | 实际结果 | 证据 |
| --- | --- | --- | --- | --- |
| P3 | 检查 FRS.json 的 outcomeMetrics 与上面的基线表 | 每一项都有基线、实测值与状态；没测的保持 unknown 或 not_started，不写 0 | 部分完成，2026-09-19：13 项中 8 项有基线，其中 2 项由 00 实测写回；5 项待测，状态为 unknown；实测值一栏要等对应子需求交付 | FRS.json；phase2-program-audit 的输出 |

| 验证 ID | 命令 | 映射 | 当前状态 |
| --- | --- | --- | --- |
| phase2-program-audit | `node scripts/gates/phase2-program-audit.mjs` | P1、P3 | 还没有注册。由 01 实现并在 01 交付前注册 |

## Review Notes

- **批准状态。** 总需求是 draft。用户在 2026-09-20 批准了全部 16 条 ADR 和 goal 的措辞变更，但还没有正式批准总需求本身。批准它表示认可方向、拆分与结果指标，不代表任何子需求可以开工。
- **旧的 nonGoals。** FRS.json 的 nonGoals 还是 2026-09-03 Codex 起草时的三条。云端的 `doveloop_ensure_feature` 没有 nonGoals 参数，无法更新。现行的非目标以 README.md 为准。这是 DoveLoop 的一个缺口，已反馈。
- **旧的标题。** “二期前端重构”是建立时的名字，现在的范围是 agent 原生化加前端架构治理。标题属于合同字段，这一轮没有改。
- **2026-09-19 的变更。** 按 DoveLoop 标准包重整：goal 缩短为两句，scope.include 从 `docs/phase2/**` 与 `.doveloop/features/…` 改为本包目录，结果指标写回 00 实测的两项基线。验收项与验证 ID 没有变化。
- **决策的唯一来源。** 之前推到云端的 DECISIONS.md 是 00 的 `decisions.md` 的摘要副本。重整后不再保留副本，DESIGN.md 只记录状态并指向 00。
- **云端同步。** 2026-09-19 整包推送 5 份：README.md、DESIGN.md、FLOW.md、STATE.md、ACCEPTANCE.md。推送是整包替换，云端原有的 DECISIONS.md 副本随之移除。同日的云端范围审查通过，6 个文件全部在范围内。09-20 内容评审修订后重新推送，ADR 定案后又推送了一次，都是同样的 5 份。
