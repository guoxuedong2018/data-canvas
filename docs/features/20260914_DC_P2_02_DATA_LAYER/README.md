# 数据层与领域内核：operations 核心、共享契约、查询层与字段类型注册表

> Status: executing，2026-09-24 用户批准（“全部按建议”），2026-09-30 开工
> Feature Key: `DC_P2_02_DATA_LAYER`
> Parent: `DATA_CANVAS_PHASE2_FRONTEND_REFACTOR` · Milestone: M1 · 数据与实时骨架 · 依赖 `DC_P2_01_QUALITY_GATES`
> 现状调研：2026-09-24，commit 1949886（PR #5 未合并）· 执行者: Claude

## Problem

1. **写入没有唯一入口。** 服务端有 24 处直接写 CellData，分散在 15 个文件。单元格写入“最后写入者胜”，`CellData.version` 从来没有递增或比较过，而 API v1 的契约已经把 version 公布给调用方。持久锁只在浏览器里判断。
2. **整项目 PATCH 会删除重建全部数据。** 界面导入、历史回滚与找回都走 `PATCH /api/projects/[id]`：先删全部字段（级联删除全部单元格），再删全部行（级联删除工作流任务，重置 version，丢掉 metadata），再按客户端拼出的快照重建。编辑者可以直接调用它，而界面并不允许编辑者这样做。
3. **权限规则两套且互相矛盾。** 界面只允许 owner 增删行与字段、导入；服务端对 owner、editor、admin 一律放行；API v1 的导入要求 editor。`cells/metadata` 只校验登录，不校验项目成员，也不校验行与字段属于该项目，任何登录用户都能写任意项目的单元格 metadata。
4. **单体 store 同时承担服务端缓存与界面状态。** `src/lib/store.ts` 2978 行，61 个文件使用它，28 处不带 selector 整库订阅。项目列表与当前项目是同一份缓存；行数据有三份副本（store、TableViewV2 本地行、乐观更新表）；字段与行的广播在服务端写入之前发出，写入失败时协作者已经收到；作者会因为自己的事件整项目重载。
5. **字段类型逻辑散落各处。** 16 种字段类型的解析、格式化、渲染与编辑器选择分散在表格列定义（25 个分支）、画布（28 个分支）、分享页（12 个分支）与十几个组件里，同一件事有多份实现，服务端各路由的值序列化也不一致。
6. **内部 API 没有任何契约。** 内部路由都不用 Zod，客户端 `api.ts` 的返回值多是 `any`。

## Goal

建立服务端唯一写入者与共享契约，用查询缓存与状态切片取代单体 store，并用字段类型注册表统一 16 种字段的能力；除修正的缺陷外用户可见行为不变，对外 API 向后兼容。

## Non-Goals

- 不改实时传输。WebSocket 与 SSE 的替换、事件信封、重连回放、临时锁都属于 03；02 只让事件在提交后发出并带上 actorId、opId 与 version，客户端据此精确更新缓存。
- 不建 ChangeSet 与 CellChange 表。它们归 04；02 的核心在每次写入都带着 actor 与来源，04 在同一处落库。
- 不改 Prisma schema，不加迁移。version 列已存在，初值 1 就是合法的起点。
- 不改 `collaborationManager.ts`、`offlineQueue.ts`、`useSyncFallback.ts`，它们归 03。离线回放不带期望版本，按“无期望版本写入”处理。
- 不修 01 钉住的 B1（“支持”按钮遮住“分析”标签）与 B2（图表配置面板丢改动），它们分别属于 05 与 06。
- 不改 API v1 的请求与响应格式。

## Deliverables

| # | 产出 | 位置 | 验收项 |
| --- | --- | --- | --- |
| 1 | 内部资源与路由的 Zod 契约，类型化且校验响应的 `api.ts` | `src/lib/contracts/**`、`src/lib/api.ts` | F3、T5 |
| 2 | operations 核心：单元格、行、字段、视图、导入、回滚、metadata、状态、成员的写入；角色与持久锁校验；提交后发布事件 | `src/lib/operations/**` | F4、F5、T4、T5 |
| 3 | 内部写入路由改为“校验契约 → 调核心 → 返回”；整项目 PATCH 只剩元数据；新增导入、回滚、导出路由 | `src/app/api/projects/**` | F5、T4、T5 |
| 4 | API v1 服务改为调用核心，契约不变 | `src/lib/openapi/services/**` | T4 |
| 5 | 字段类型注册表 | `src/entities/field-types/**` | T3 |
| 6 | 查询层：TanStack Query 的查询、变更、乐观更新与实时事件接入 | `src/lib/queries/**`、`src/app/ClientBody.tsx` | F2、T2、T4 |
| 7 | 客户端状态切片：会话、界面、撤销、筛选 | `src/lib/state/**` | F2、T1 |
| 8 | 61 个消费文件迁移；删除 store.ts、optimisticUpdateManager.ts 与 TableViewV2 的本地行副本 | `src/components/**`、`src/app/**` | T1、T2 |
| 9 | feature 级错误边界与 Suspense | `src/components/**` | F3 |
| 10 | api-contract 验证与门禁收紧：分层边界新规则、行数与边界基线下调 | `tests/api/**`、`scripts/gates/**`、`.doveloop/baselines/**`、`.doveloop/verifications.json` | T1、T2、T4、T5 |

## 需要显式批准的事项

1. **新增依赖 `@tanstack/react-query`（^5）。** ADR-2 已选定，依赖批准按约定放在 02。
2. **D1 权限规则。** 见 DESIGN.md 的 Decisions。推荐：行的增删对 editor 开放，与 API v1 的导入权限对齐；字段结构（增删字段、调整顺序）与替换式导入仍只允许 owner；服务端按这张表强制执行。界面上 editor 会多出增删行的入口，这是一处用户可见的变化。
3. **D2 导出改到服务端生成。** 导出由服务端用 exceljs 生成并下载，客户端不再打包 exceljs；导入仍由客户端解析文件（保留 `.xls` 支持）、服务端经核心执行。
4. **D3 冲突时的界面。** 保存遇到版本冲突时，编辑器保持打开并换成最新值，提示里给出你刚才输入的内容和“用我的值覆盖”按钮。
5. **scope 涉及服务端路由。** `src/app/api/projects/**` 与 API v1 服务进入范围；原合同排除了它们，但 00 的架构评审把 operations 核心定为 02 的交付物。
6. **开工时补充的范围（2026-09-30 用户批准）。** `src/app/api/execute/**`：AI 与 Python 执行路由直接写单元格，改为经核心写入，所有单元格写入都递增版本、校验锁与权限；`playwright.config.ts`：给 api-contract 验证加 `api` 项目。工作流的 `jobProcessor.ts` 与 `workflowJobEnqueue.ts` 仍归 03，由 03 改调核心。
7. **阶段 A 检查点的决定（2026-10-06 用户批准）。** scope 加入 `docs/TESTING.md`（门禁表补 api-contract 与新的边界规则）；API v1 的替换式导入按 D1 只允许 owner，editor 的 Key 返回 `FORBIDDEN`。

## Readiness Checklist

- [x] FRS.json 的 scope.include 列出允许修改的边界，包含本包目录。
- [x] DESIGN.md 覆盖复用分析、工作包、范围、数据与接口、执行顺序、风险与决策。
- [x] FLOW.md 覆盖执行流程、写入与冲突的系统流程、失败路径。
- [x] STATE.md 覆盖需求状态、单元格写入状态与迁移检查点。
- [x] ACCEPTANCE.md 逐条列出验收场景，全部为 Pending。
- [x] 用户批准本需求与上一节的事项：2026-09-24，全部按推荐方案。
- [x] 01 已 delivered（依赖门）：2026-09-30。

## File Navigation

| File | Purpose |
| --- | --- |
| FRS.json | 机器可读的合同，与云端逐字段一致 |
| README.md | 问题、目标、非目标、产出清单、需要批准的事项 |
| DESIGN.md | 复用分析、工作包、范围、数据与接口、执行顺序、风险、决策 |
| FLOW.md | 执行流程、写入与冲突流程、失败路径 |
| STATE.md | 需求状态、单元格写入状态、迁移检查点 |
| ACCEPTANCE.md | 验收场景、验证映射、评审记录 |
