# DC Agent 框架层选型与架构：以 Pi-agent Core 替代 DeepSeek Harness

> Status: draft（2026-11-26 起草，待用户批准后进入 P1/P2 实施）
> Feature Key: `DC_PI_AGENT_ARCHITECTURE` · Level: program
> Parent: `DATA_CANVAS_PHASE2_FRONTEND_REFACTOR`
> 替代关系：本包替代 `../20261106_DC_DSH_FUSION/` 中以 DeepSeek Harness（DSH）为主运行时的方案（D1、D4、D5、D7）以及 `00` 的 ADR-7、ADR-13；完整保留工具契约归 DC（D2）、先建 Agent 通道再做前端阶段 C 迁移（D3）、认证加固前置（D6）以及 `operations` 唯一写入者与 ChangeSet 审阅模型。

## Problem

当产品核心重新明确为**“单人 / 多人协作构建一个 Project 下的数据”**时，以 DeepSeek Harness（DSH）作为主运行时暴露出结构性错配（实证均见 `../20261106_DC_DSH_FUSION/dsh-rebaseline.md`）：

1. **单机主应用假设与多人 Web 协作冲突**：DSH 源码只有 `owner` 一个主体、附件跨会话可读、无多租户模型；为避免每用户起独立容器的重型合部署，旧方案被迫退回“本机装 Node 24.9+ 与 DSH + 两个浏览器标签页割裂操作”（D1/D5），把非技术数据协作者挡在门外，也割裂了表格选区、筛选视图与对话上下文。
2. **批处理控制力与审批粒度不足**：DSH SDK 不支持中途取消（`abort`），审批仅支持单次 `ask`/`never` 且不带工具参数，无法支撑“批量处理 200 行时发现规则理解偏差 → 立刻停止或纠偏（`steer`）”的核心构数场景。
3. **数据外发与模型锁定风险**：DSH 默认随请求上传 `dsh_session_log`（含单元格内容，单次最高 8 MiB）与插件清单，且深度绑定 DeepSeek 生态；`web_fetch` 不屏蔽私网。
4. **上游稳定性与适配债过重**：DSH 仍是 pre-stable 开发者预览（5 周 119 份升级指南、0.2.1→0.2.2 有 53 项破坏性变更），需要额外维护 Cordis 插件包、令牌中转、跨进程 ChangeSet 归组与 S6 的容器网关/出口代理体系。

## Goal

将 Data Canvas 的 Agent 框架层确立为**内嵌式多租户运行时**，基于 `@earendil-works/pi-agent-core` + `@earendil-works/pi-ai`（MIT 协议，稳定 1.x，Node >= 22.19）：

- **DC 始终是主应用**：协作者打开同一个 Project 网页即可使用嵌入式 Agent 侧栏，表格选中行/列/当前筛选视图直接注入上下文，零本地安装门槛。
- **原生多用户协作**：每个 `(projectId, userId)` 运行是 Node.js 进程内的轻量 `Agent` 实例，会话与 ChangeSet 全部落 PostgreSQL，无需每用户起容器；A 触发的任务，B 可实时看到进度、Diff、审阅并整批撤销。
- **精细运行控制**：原生支持 `beforeToolCall` 带参数阈值审批、运行中 `abort()` 停止与 `steer()` 纠偏、多模型自由切换（DeepSeek / OpenAI / Anthropic / Google 等）、零默认遥测外发。
- **保留外部生态退路**：同一份 Zod 工具契约同时生成内置 Pi 工具与薄 MCP Server 出口，外部极客用户仍可用本机 DSH / Claude Code / Codex 接入 DC。

## Non-Goals

- 本包不改产品代码（`src/**`、`server/**`、`prisma/**`、根目录 `package.json` 均不变更）。仅包含设计文档与隔离在 `spikes/pi-agent-core/` 的离线验证脚本。
- 不引入面向本地 Shell 编程的 `pi-coding-agent`（不向 Agent 暴露宿主机 `bash` / `write` / `edit` 文件系统工具）；代码数据处理继续复用 DC 既有的隔离 `python-executor`。
- 不自建复杂的多 Agent 编排平台或独立审批工单系统；审阅继续留在 DC 现有表格与画布视图中。
- 不删除 `20261106_DC_DSH_FUSION/` 历史包，保留其 `dsh-rebaseline.md` 作为选型切换的事实依据。

## Deliverables

| # | 产出 | 位置 | 验收项 |
| --- | --- | --- | --- |
| 1 | 架构决策记录（P-D1 至 P-D7）与对 DSH/00 的替代矩阵 | [decisions.md](./decisions.md) | F1 |
| 2 | 目标架构、模块边界、数据模型草案、工具契约与重排后的分阶段路线 | [DESIGN.md](./DESIGN.md) | F2 |
| 3 | 多人协作构数端到端流程、审批/中断/纠偏与失败回滚时序 | [FLOW.md](./FLOW.md) | F3 |
| 4 | 隔离验证 Spike（P1–P7 全通过，基于 `@earendil-works/pi-agent-core@1.6.1`） | [spikes/pi-agent-core/check.mjs](../../../spikes/pi-agent-core/check.mjs) | F4 |
| 5 | 父级二期总包与 `02` 状态同步 | `../20260903_DATA_CANVAS_PHASE2_FRONTEND_REFACTOR/`、`../20260914_DC_P2_02_DATA_LAYER/STATE.md` | F5 |
