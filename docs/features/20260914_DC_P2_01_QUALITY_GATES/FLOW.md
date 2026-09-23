# 底座与门禁：测试安全网、CI、棘轮、React 19 与代码切分 - Flow

## Builder Flow

用户参与四个点：批准需求、合并 PR #5、合并格式化的 PR、人审交付。另有一项可选的仓库设置。其余由 agent 完成。

```mermaid
flowchart TD
  A[用户审阅本包] --> B{批准?}
  B -- 否 --> A
  B -- 是 --> C[等 00 delivered 且 PR #5 合并，从最新 main 拉分支]
  C --> D[1 底座清理]
  D --> E[2 Biome 对齐与机械修复，单独一个提交]
  E --> F[用户合并格式化 PR，其他工作从它之后拉分支]
  F --> G[3 单元测试底座 4 端到端冒烟 5 视觉基线]
  G --> H[6 React 19 升级，安全网全部通过且不改基线]
  H --> I[7 性能首次采样 8 按需加载与包体预算]
  I --> J[9 棘轮与边界 10 聚合审计与统一入口]
  J --> K[11 CI 工作流，CI 生成 linux 视觉基线与性能基线]
  K --> L[CI 连续 5 次通过，交付 commit 上逐项 doveloop verify]
  L --> M[云端范围审查，用户人审，delivered]
  M --> N[可选：用户在 GitHub 把 ci 设为 main 的必过检查]
```

## System Flow

本地运行 `npm run gates`：

```mermaid
sequenceDiagram
  participant D as 开发者或 agent
  participant R as run-all.mjs
  participant S as serve.mjs
  participant DB as data_canvas_e2e
  participant A as Next 3100 与 WS 3101
  participant P as Playwright 与性能脚本
  D->>R: npm run gates
  R->>R: typecheck、base-hygiene、biome-ratchet、size-ratchet、arch-boundaries、unit-tests
  R->>S: 准备被测环境
  S->>DB: 拒绝 data_canvas；迁移；清空并写入种子
  S->>A: next build 一次，起 next start 与 WebSocket 服务
  R->>R: bundle-budget 读取同一份构建产物
  R->>P: e2e-smoke、visual-regression、perf-baseline
  P->>A: 浏览器访问被测服务
  R->>S: 停止服务
  R->>R: program-audit-progress
  R-->>D: 汇总表：每个门禁的结果、耗时；失败项给出规则、文件、行号与单跑命令
```

CI 的流程相同，区别只在环境：数据库是 Postgres 服务容器，浏览器与中文字体现装，最后多一步 DoveLoop 范围审查，失败时上传 Playwright 报告。

基线只能往好的方向动：

```mermaid
flowchart LR
  X[门禁读取 .doveloop/baselines 下的基线] --> Y{实测值}
  Y -- 变差 --> Z[非零退出，指出规则与文件]
  Y -- 持平 --> OK[通过]
  Y -- 变好 --> U[通过，并提示运行 --update 下调基线]
  U --> V[--update 只接受下调，基线文件随同一个 PR 提交]
```

## Failure Paths

| Failure | Visible behavior | Recovery |
| --- | --- | --- |
| 数据库名是 `data_canvas` | `serve.mjs` 与种子脚本拒绝运行并说明原因 | 把 `DATABASE_URL` 指向 `data_canvas_e2e` |
| 3100 或 3101 端口被占用 | 启动前检查，报出占用的进程 | 结束占用的进程，或用环境变量换端口后重新构建 |
| 本地没有 Postgres，或没有 `data_canvas_e2e` | 需要数据库的门禁标为 blocked，其余照常运行，退出码非零 | 按 `docs/TESTING.md` 建库 |
| Biome 某条规则的计数上升 | 列出该规则新增的诊断：文件、行号、规则名 | 修掉新增的问题。基线不允许上调 |
| 巨型文件变长，或新文件超过 600 行 | 给出文件、基线行数与当前行数 | 拆分，或把新增内容放到新文件里 |
| 新增了分层违规 | 给出文件、行号、违反的规则，以及应该走的替代入口 | 改为经数据层或实时客户端访问。基线里的旧违规不受影响 |
| 首屏 chunk 或 First Load JS 超预算 | 列出超限的 chunk 与其中最大的几个模块 | 把重的依赖改为按需加载 |
| 端到端用例失败 | 保留 trace、截图与录像，汇总表给出单跑该用例的命令 | 先本地单跑复现；确认是产品缺陷则登记并用预期失败钉住，不删用例 |
| 预期失败的用例意外通过 | 门禁失败，提示该缺陷可能已修复 | 确认后去掉预期失败的标记 |
| 视觉差异 | 输出差异图 | 无意的变化就修代码；有意的变化更新基线图片，并在 PR 里附前后对比，由用户确认 |
| CI 上性能的相对阈值超限 | 离散度在限内时失败；离散度过大时只报告 | 本地按同一口径复测；确认退化就修，确认是机器波动就在 perf.json 里记录 |
| React 19 升级后用例或截图不通过 | 第 6 步停住，不更新任何基线 | 定位是类型修正引入的行为变化还是库的兼容问题，修到原基线通过为止 |
| 机械修复的提交无法在父提交上重放 | 验收不通过 | 丢弃该提交，重新只用 `biome check --write` 生成 |
| `npm ci` 因为 peer 依赖失败 | 安装失败 | 查明冲突的包并解决，不允许加 legacy-peer-deps 或 force |
