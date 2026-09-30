# 设计与基线：目标架构、agent 运行时与验收口径 - Acceptance

## Baseline

| 项 | 值 |
| --- | --- |
| 基线 commit | `012802a20f7c76427a43d26e0a350e5e9b7c721c`，分支 `phase2/00-design-baseline` |
| 交付 commit | `c331b82e56cf7d32b6edb461000ddcf7c7d663f1`，2026-09-21 经用户同意提交。两项可信验证与 F2 的检查证据都绑定这个 SHA |
| 产品代码 | 相对基线 commit 零改动，审计每次运行都会核对 |
| 机器 | darwin 25.5.0 arm64，Apple M4 10 核，32 GB |
| 运行时 | Node v24.6.0，npm 11.5.1，Chrome 153.0.8010.36 无头模式 |
| 容器 | Docker 28.3.2，compose 2.38.2-desktop.1，经守护进程原始套接字连接 |
| agent 运行时 | deepseek-harness 0.1.5-rc.2，commit fb2c4b9e，模型为离线模拟接口 |
| 数据库 | 隔离库 `data_canvas_p2_baseline`，开发库 `data_canvas` 未触碰 |
| 治理工具 | DoveLoop CLI 0.4.1，云端项目 data-canvas |

结果一栏的用词：

- **本地通过**：在标注日期的工作区上实际运行过并通过。当时产出还没有提交，所以不是绑定交付 commit 的可信证据。
- **Pending**：还没有运行，或证据还没有登记。
- **交付 commit 上的证据**：2026-09-21 起，全部 11 条验收都有绑定交付 commit 的通过证据，记录在 `FRS.json` 的 acceptanceEvidence 里。各行“实际结果”一栏保留的是提交之前的本地运行记录。
- **Blocked**：缺少只有用户能提供的输入。

用户已在 2026-09-21 同意提交。同一天在交付 commit 上用 `doveloop verify` 运行了两项可信验证，都通过：`phase2-design-audit` 绑定 F1、F3、F4、F5、F7、F8、E1、E2、T1，`spike-codeploy-check` 绑定 F6。F2 是人工验收项，用 `doveloop evidence add` 登记了检查证据：口径文件、三类任务的数据集与评分脚本齐全，没有实测数据，三类任务的状态都是 blocked、数值为 null 并列出了所需输入，与验收条文一致。实测值仍然等用户提供计时试验或运营记录。2026-09-23 用户人审批准，2026-09-24 在 DoveLoop Studio 记录后，云端交付门通过，需求转为 delivered。

## Functional Acceptance

| ID | 场景 | 期待结果 | 实际结果 | 证据 |
| --- | --- | --- | --- | --- |
| F1 | 在基线 commit 上运行采集脚本，再带 `--compare` 重跑一次 | 产出 engineering.json 与 engineering.md；静态指标两次一致；三项性能指标各不少于 10 个样本并保留原始样本 | 本地通过，2026-09-15。tsc 0 错误，Biome 1239 错误，最大源文件 3005 行，`/[projectId]` First Load JS 为 gzip 1368 KB，最大 client chunk 3043 KB；首屏可交互 p95 358 ms，进入编辑 p95 50 ms，输入反馈 p95 16 ms，各 12 个样本；`staticIdentical` 为 true | `baseline/engineering.json`、`baseline/engineering.md`；审计 F1 组 |
| F2 | 检查人工基线的口径文件；用评分脚本给一份样例结果评分 | 三类任务各有说明、可导入的数据集、计时协议、记录模板与计算公式；没有实测时状态为 blocked，数值为 null | 口径部分本地通过，2026-09-15：三类任务的数据集、标准答案与 30 张标签图片齐全，评分脚本可运行。**实测值 Blocked**：需要不少于 2 人的计时试验，或过往同类项目的耗时记录 | `baseline/human-work.json`、`baseline/human-work.md`、`baseline/tasks/`；审计 F2 组。人工验收项，不映射脚本 |
| F3 | 阅读 architecture.md | 含分层与依赖方向图、状态归属矩阵、事件信封与回放的类型草案、署名与整次撤销的数据模型草案，每项附反例 | 本地通过，2026-09-15。内容是否正确由人审阅 | `architecture.md`；审计 F3 组 |
| F4 | 阅读 dsh-reuse.md，核对锁定版本 | 锁定 npm 精确版本与仓库 commit；11 类能力各有决策、包名与文档链接；缺口含音视频处理与每用户隔离 | 本地通过，2026-09-15。21 项能力有决策，spike 的 lockfile 版本与复用边界一致 | `dsh-reuse.json`、`dsh-reuse.md`；审计 F4 组 |
| F5 | 阅读 topology.md | 本地开发与合部署两张组件图；合部署覆盖 8 个主题；列出插件包的一致性约束 | 本地通过，2026-09-15。第 5 节已用 spike 的实测结论回填。09-20 评审后补充了生产平台与容器 API、登录交接、密钥不进运行时等设计，并新增第 6 节列出 11 项留给 04 的安全未决事项 | `topology.md`；审计 F5 组 |
| F6 | 运行 `node spikes/dsh-codeploy/check.mjs` | 一条命令完成启动、检查与拆除；网关代登录、令牌交换、trustedHosts、作用域令牌读取、两用户隔离 5 项全部通过 | 本地通过，2026-09-15，最终版本连续两次通过，每次约 80 秒，另验证了 WebSocket 经网关转发。09-19 的内容评审发现部分证据弱于原先的结论：网络隔离只有名称解析失败这一种证据，而且是单向的；外来 Origin 的反向探测绕过了网关，网关原型自己改写 Origin 之前没有校验；作用域令牌只测了项目归属。报告已按证据改写，见 `spike-report.md` 1.1。补测用例要等 Docker 可用后加入检查脚本，代码这次没有改，也没有重跑 | `spike-report.md`、`spike-evidence/result.json`、`spike-evidence/dsh-ui-through-gateway-alice.png` |
| F7 | 阅读 tool-catalog.md 与 rules-as-skills.md，核对 schema 来源 | 每个工具有 schema 来源、令牌 scope、审批、批量与幂等；规则 skill 有文件格式、远程 provider 接口、版本与权限；非结构化读取写明类型、大小上限与令牌校验 | 本地通过，2026-09-15。23 个工具，标为现有的 schema 路径与导出名逐个可解析 | `tool-catalog.json`、`tool-catalog.md`、`rules-as-skills.md`；审计 F7 组 |
| F8 | 检查 `.doveloop/` 工作区 | 配置、宪法、agent 说明与记忆已恢复并绑定云端项目；没有取回 Codex 旧包与 `.codex`；原有 3 项验证可执行；交付前注册了 2 项新验证 | 本地通过，2026-09-19 复核。Codex 旧包按 12 个旧 key 与旧包特有文件名检查，均不存在 | `.doveloop/` 下的文件；审计 F8 组 |

## Experience Acceptance

| ID | 场景 | 期待结果 | 实际结果 | 证据 |
| --- | --- | --- | --- | --- |
| E1 | 阅读 review-ux-gaps.md 并逐张查看截图 | 8 类必需缺口各有本地应用的现状截图、目标行为、优先级与归属子需求 | 本地通过，2026-09-15。09-20 评审后为 9 个缺口加 4 个附加发现，新增的一条是表格完全没有排序；9 张截图全部被引用 | `review-ux-gaps.md`、`screenshots/`；审计 E1 组 |
| E2 | 阅读 decisions.md | 每条 ADR 含背景、可选方案、推荐、影响的子需求、不批准时的替代方案与当前状态 | 本地通过，2026-09-15。09-19 经独立事实核对后修订，更正了 8 条的背景事实，调整了 5 条的推荐。09-20 用户全部按推荐方案批准，16 条的状态都是已批准，修订记录在文件末尾 | `decisions.md`；审计 E2 组 |

## Technical Acceptance

| ID | 场景 | 期待结果 | 实际结果 | 证据 |
| --- | --- | --- | --- | --- |
| T1 | 运行 `node .doveloop/scripts/check-phase2-design.mjs` | 产出文件齐全，JSON 通过 schema，必需章节齐全，验证计划与云端导出的 ID 集合一致，依赖图无环 | 见下表的 phase2-design-audit 一行 | `verification-plan.md`、`frs-export.json`、`.doveloop/verifications.proposal.json` |

可信验证的运行记录：

| 验证 ID | 命令 | 映射 | 最近一次结果 | 交付 commit 上的结果 |
| --- | --- | --- | --- | --- |
| phase2-design-audit | `node .doveloop/scripts/check-phase2-design.mjs` | F1、F3、F4、F5、F7、F8、E1、E2、T1 | 2026-09-20 在评审修订后的工作区上运行，80 项检查全部通过，退出码 0 | 2026-09-21 通过：80 项检查全部通过，退出码 0，日志哈希 `sha256:c55e3e43…76bb` |
| spike-codeploy-check | `node spikes/dsh-codeploy/check.mjs` | F6 | 2026-09-15 连续两次通过，退出码 0 | 2026-09-21 通过：C1 至 C5 与 Q2 全部通过，退出码 0，镜像从头重建，日志哈希 `sha256:5603aa3e…b4c7` |

审计只校验产出的存在、结构与覆盖，不代替人对内容的审阅。

本地已登记、但不属于 00 验收的三项验证，在采集工程基线时实际执行过：`typecheck` 退出码 0；`production-build` 退出码 0；`ui-static-check` 退出码 1，对应 1239 个 Biome 错误，这正是 01 要用棘轮收敛的基线。

## Review Notes

**审查记录**

| 日期 | 事项 | 结果 |
| --- | --- | --- |
| 2026-09-15 | 云端范围审查 `doveloop_review_diff` | 通过，118 个文件全部在范围内，状态转为 reviewing |
| 2026-09-19 | 范围变更：产出迁入本 FRS 包，goal 缩短，`featuresDir` 改为 `docs/features` | 用户批准；验收项与验证 ID 没有变化 |
| 2026-09-19 | 重整后的云端范围审查 | 通过，124 个文件全部在范围内，没有越界。总需求包的 6 个文件单独审查，同样通过 |
| 2026-09-19 至 09-20 | 内容评审：三个互相独立的只读审阅，分别核对决策清单的事实、四份设计文档对现有代码的描述、spike 与拓扑的结论和安全设计；主笔逐条复核后修订 | 原稿不能批准。基线数字与 spike 的机制可信；决策清单与设计文档里有一批事实错误和设计缺口，已修订或登记为留给子需求的设计问题。详见 `REVIEW.md` |

**云端同步范围**

云端只接收 Markdown 与 HTML 文本，每次推送整包替换。

推送到云端的 6 份：README.md、DESIGN.md、FLOW.md、STATE.md、ACCEPTANCE.md、decisions.md。2026-09-19 首次推送，09-20 评审修订后重新推送。ADR 批准与交付证据登记之后的更新还没有推送，云端以 09-20 的 decision 记录与 09-21 的 trace 记录为准；文档在需求转为 delivered 时重推一次最终版本，避免整包推送两次。用户需要在 Studio 里逐条决定的内容都在 decisions.md 里。

只保存在 Git 里的 14 份文本：REVIEW.md、architecture.md、dsh-reuse.md、topology.md、spike-report.md、tool-catalog.md、rules-as-skills.md、review-ux-gaps.md、verification-plan.md、baseline/engineering.md、baseline/human-work.md，以及 baseline/tasks 下三类任务各一份 rule.md。JSON、CSV 与图片云端不接收，同样只在 Git 里。

没有全部推送的原因：`doveloop_push_feature_documents` 每次整包替换，内容要由 agent 在一次工具调用里逐字发出，没有从磁盘读取的推送方式。本包的文本合计约 250 KB，超出一次调用能可靠发出的量。这一点已作为 DoveLoop 的改进项反馈，建议增加从磁盘读取的推送命令。

**等待用户决定**

1. 已完成：2026-09-20 用户批准全部 16 条 ADR。2026-09-21 用户补充了事实：生产环境提供 Redis，只用在确实依赖缓存性能的场景；不需要 BUC；`deploy-sae.yml` 在 GitHub 上已被手动停用，计划在 01 里删除。补充内容记在 `decisions.md` 的 ADR-6 与 ADR-16 下。生产的实例数还不清楚，不影响已批准的方案。
2. 已完成：2026-09-21 用户同意提交 00 的产出。
3. 安排人工计时试验，或提供过往的耗时记录，用来填 F2 的实测值。
4. 批准把 `.doveloop/verifications.json` 加入 03 至 07 的 scope.include，否则这 5 个需求无法在交付前注册自己的验证 ID。详见 `verification-plan.md` 的范围缺口一节。
5. 在 Studio 确认退役两条已被取代的需求：DC_P2_05_AGENT_WORKSPACE_UI 与 DC_P2_07_ANALYSIS_AGENT。

**发现并移交的产品缺陷**

00 的范围禁止修改产品代码，下列问题只记录不修复：

| 缺陷 | 影响 | 去向 |
| --- | --- | --- |
| 同一标签页连续编辑到第 3 次后页面失去响应，过程中没有任何对话框 | 阻断人工修正 agent 结果的主流程 | P0，独立缺陷；修复后由 01 的 e2e-smoke 加入连续编辑用例 |
| 经 API v1 创建的图片字段没有图片组件，画布按文本渲染 | 经 API v1 建的项目默认看不到图片 | 02 的字段类型内核，04 的工具契约一并校验 |
| 离开项目页面总是弹出确认，不判断是否有未保存修改 | 审查时频繁切换被打断 | 03 的 realtime adapter 提供未同步状态 |
| SSE 接口 `/api/projects/{id}/events` 信任查询参数里的 userId，不校验身份与项目成员关系 | 任何人都能订阅任意项目的事件流，事件里含单元格的值 | 独立安全缺陷；03 的前置条件 |
| WebSocket 的 join 只校验令牌与 userId 一致，不校验项目成员关系，客户端负载原样转发 | 任何登录用户都能加入任意项目的房间，收到别人的编辑内容 | 独立安全缺陷；03 的前置条件 |
| 单格写入接口只校验项目访问权，不校验编辑权限，行与字段也不限定在该项目内 | viewer 角色可以写入单元格 | 独立安全缺陷 |
| Python 执行器与 App 同容器，能读到 App 的全部密钥；没有鉴权；超时不生效，失控的代码永不返回 | agent 触发的工作流与 Python 字段都经过它 | ADR-9；超时缺陷应先修 |
| 部署文档推荐的合并模式启动的是 `server/custom-server.ts`，它的消息协议与前端没有重合 | 合并模式下实时协作很可能不工作，没有实际运行验证 | 03 只保留一个 WebSocket 实现 |
| `.github/workflows/deploy-sae.yml` 是一份已失效的部署配置：在 GitHub 上是手动停用状态，最后一次运行在 2025-12-06，引用的两个 Dockerfile 已不存在 | 现在不会触发部署；留着容易让人误以为 push 到 main 会自动上线，重新启用会直接失败 | 01 处理，见 ADR-4 |
| 文件读取接口 `/api/files/{key}` 不校验身份与项目权限，见 `tool-catalog.md` 的 FC1 | URL 出现在单元格值、导出与分享里，被移出项目的成员仍能读取 | 独立安全缺陷，已单独登记；04 的 `dc_read_attachment` 不依赖这些 URL |

**已知限制**

- 性能数字来自本机回环网络与生产构建的 `next start`，没有节流，与容器内 standalone 服务的差异没有测量。测量时用的是双服务形态，WebSocket 服务是 `server/websocket-server.ts`；生产推荐的合并模式没有测。
- 基准数据集在测量前发现 2 个单元格被之前的稳定性探针改动，脚本已用 replace 导入恢复并逐格复核 18000 个单元格。
- dsh 是开发预览版。结论只对锁定的 0.1.5-rc.2 成立，升级版本需要重跑 spike。
