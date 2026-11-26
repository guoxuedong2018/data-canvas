# DC Pi-agent 架构 - Acceptance

## 验收项

| 编号 | 验收内容 | 判定标准 | 当前状态 |
| --- | --- | --- | --- |
| **F1** | 决策完备且替代关系清晰 | `decisions.md` 覆盖 P-D1 至 P-D7，逐条说明背景、备选、代价、重新评估条件，并明确对 `00`（ADR-7/13）与 `20261106_DC_DSH_FUSION`（D1~D8）的替代/继承关系 | ✅ 已完成 |
| **F2** | 目标架构与边界可执行 | `DESIGN.md` 给出内嵌多租户架构图、模块红线、工具契约与审批设计、会话持久化草案及重排后的 P0–P6 路线 | ✅ 已完成 |
| **F3** | 协作交互与异常路径完整 | `FLOW.md` 覆盖多人构数主流程、`beforeToolCall` 审批、`abort`/`steer` 控制及锁/权限/断连失败路径 | ✅ 已完成 |
| **F4** | 离线接入 Spike 实测通过 | `spikes/pi-agent-core/check.mjs` 在隔离环境中连续两次运行，P1–P7 全部通过，且不修改根目录 `package.json`、产品代码与数据库 | ✅ 已通过（2026-11-26，Node v24.6.0，7/7 连续两次 PASS） |
| **F5** | 上下游文档引用一致 | `20261106_DC_DSH_FUSION` 标记为 superseded；父级总包与 `02/STATE.md` 同步指向本包；静态门禁全部通过 | ✅ 同步完成 |

## Spike 实测日志摘录（2026-11-26）

命令：`cd spikes/pi-agent-core && node check.mjs && node check.mjs`

```text
P1_json_schema_ctx_stream: PASS
P2_beforeToolCall_approval: PASS
P3_mid_flight_abort: PASS
P4_mid_flight_steer: PASS
P5_json_session_persistence: PASS
P6_concurrent_multi_tenant: PASS
P7_image_attachment_tool_result: PASS
ALL 7/7 PI-AGENT-CORE SPIKE CHECKS PASSED
```

## 待用户确认事项

1. 确认批准 **P-D1 至 P-D7**（正式将 Agent 框架层由 DSH 切换为内嵌 `@earendil-works/pi-agent-core` + `@earendil-works/pi-ai`，取消 S6 每用户容器合部署）。
2. 确认 **P2 首批支持的模型后端**：优先只接 DeepSeek + OpenAI 兼容接口，还是同步开放 Anthropic / Google 等多供应商配置？
3. 确认 **P2 模型费用承载方式**：初期仅支持环境变量统一密钥（团队托管），还是同步做项目/用户级 BYOK？
