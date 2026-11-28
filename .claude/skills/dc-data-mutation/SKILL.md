---
name: dc-data-mutation
description: 在 Data Canvas 中新增或修改服务端数据写入、单元格/行/字段变更、项目复制、工作流写回、导入导出、持久锁或权限校验时加载本技能，确保严格遵循 contracts + operations 唯一写入核心范式。
---

# Data Canvas 服务端数据写入范式（唯一写入核心）

依据跨需求架构决策 `DC-D01` 与 `DC-D05`（见 `docs/DECISIONS.md`），服务端一切业务数据变更（尤其是 `CellData`、`Row`、`Field`、`CellLock`、`Project` 状态）必须通过 `src/lib/operations/**` 执行，确保人类界面、API v1、工作流与内置 Agent 共享完全一致的权限、持久锁、乐观锁版本与实时广播语义。

## 标准四步实现路径

1. **定义或复用单源 Zod 契约（`src/lib/contracts/**`）**
   - 请求入参、冲突详情结构与返回值 Schema 统一定义在 `src/lib/contracts/` 下（Zod 4），不在路由处理器中手写松散解析。
   - 若涉及 API v1 公开接口，同步在 `src/lib/openapi/schemas/` 注册，保持 OpenAPI 文档、内部类型与 MSW 测试处理器同源。

2. **在 `src/lib/operations/**` 实现领域操作**
   - 接收强类型 `OperationContext`（由 `src/lib/operations/context.ts` 构造，承载经服务端鉴权确认的 `projectId` 与 `actor`：`user` / `apiKey` / `workflow` / `agent`）。
   - **第一步：服务端权威鉴权**：调用 `await authorize(ctx, '<action>')`（`src/lib/operations/authorize.ts`），绝不信任请求体或 Query 传入的 `userId` / `role`。
   - **第二步：作用域与持久锁校验**：校验目标 `rowId` / `fieldId` 归属当前 `projectId`（跨项目引用统一抛 `foreignReference`）；对用户与 Agent 写入执行持久锁检查（`cellLockedFor` / `projectLock.ts`）。
   - **第三步：事务写入与乐观锁版本递增**：单元格值写入必须维护 `CellData.version`（新建为 `1`，更新 `{ increment: 1 }`）；携带 `expectedVersion` 时执行条件更新，版本不匹配时返回结构化冲突详情而非静默覆盖。
   - **第四步：缓存失效与事务后广播**：在同一逻辑链路更新 `project.updatedAt`（驱动 ETag 失效），并在事务提交后调用 `publish(ctx, ...)` 发布实时协作事件（严禁在未提交事务内提前广播脏状态）。

3. **保持路由与调用入口极薄（`src/app/api/**`、工作流、Agent 工具）**
   - HTTP 路由只做四件事：解析请求 → 构造 `OperationContext` → 调用 `src/lib/operations` → 用 `src/lib/operations/http.ts` 将 `OperationError` 映射为标准状态码（`401`/`403`/`404`/`409`/`422`/`423`）。
   - `arch-boundaries` 门禁（基线为 `0`）强制拦截 `src/lib/operations/**` 之外任何对 `cellData` 的写方法调用或涉及 `"CellData"` 的原生 SQL。

4. **先失败后通过（Fail-to-Pass）契约与权限矩阵验证**
   - 在 `tests/api/*.api.ts` 或单元用例中覆盖四类必测边界：
     1. 角色矩阵（`owner` / `editor` 允许、`viewer` 拒绝返回 `403`）。
     2. 跨项目 ID 注入拦截（返回 `400`/`404` 而非越权读写）。
     3. 持久锁拦截（非持锁协作者或 Agent 写入返回冲突/锁定错误）。
     4. `expectedVersion` 过期时的乐观锁冲突保护（返回 `409` 及最新服务端值）。
   - 完成后执行 `npm run check`；修改了 API 或 `operations` 行为时同步运行 `npm run test:api` 实证通过。
