# 设计与基线：目标架构、agent 运行时与验收口径 - Flow

## Builder Flow

人只在四个点上参与：批准开工、提供计时试验、审阅并批准 ADR、同意提交与人审。其余由 agent 完成。

```mermaid
flowchart TD
  A[用户批准 00 开工] --> B[agent 恢复 .doveloop 工作区并绑定云端项目]
  B --> C[采集工程基线]
  B --> D[核对 dsh 与现有代码，撰写设计文档]
  D --> E[构建并运行合部署 spike]
  E --> F[把 spike 结论回填到拓扑与复用边界]
  C --> G[生成验证计划与云端 FRS 导出]
  F --> G
  G --> H[运行设计审计与云端范围审查]
  H --> I{通过?}
  I -- 否 --> D
  I -- 是 --> J[用户审阅文档包，逐条批准或驳回 ADR]
  J --> K[用户同意提交]
  K --> L[在交付 commit 上运行两项可信验证并登记证据]
  L --> M[用户人审批准]
  M --> N[delivered]
  B -.-> T[用户安排人工计时试验]
  T -.-> U[用评分脚本计算每百行人工分钟数，写入 human-work.json]
  U -.-> L
```

人工计时试验不阻塞 00 的其余产出。F2 验收的是口径是否齐全，实测值在试验完成前保持 blocked。

## System Flow

```mermaid
flowchart LR
  subgraph Baseline[工程基线采集]
    COL[collect-engineering-baseline.mjs] --> TSC[tsc / biome / next build]
    COL --> APP[next start :3100]
    COL --> WS[websocket-server :3001]
    COL --> CDP[无头 Chrome，经 CDP]
    APP --> PG[(隔离库 data_canvas_p2_baseline)]
    CDP --> APP
  end
  subgraph Spike[合部署 spike]
    CHK[spikes/dsh-codeploy/check.mjs] --> DC[next start :3190]
    CHK --> CMP[docker compose]
    CMP --> GW[gateway]
    CMP --> RA[dsh-alice]
    CMP --> RB[dsh-bob]
    CMP --> LLM[mock-llm]
    GW --> DC
    RA --> GW
    RB --> GW
    RA --> LLM
    RB --> LLM
    DC --> PG
  end
  subgraph Audit[审计与治理]
    AUD[check-phase2-design.mjs] --> PKG[本 FRS 包]
    AUD --> VER[.doveloop/verifications.json]
    AUD --> PROP[verifications.proposal.json]
    MCP[DoveLoop 云端 MCP] --> PKG
  end
  COL --> PKG
  CHK --> PKG
```

运行时容器所在的内部网络访问不到 Data Canvas、数据库、公网和另一个用户的运行时，只能访问网关的作用域 API 与离线模型接口。

## Failure Paths

| Failure | Visible behavior | Recovery |
| --- | --- | --- |
| 没有设置隔离数据库 | 采集脚本的性能部分状态为 blocked，并写明原因 | 设置 `BASELINE_DATABASE_URL` 后重跑 |
| 指向了开发库 `data_canvas` | spike 检查以退出码 2 拒绝运行 | 换成隔离库 |
| 静态指标与上次不一致 | 采集脚本以退出码 2 结束，`staticIdentical` 为 false | 查明差异来源；差异来自采集方式时修脚本，来自代码时更新基线 commit |
| 页面在测量中失去响应 | 该样本记为失败，标签页关闭，看门狗到时终止子进程 | 每个样本新开标签页；稳定性探针单独记录卡死发生在第几次循环 |
| 基准数据集被之前的运行改动 | 测量前逐格核对发现不一致 | 脚本用 replace 导入恢复并复核，结果写入 `dataset.integrity` |
| Docker 守护进程没有运行 | spike 检查以退出码 2 结束，说明缺少的前置条件 | 启动 Docker Desktop |
| Docker Desktop 的 API 代理卡住容器启动 | `docker run` 无输出挂起，容器停在 Created | 设置 `SPIKE_DOCKER_HOST` 直连守护进程的原始套接字 |
| 基础镜像或 npm 源拉取失败 | 构建日志停在 load metadata 或 npm ci 报错 | 用 `SPIKE_NODE_IMAGE` 与 `SPIKE_NPM_REGISTRY` 指向可用的镜像源，版本仍由 lockfile 锁定 |
| 运行时打印启动地址后退出 | 环境启动检查失败，日志里是 HMR 插件报错 | 运行时的临时目录必须可执行，见 spike-report.md 发现 1 |
| 模型请求在发出前失败 | 会话没有回复，会话日志里是 REQUEST_EXTENSION | 每个挂载的插件都要有带名称与版本的 package.json，见 spike-report.md 发现 2 |
| 审计发现缺文件、缺章节或验证 ID 不一致 | 审计逐条打印 FAIL 与原因，非零退出 | 补齐产出；云端合同变化时重新导出 `frs-export.json` |
| 云端范围审查发现越界文件 | `doveloop_review_diff` 返回 outsideScope | 缩小改动，或向用户申请范围变更 |
| 会话因用量上限中断 | 后台任务标记为 stopped | 从摘要恢复，清理遗留进程与端口后继续 |
