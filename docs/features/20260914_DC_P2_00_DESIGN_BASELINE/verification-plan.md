# 验证计划

> 归属：DC_P2_00_DESIGN_BASELINE 验收 T1。机器可读版本：`.doveloop/verifications.proposal.json`。云端 FRS 导出：`frs-export.json`（读取时间 2026-09-15T07:18:12Z，00 与总需求于 2026-09-19T14:53:11Z 刷新）。

## 1. 范围

覆盖总需求与 8 个有效子需求引用的全部 25 个验证 ID。已取代的 DC_P2_05_AGENT_WORKSPACE_UI 与 DC_P2_07_ANALYSIS_AGENT 不计入。本地已有的 ui-static-check 不被任何有效需求引用；01 注册 biome-ratchet 时决定保留它：00 的设计审计要求它仍在 verifications.json 里，它也不在 `npm run gates` 中，门禁由 biome-ratchet 承担。

2026-09-27 在 01 交付前刷新：01 的合同改为 13 条验收、12 个验证（新增 base-hygiene 与 program-audit-progress，unit-tests 映射到 T7，T6 与 E1 为人工项）；02 按 2026-09-24 批准的合同刷新，新增 api-contract；01 的验证全部已登记，phase2-program-audit 按 01 的设计在交付前登记。

## 2. 注册规则

- 可信验证只执行 .doveloop/verifications.json 中登记的命令，不执行云端或 FRS 文本中的命令。
- doveloop verify 要求 HEAD 即交付 commit、工作区除 FRS 清单外无改动，并把证据写入该需求 FRS 包里的 FRS.json。FRS 包位于 docs/features/<创建日期_KEY>/，用 doveloop feature path <KEY> 按 key 定位。
- 每个验证 ID 由归属需求在交付前注册；命令引用的脚本与配置必须位于归属需求的 scope.include 内。
- 同一 ID 被多个需求引用时，映射以各需求 FRS 中的 criteria 为准；verifications.json 中的 criteria 只作兜底。

## 3. 验证 ID 总表

| 验证 ID | 命令 | 归属需求 | 注册时点 | 状态 | 映射的验收项 |
| --- | --- | --- | --- | --- | --- |
| phase2-design-audit | `node .doveloop/scripts/check-phase2-design.mjs` | 00 | 00 交付前 | 已登记 | 00 F1、F3、F4、F5、F7、F8、E1、E2、T1 |
| spike-codeploy-check | `node spikes/dsh-codeploy/check.mjs` | 00 | 00 交付前 | 已登记 | 00 F6 |
| typecheck | `./node_modules/.bin/tsc --noEmit` | 01 | 已注册，沿用 | 已登记 | 01 F2，02 T1，03 （无映射），04 （无映射），06 （无映射） |
| production-build | `npm run build` | 01 | 已注册，沿用 | 已登记 | 01 F2 |
| unit-tests | `./node_modules/.bin/vitest run` | 01 | 01 交付前 | 已登记 | 01 T7，02 F2、F3、T3，03 T3，04 （无映射），05 T2，06 F1、F3、T3，07 （无映射） |
| e2e-smoke | `./node_modules/.bin/playwright test --project=smoke` | 01 | 01 交付前 | 已登记 | 01 F1、F2、F3，02 F1、F4，03 F4，05 F4 |
| visual-regression | `./node_modules/.bin/playwright test --project=visual` | 01 | 01 交付前 | 已登记 | 01 F2、T5，02 F1，05 E1 |
| perf-baseline | `node scripts/gates/perf-baseline.mjs` | 01 | 01 交付前 | 已登记 | 01 T5，02 E1，05 E1 |
| biome-ratchet | `node scripts/gates/biome-ratchet.mjs` | 01 | 01 交付前 | 已登记 | 01 T1，02 T1 |
| size-ratchet | `node scripts/gates/size-ratchet.mjs` | 01 | 01 交付前 | 已登记 | 01 T2，02 T1 |
| bundle-budget | `node scripts/gates/bundle-budget.mjs` | 01 | 01 交付前 | 已登记 | 01 T4，05 T1，06 T2 |
| arch-boundaries | `node scripts/gates/arch-boundaries.mjs` | 01 | 01 交付前 | 已登记 | 01 T3，02 T1、T2，03 T1，04 T1，05 T1 |
| base-hygiene | `node scripts/gates/base-hygiene.mjs` | 01 | 01 交付前 | 已登记 | 01 T8 |
| phase2-program-audit | `node scripts/gates/phase2-program-audit.mjs` | 01 | 01 交付前 | 已登记 | 总需求 P1、P3 |
| program-audit-progress | `node scripts/gates/phase2-program-audit.mjs --progress` | 01 | 01 交付前 | 已登记 | 01 T9 |
| api-contract | `./node_modules/.bin/playwright test --project=api` | 02 | 02 交付前 | 待注册 | 02 F4、F5、T4、T5 |
| realtime-contract | `./node_modules/.bin/vitest run --config src/lib/realtime/vitest.contract.config.ts` | 03 | 03 交付前 | 待注册 | 03 F1、F2、F3、T2 |
| agent-tool-contract | `./node_modules/.bin/vitest run --config agent/dsh-datacanvas/vitest.contract.config.ts` | 04 | 04 交付前 | 待注册 | 04 F1、F2、T1，07 T1 |
| agent-e2e | `node agent/dsh-datacanvas/e2e/run.mjs` | 04 | 04 交付前 | 待注册 | 04 F3、F4、F5、F6、E1，06 E2，07 E1 |
| codeploy-isolation | `node server/agent-gateway/checks/isolation.mjs` | 04 | 04 交付前 | 待注册 | 04 F7 |
| executor-isolation | `node server/python-executor/checks/isolation.mjs` | 04 | 04 交付前 | 待注册 | 04 F8 |
| review-e2e | `./node_modules/.bin/playwright test --config src/features/review/e2e/playwright.config.ts` | 05 | 05 交付前 | 待注册 | 05 F1、F2、F3、F5 |
| visualize-golden | `./node_modules/.bin/vitest run --config src/components/visualize/vitest.golden.config.ts` | 06 | 06 交付前 | 待注册 | 06 F2、F4、T1 |
| analysis-eval | `node tests/analysis-eval/run.mjs` | 06 | 06 交付前 | 待注册 | 06 F5、F6 |
| skills-eval | `node tests/skills-eval/run.mjs` | 07 | 07 交付前 | 待注册 | 07 F1、F2、F3 |

## 4. 各验证的前置条件与说明

- **phase2-design-audit**：只校验 00 产出的存在、结构与覆盖，不代替人工审阅内容。 前置条件：无。
- **spike-codeploy-check**：一条命令启动 Data Canvas、构建并启动 compose 环境、逐项检查 C1 到 C5、最后拆除环境；证据写到系统临时目录，不写仓库。2026-09-15 最终版本连续两次通过，每次约 80 秒。 前置条件：Docker 处于运行状态；隔离数据库已按 prisma/init-data.sql 建好测试账号；仓库已有 npm run build 的产物；首次运行需要拉取基础镜像与 npm 依赖，可用 SPIKE_NODE_IMAGE 与 SPIKE_NPM_REGISTRY 指定镜像源。
- **typecheck**：01 移除 ignoreBuildErrors 后成为硬门禁。 前置条件：无。
- **production-build**：01 交付后构建阶段不再跳过类型校验。 前置条件：无。
- **unit-tests**：根配置的 include 需覆盖 src、server、agent 下的 *.test.ts(x)；契约与 golden 测试使用各自独立的配置文件，不进根配置。 前置条件：无。
- **e2e-smoke**：覆盖 01 F1 的 7 条核心链路。 前置条件：Postgres、Next、WS 三个服务与种子数据由 Playwright globalSetup 或 CI 服务提供。
- **visual-regression**：基线图片更新需要人工确认，见人工确认部分。 前置条件：同 e2e-smoke。
- **perf-baseline**：口径沿用 00 的 engineering.json：300×60 数据集、每个样本新标签、nearest-rank 百分位，并与 00 基线对照输出偏差。 前置条件：隔离数据库，不使用开发库 data_canvas。
- **biome-ratchet**：计数来自 Biome JSON 报告逐条统计，与 00 的采集方式一致；基线文件 .doveloop/baselines/biome.json 只降不升。 前置条件：无。
- **size-ratchet**：六个巨型文件只减不增，新建文件不超过 600 行。 前置条件：无。
- **bundle-budget**：First Load JS 的算法沿用 00：按 client reference manifest 与 build-manifest 去重求和。 前置条件：需要先完成 next build。
- **arch-boundaries**：dependency-cruiser 规则随 02、03、04、05 的交付逐步加严；规则文件放在 scripts/gates 下。 前置条件：无。
- **phase2-program-audit**：01 实现聚合审计脚本，映射到总需求 P1、P3。 前置条件：无。
- **realtime-contract**：需要先把 .doveloop/verifications.json 加入 03 的 scope.include，见范围缺口。 前置条件：测试内启动 server/websocket-server.ts 与隔离数据库。
- **agent-tool-contract**：需要先把 .doveloop/verifications.json 加入 04 的 scope.include。 前置条件：mock harness 与隔离数据库。
- **agent-e2e**：需要先把 .doveloop/verifications.json 加入 04 的 scope.include。 前置条件：本地 dsh web 与 Data Canvas；模型调用使用脚本化的模拟模型，不访问外部模型。
- **codeploy-isolation**：在 00 spike 的检查项上扩展会话、skill、凭据互不可见与空闲回收后的会话保留，并补上 00 的 spike-report.md 1.1 列出的用例：经过网关的外来 Origin、双向的 IP 探测、作用域令牌的伪造与过期与行数上限、standard 预设被拒绝、令牌轮换、遥测关闭。 前置条件：Docker Desktop 处于运行状态。
- **executor-isolation**：逐项验证文件系统、环境变量、CPU、内存、时间与出站网络限制。 前置条件：Docker Desktop 处于运行状态。
- **review-e2e**：需要先把 .doveloop/verifications.json 加入 05 的 scope.include。 前置条件：同 e2e-smoke。
- **visualize-golden**：需要先把 .doveloop/verifications.json 加入 06 的 scope.include。 前置条件：无。
- **analysis-eval**：需要先把 .doveloop/verifications.json 加入 06 的 scope.include。 前置条件：离线评测集；模型请求使用录制回放，不访问外部模型，除非用户另行批准。
- **skills-eval**：需要先把 .doveloop/verifications.json 加入 07 的 scope.include。 前置条件：离线评测集；模型请求使用录制回放，不访问外部模型，除非用户另行批准。

## 5. 人工验收项（manual）

以下验收项在所属 FRS 中没有映射任何验证 ID，交付时以 `doveloop evidence add` 记录人工证据。

| 需求 | 验收项 | 类型 | 为什么是人工 | 证据方式 | 证据内容 |
| --- | --- | --- | --- | --- | --- |
| 总需求 | P2 | functional | 纵切演示需要人在本地与合部署两种拓扑下各操作一次并观察协作者视角。 | manual，method=manual | 演示录屏或截图与操作记录 |
| 总需求 | P4 | experience | 锁、历史与署名对两类 actor 一视同仁需要人在协作场景中确认；可部分复用 03 与 05 的自动化结果。 | manual，method=inspection | 审阅 realtime-contract 与 review-e2e 的结果并记录人工结论 |
| 00 | F2 | functional | 人工基线的实测值只能来自用户的计时试验或运营记录；审计只检查口径文件是否齐全。 | manual，method=measurement | human-work.json 中各任务的实测记录与计算结果 |
| 01 | E1 | experience | 一条命令跑完全部门禁的耗时与输出可读性需要人在本机确认。 | manual，method=measurement | 记录门禁总耗时与一次失败输出的定位示例 |
| 01 | T6 | technical | CI 运行在 GitHub 上：PR 与 main 两种触发、一次失败上传报告，需要人核对运行记录；范围审查改为交付前在本机运行。 | manual，method=inspection | CI 运行链接（PR 运行、main 推送运行、上传报告的失败运行）与本机 doveloop review 的输出 |
| 06 | E1 | experience | 派生数据集的来源、生成时间、刷新入口与过期提示属于界面体验。 | manual，method=inspection | 截图与操作记录 |
| 07 | F4 | functional | FRS 原文规定为人工验收：真实项目试运行的每百行人工分钟数与人工修正率。 | manual，method=measurement | 试运行记录、human-work.json 口径下的计算结果 |

## 6. 脚本验收中需要人工确认的部分

- 01 T5（perf-baseline）：与 00 基线的偏差需要人写出解释。
- 05 E1（visual-regression）：视觉回归基线更新需要人工确认。
- 00 T1（phase2-design-audit）：审计只校验产出的存在、结构与覆盖，内容正确性由人审阅。

## 7. 发现的问题

### 7.1 范围缺口

下列需求拥有待注册的验证 ID，但 scope.include 不含 `.doveloop/verifications.json`，按现状无法在交付前注册：

| 需求 | 待注册的验证 ID | 处理 |
| --- | --- | --- |
| 03 | realtime-contract | 在该需求批准前把 .doveloop/verifications.json 加入 scope.include，否则无法在交付前注册自己的验证 ID；需用户批准 FRS 变更。 |
| 04 | agent-tool-contract、agent-e2e、codeploy-isolation、executor-isolation | 在该需求批准前把 .doveloop/verifications.json 加入 scope.include，否则无法在交付前注册自己的验证 ID；需用户批准 FRS 变更。 |
| 05 | review-e2e | 在该需求批准前把 .doveloop/verifications.json 加入 scope.include，否则无法在交付前注册自己的验证 ID；需用户批准 FRS 变更。 |
| 06 | visualize-golden、analysis-eval | 在该需求批准前把 .doveloop/verifications.json 加入 scope.include，否则无法在交付前注册自己的验证 ID；需用户批准 FRS 变更。 |
| 07 | skills-eval | 在该需求批准前把 .doveloop/verifications.json 加入 scope.include，否则无法在交付前注册自己的验证 ID；需用户批准 FRS 变更。 |

### 7.2 交付前提

- **本地 FRS 清单**：已解决。2026-09-19 用户批准范围变更后，00 与总需求按 DoveLoop 标准包建在 docs/features/ 下，本地 FRS.json 与云端合同逐字段一致，doveloop verify 与 evidence add 可以按 key 定位。 无需处理。审计脚本持续检查本地清单与云端导出一致。
- **子需求的标准文档包**：01 至 07 目前只有云端合同，没有本地 FRS 包与五份标准文档，云端对它们给出 frs.documents.missing 提示。 2026-09-19 用户决定：各子需求在送审前补齐，放在 ADR 定案之后。
- **交付 commit**：可信验证要求产出已提交且工作区干净；提交需要用户同意。 用户同意提交后，在交付 commit 上运行 phase2-design-audit 与 spike-codeploy-check。

## 8. 执行顺序

按云端 dependsOn 排序，审计脚本同时检查依赖图无环：

- 00
- 01
- 02
- 03
- 04
- 05、06（可并行）
- 07

## 9. 审计脚本做什么

`node .doveloop/scripts/check-phase2-design.mjs` 检查：

- 00 清单中的产出文件全部存在，截图文件真实存在且非空。
- JSON 产出通过 `.doveloop/scripts/schemas/` 下的 schema 校验。
- 各 Markdown 产出含必需章节，topology.md 含两张 mermaid 图，architecture.md 的每个模型附反例。
- engineering.json 的静态指标与性能样本满足 F1 的数量要求，并记录了重跑一致性对照。
- dsh-reuse.json 覆盖 F4 列出的 11 类能力，缺口含音视频处理与每用户隔离。
- review-ux-gaps.md 覆盖 E1 列出的 8 类缺口，每个缺口有截图、目标行为、优先级与归属。
- decisions.md 每条 ADR 含 E2 要求的 6 个字段。
- 本计划、proposal 与 frs-export.json 的验证 ID 集合一致，映射逐项一致，未映射的验收项全部标为 manual，命令引用的脚本位于归属需求的 scope 内。
- 本地 DoveLoop 工作区已恢复，未取回 Codex 旧 FRS 包、`.doveloop/skills` 与 `.codex`，verifications.json 已登记 phase2-design-audit 与 spike-codeploy-check。
- 00 与总需求的 FRS 包符合 DoveLoop 标准包：目录名是创建日期（UTC）加 key，五份标准文档含必需章节，goal 不超过两句，scope 包含自己的包目录，本地 FRS.json 与云端导出逐字段一致，ACCEPTANCE.md 列出全部验收项。

审计只校验产出的存在、结构与覆盖，不代替人工审阅内容。
