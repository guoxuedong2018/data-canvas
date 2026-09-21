# 设计与基线：目标架构、agent 运行时与验收口径 - Design

本文说明 00 这条需求自己是怎么做的。二期的目标架构、拓扑、工具目录等设计内容是 00 的产出，分别在本包的 `architecture.md`、`topology.md`、`tool-catalog.md`、`rules-as-skills.md` 里，不在这里重复。

## Reuse Analysis

00 不允许改产品代码和依赖，所以全部工作都建在仓库已有的资产和零依赖的工具上。

| Area | Existing asset | Reuse strategy |
| --- | --- | --- |
| Domain | API v1 的项目、导入、导出接口；`prisma/init-data.sql` 的测试账号 | 基线数据集、人工基线任务与 spike 夹具全部经公开 API 创建，不直连数据库 |
| API / adapter | `next start` 的生产构建；`server/websocket-server.ts` | 性能测量直接启动这两个现有服务，连接隔离数据库 |
| UI / CLI | Chrome DevTools Protocol 加 Node 24 的全局 WebSocket | 浏览器自动化零依赖实现，不安装 Playwright 或 Puppeteer；测试栈由 01 引入 |
| Storage | 隔离数据库 `data_canvas_p2_baseline`；`LOCAL_STORAGE_DIR` 指向临时目录 | 不触碰开发库 `data_canvas`，不写仓库的 `uploads/` |
| Tests / guard | `.doveloop/verifications.json` 里已有的 typecheck、production-build、ui-static-check | 保留原有三项，交付前新增 phase2-design-audit 与 spike-codeploy-check |
| Governance | git `stash@{0}` 里的 `.doveloop` 配置 | 只取回配置、宪法、agent 说明与记忆；不取回 Codex 旧 FRS 包、`.codex`、`.doveloop/skills` |
| Agent runtime | deepseek-harness 0.1.5-rc.2 的官方 npm 包 | spike 锁定精确版本直接安装，不 fork，不改源码 |

## Approach

五条工作线，能用机器检查的都做成脚本：

1. **测量。** 采集脚本在固定 commit 上产出工程基线。静态指标必须重跑一致；性能指标每项不少于 10 个样本并保留原始样本。人工基线只定义口径、数据集、计时协议与评分脚本，数值留空。
2. **设计。** 基于对现有代码和 dsh 锁定版本的核对，写出前端与实时架构、复用边界、拓扑、工具目录、规则形态。每个模型附反例。
3. **用 spike 验证。** 合部署设计里风险最高的几个假设，用一个 docker compose 环境和一条检查命令实测，结论回填到拓扑文档。
4. **决策。** 把所有需要用户拍板的事项写成 ADR，每条给出备选与不批准时的替代方案。
5. **审计。** 验证计划覆盖全部子需求的验证 ID；审计脚本检查产出的存在、结构与覆盖，并比对云端 FRS 导出。

## Scope

允许修改：本包目录、`spikes/dsh-codeploy/**`，以及 `.doveloop/` 下的配置、宪法、`verifications.json`、`verifications.proposal.json`、`agents/`、`bootstrap/`、`memory/`、`scripts/`。

禁止修改：`src/**`、`server/**`、`prisma/**`、`agent/**`、`package.json`、`package-lock.json`、两个 docker-compose 文件、`.codex/**`、`.github/**`、环境变量文件、`.claude`、`.cursor`、`.vscode`。

2026-09-19 的范围变更：产出目录从 `docs/phase2/00-design-baseline/**` 改为本包目录，去掉了对 `.doveloop/features/**` 的排除，`featuresDir` 改为 `docs/features`。验收项与验证 ID 没有变化。

## Data Model Impact

- **产品数据模型：无变更。** `architecture.md` 里的 ChangeSet、CellChange、RowChange 与 `rules-as-skills.md` 里的 ProjectRule 都是草案。事件信封的扩展由 03 实施，变更集、作用域令牌与 ProjectRule 由 04 实施，届时各自申请 Prisma 迁移的批准。
- **隔离数据库：** 新增基准项目 `phase2-baseline-300x60`、人工基线抽取项目与三个 spike 夹具项目。采集脚本在测量前逐格核对数据集，不一致时用 replace 导入恢复。
- **本地治理记录：** 恢复 `.doveloop/memory/*.jsonl`；新增 `verifications.json` 的两个条目与 `verifications.proposal.json`。
- **云端：** 三条 trace 记忆；00 的合同与文档包。

## API / MCP / CLI Contract

产品 API 无变更。新增的都是仓库自有命令：

| 命令 | 用途 | 关键参数 |
| --- | --- | --- |
| `node .doveloop/scripts/collect-engineering-baseline.mjs` | 采集工程基线 | `--skip-build`、`--skip-perf`、`--compare <json>`、`--out <dir>`、`--render-only`；环境变量 `BASELINE_DATABASE_URL` 必填 |
| `node .doveloop/scripts/generate-human-baseline-tasks.mjs` | 生成三类人工基线任务的数据集与图片 | `--skip-images` |
| `node .doveloop/scripts/import-human-baseline-task.mjs <task>` | 把任务数据集导入本地实例 | `BASE_URL` |
| `node .doveloop/scripts/score-human-baseline.mjs <task> <csv>` | 按标准答案给人工结果评分 | 无 |
| `node .doveloop/scripts/capture-review-ux-screenshots.mjs` | 截取审查体验现状 | `BASE_URL` |
| `node .doveloop/scripts/check-phase2-design.mjs` | 设计审计，验证 ID `phase2-design-audit` | `--json` |
| `node spikes/dsh-codeploy/check.mjs` | 合部署 spike 检查，验证 ID `spike-codeploy-check` | `--keep`、`--evidence <dir>`；环境变量 `SPIKE_NODE_IMAGE`、`SPIKE_NPM_REGISTRY`、`SPIKE_DOCKER_HOST` |

脚本通过 `.doveloop/scripts/lib/feature-dir.mjs` 按 key 读取 FRS.json 来定位本包目录，不硬编码带日期的目录名。

## Execution Logic

```text
恢复 .doveloop 工作区，绑定云端 data-canvas 项目
在 commit 012802a 上采集静态指标，重跑比对必须一致
启动 next start 与 WebSocket 服务，连接隔离库
  核对 300×60 数据集，逐样本新开标签页测量，保留原始样本
核对 dsh 0.1.5-rc.2 的源码与文档，写复用边界与拓扑
盘点现有 API 与 Zod schema，写工具目录与规则形态
构建 compose 环境，运行 C1 到 C5 检查，回填拓扑结论
从云端读回 9 个需求的合同，生成验证计划与导出
运行设计审计，云端范围审查
等待用户审阅、批准 ADR、同意提交
在交付 commit 上运行两项可信验证，登记证据
```

## Risks

| Risk | Level | Mitigation | Verification |
| --- | --- | --- | --- |
| 性能数字不可复现，后续需求无法对照 | 高 | 固定数据集与 seed；每样本新标签页；不少于 10 个样本；nearest-rank 百分位；保留原始样本与环境信息 | 审计用样本复算 p50 与 p95 |
| 静态指标随运行漂移 | 中 | Biome 改用 JSON 报告逐条统计；构建耗时移出静态区；`--compare` 不一致时非零退出 | engineering.json 的 `staticIdentical` 为 true |
| 误用开发库 | 高 | 采集脚本没有 `BASELINE_DATABASE_URL` 就拒绝测量；spike 检查拒绝名为 `data_canvas` 的库 | 脚本内置检查 |
| 人工基线被估算填充 | 高 | schema 规定未实测时状态为 blocked 且数值为 null | 审计检查 |
| dsh 是开发预览版，结论随版本失效 | 中 | 锁定版本与 commit；链接全部指向锁定 commit；spike 的依赖有 lockfile | 审计比对 spike 锁定版本与复用边界一致 |
| 产品缺陷污染测量 | 中 | 进入编辑与输入反馈每个样本重新加载页面；同页连续编辑单独作为稳定性探针记录 | engineering.md 的稳定性一节 |
| 审计通过被误读为内容正确 | 中 | 审计脚本与验证计划都写明只检查存在、结构与覆盖 | 人工审阅 |
| 本机 Docker 与网络环境不稳定 | 低 | 基础镜像、npm 源、Docker 地址都可用环境变量覆盖；前置条件不满足时以退出码 2 明确报告 | spike-report.md 发现 7 |

## Decisions

下表是 00 自身的方法决策。二期程序级的 16 条 ADR 在 `decisions.md`，那是唯一来源，总需求的文档只引用不复制。

| Question | Decision | Rationale |
| --- | --- | --- |
| 用什么驱动浏览器测量 | CDP 加 Node 全局 WebSocket，零依赖 | 00 不允许改依赖，Playwright 由 01 引入 |
| Next 16 不再打印 First Load JS，怎么得到 | 按 client reference manifest 与 build-manifest 去重求和，同时记录原始与 gzip 大小 | Turbopack 构建输出里没有这一列，01 的预算脚本沿用同一算法 |
| Biome 计数取自哪里 | JSON 报告逐条统计 | summary 报告只列部分规则，而且每次运行的分规则计数不一致 |
| 性能样本如何隔离 | 每个样本新开标签页 | 同一标签页连续编辑到第三次会让页面失去响应 |
| 百分位算法 | nearest-rank | 样本量小时可以由原始样本直接复算 |
| 人工基线的数值 | 不填，状态为 blocked | 历史只记录三类危险操作，单元格编辑不留历史，无法推导 |
| spike 用什么模型 | 离线模拟接口，按提示词指令回复一次工具调用 | 不调用外部模型，不使用真实凭据 |
| 启动令牌如何交给网关 | 每用户一个共享卷 | 网关不需要 Docker 权限；目标设计由运行时管理器读取容器日志 |
| 脚本如何定位本包 | 按 key 读取 FRS.json | 目录名带创建日期，key 才是稳定标识 |
| 发现的产品缺陷怎么处理 | 记录并移交，不在 00 修 | 00 的范围禁止改产品代码 |
