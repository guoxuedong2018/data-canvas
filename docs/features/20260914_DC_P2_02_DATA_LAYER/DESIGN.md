# 数据层与领域内核 - Design

现状事实来自 2026-09-24 的只读调研（commit 1949886），行号以该 commit 为准；写进本文的每一条都由主笔对照代码复核过。设计依据是 00 的 `architecture.md` 第 2、3、5.2、6 节与已批准的 ADR-2、ADR-12。

## Reuse Analysis

| Area | Existing asset | Reuse strategy |
| --- | --- | --- |
| 数据替换 | API v1 的 `dataImport.service.ts`：`replaceProjectData`（事务内、服务端生成快照、清理孤儿）、`createRowsWithCells`、`syncFieldsForReplace` | 提升进 operations 核心，界面导入与 v1 导入共用；去掉其中按行重复查询的二次方写法（816–822 行） |
| 导出 | `dataExport.service.ts`（exceljs，服务端） | 界面导出改走它，补上 `exportUtils.ts` 独有的负责人 id 转名字（52 行），客户端不再打包 exceljs |
| 状态与成员 | `project.service.ts` 的 `setProjectStatus`、`member.service.ts` 的 `addProjectMembers` | 提升进核心；修掉 v1 状态接口的双重发布（`project-updated` 与 `broadcastViaWS` 进同一条总线） |
| 幂等 | `idempotency.service.ts` | 核心的批量写入复用它 |
| 路由校验 | `withOpenApiRoute.ts`（Zod 校验的路由包装） | 内部路由用同样的模式做一个会话鉴权版本，不复制 v1 的 API key 逻辑 |
| 契约 | `src/lib/openapi/schemas/**`（字段类型枚举、字段定义、数据行） | 内部契约复用这些基础 schema，`FieldTypeSchema` 成为字段类型注册表的键 |
| 权限判断 | store 的 `canEditCell` 与 `getUserRole`（2845–2947 行）；`auth.ts` 的 `checkProjectAccess` | 核心的 `authorize` 按 D1 的矩阵实现一次，客户端的 selector 读同一张矩阵，不再各写一份 |
| 测试 | 01 的 Vitest、MSW、Playwright、种子与 `serve.mjs` | 新增的 api-contract 验证用 Playwright 的 request 客户端打真实服务，不起浏览器，复用 `serve.mjs` |

## Approach

### 工作包与顺序

按依赖顺序分三个阶段，每个阶段结束时 01 的冒烟与视觉基线必须全部通过，这是迁移的检查点。

**阶段 A：服务端（工作包 1 至 4）**

1. **共享契约**（`src/lib/contracts/**`）。项目、字段、行、单元格（value、version、metadata）、视图、成员、持久锁、历史条目，以及每条内部路由的请求与响应。单元格值在契约里统一为字符串，多值字段的序列化规则由字段类型注册表给出，修掉 `cells/batch` 把数组转成 `a,b` 的不一致（64 行）。`api.ts` 的每个函数返回解析后的类型；解析失败抛出带 schema 名的 `ContractError`。
2. **operations 核心**（`src/lib/operations/**`，只在服务端运行）。每个写操作的形态相同：
   ```text
   op(ctx, input) where ctx = { actor: { id, kind: 'user' | 'apiKey' }, projectId, opId }
     authorize(ctx, action)            // D1 的矩阵，一处实现
     在一个事务内：
       校验行、字段属于该项目
       校验持久锁（CellLock 表）
       写入；单元格 version 原子加一；给了 expectedVersion 时先比较，不一致抛 Conflict(current)
     提交后 publish(event with actorId, opId, version)
   ```
   - 单元格：`writeCells`（单格与批量同一实现）、`writeCellMetadata`。
   - 行：`insertRows`、`deleteRows`（删除时服务端记录 `delete_row` 历史，快照形态与现有找回逻辑一致）。行序是整数；`insertAfter` 在相邻两行之间没有空位时，把之后的行整体后移，不再写入 `(a+b)/2` 这种小数（现状 `rows/route.ts` 328 行会把小数写进 Int 列，且 310 行查找 afterRowId 时不限定项目）。
   - 字段：`addField`、`updateField`、`deleteField`、`reorderFields`。字段 id 由服务端生成（现状由客户端生成 `row-${Date.now()}` 一类的 id）。
   - 视图、状态、成员：从现有路由与 v1 服务提升。
   - `importRows`（追加或替换）与 `restoreHistory`：按行比较，未变化的行原样保留（行 id、version、metadata、工作流任务都不动），变化的单元格 version 加一，新增与删除按行进行。历史快照由服务端生成，不再接受客户端拼好的快照（现状 `history/route.ts` 164–234 行存的是客户端快照）。
   - 事件在事务提交后发布，并带上 actorId、opId、version；发布失败只记日志，不回滚已提交的写入（补偿策略归 03）。
3. **路由变薄**（`src/app/api/projects/**`）。每条内部写入路由只做三件事：用契约解析输入、调用核心、返回契约化的结果。`PATCH /api/projects/[id]` 只接受元数据（名称等），不再接受字段、行与视图；新增 `POST /api/projects/[id]/import`、`POST /api/projects/[id]/history/[entryId]/restore`、`POST /api/projects/[id]/export`。`cells/metadata` 经核心校验成员、角色与归属。
4. **API v1 服务改调核心**，请求与响应不变。v1 写入的 version 从此真正递增，这与 v1 已公布的契约一致。

**阶段 B：字段类型注册表（工作包 5）**

5. `src/entities/field-types/<type>.ts` 每种类型一个文件，注册表 `src/entities/field-types/index.ts` 以 `FieldType` 为键。每种类型提供：`parse`、`serialize`、`format`、`validate`、`compare`、`aggregations`、`filterOperators`、`TableCell`、`TableEditor`、`CanvasWidget`、`exportValue`，以及类型变更时的值迁移（现状在 `FieldConfigPanel.tsx` 881–902 行）。别名（`select`、`multi_select` 等）只在 `normalizeFieldType` 里映射，不进注册表。表格列定义、画布、分享页、筛选、聚合、导出、AI 提示构造都改为查注册表，删除各自的类型分支。

**阶段 C：客户端（工作包 6 至 10）**

6. **查询层**（`src/lib/queries/**`）。`QueryClientProvider` 放在 `ClientBody.tsx`。键与 00 的状态归属矩阵一致：`['projects']`、`['project', id]`、`['project', id, 'fields']`、`['project', id, 'rows']`、`['project', id, 'views']`、`['project', id, 'members']`、`['project', id, 'locks']`、`['project', id, 'history']`、`['project', id, 'visualize']`。列表与详情分成两个键，不再是同一份缓存。变更使用 TanStack Query 的乐观更新：写缓存、提交、失败回滚，取代 `optimisticUpdateManager`。单元格写入带上缓存里的 version 作为 expectedVersion。
7. **实时事件接入**（`src/lib/queries/realtime.ts`）。把两个页面里重复的 SSE 与 WebSocket 事件处理（`[projectId]/page.tsx` 132–243 行与 `page.tsx` 95–247 行）收成一个模块。事件带 opId：等于本端刚发出的 opId 时忽略；否则按事件类型精确改缓存（单元格事件写入对应格的值与 version，行事件增删对应行，字段事件使字段键失效）。不再因事件整项目重载。创建 EventSource 的代码从页面移到这个模块，03 替换传输时只改这里。
8. **状态切片**（`src/lib/state/**`，每个不超过 400 行）：`session`（当前用户与令牌）、`ui`（视图模式、选区、编辑态）、`undo`（按项目隔离的单元格撤销栈，切换项目时清空；现状是按用户的模块级单例，从不清空）、`filters`。权限是 selector：从成员查询、持久锁查询与 D1 矩阵计算，不存布尔值。
9. **迁移 61 个消费文件**。迁移期间保留一个与 `useAppStore` 同名的兼容层，内部转发到查询与切片，逐个文件替换为直接使用查询与切片的 hook；兼容层与 `store.ts`、`optimisticUpdateManager.ts`、TableViewV2 的本地行副本在交付前全部删除。先迁移使用最多的页面与表格：`TableView.tsx`、`CanvasView.tsx`、两个页面、`FieldConfigPanel.tsx`。
10. **错误边界与 Suspense**。Build、Review、Visualize、历史抽屉、导入导出对话框各有一个错误边界，捕获渲染错误、查询错误与 `ContractError`，给出重试按钮。
11. **门禁收紧**。分层边界增加三条规则：`src/components` 与 `src/app` 不得引用 `src/lib/store`（已删除）与 `src/lib/operations`（服务端专用），不得直接调用 fetch；行数棘轮下调并删去 `store.ts` 一行；边界基线里的 2 处 `new EventSource` 随工作包 7 清零。

### 修正的缺陷

F1 说“除修正的缺陷外行为不变”，修正的就是下面这些，每一条在 api-contract 或单测里有对应用例：

| 缺陷 | 位置 | 修正方式 |
| --- | --- | --- |
| metadata 可以跨项目写入 | `cells/metadata/route.ts` 47–66 行 | 核心校验成员、角色与归属 |
| 整项目 PATCH 删除重建，丢 version、metadata 与工作流任务 | `[id]/route.ts` 138–236 行 | 行级操作 |
| 服务端权限比界面宽 | `auth.ts` 308–315 行 | D1 矩阵在核心强制执行 |
| 广播早于写入 | store 929、1004、1106、1659、1885 行等 | 核心在提交后发布，客户端不再自己广播 |
| 行插入写入小数、查找不限项目 | `rows/route.ts` 310、328 行 | 整数重排、限定项目 |
| 批量写入把数组转成 `a,b` | `cells/batch/route.ts` 64 行 | 注册表统一序列化 |
| 取行数时下载全部行 | store 2174 行 | 查询层按需取数 |
| v1 状态变更发布两次 | `project.service.ts` 208–283 行 | 核心只发布一次 |
| 回滚到被截断的快照会删掉快照之外的行 | store `rollbackToHistory` 与整项目 PATCH | 服务端拒绝回滚被截断的快照（2026-09-30 实施时发现） |

## Scope

允许修改的路径见 FRS.json。要点：

- 服务端：`src/lib/operations/**`、`src/lib/contracts/**`、`src/app/api/projects/**`、`src/app/api/v1/projects/**`（只为改调核心，契约不变）、`src/app/api/execute/**`（AI 与 Python 的结果写入改调核心，2026-09-30 补入）、`src/lib/openapi/services/**`、`serverEvents.ts`、`projectCache.ts`。
- 测试配置：`playwright.config.ts` 增加 `api` 项目（2026-09-30 补入）；`docs/TESTING.md` 记录 api-contract 门禁（2026-10-06 补入）。
- 客户端：`src/lib/queries/**`、`src/lib/state/**`、`src/entities/**`、`src/components/**`、`src/hooks/**`、页面与 `ClientBody.tsx`。
- 删除：`src/lib/store.ts`、`src/lib/optimisticUpdateManager.ts`。
- 不改：`collaborationManager.ts`、`offlineQueue.ts`、`useSyncFallback.ts`、`server/**`、`prisma/**`、`.env*`、`.github/**`。

## Data Model Impact

不改 schema，不加迁移。

- `CellData.version` 从此由核心维护。现有数据全部是 1，直接作为起点，不需要回填。
- `Row.order` 继续是整数，插入时重排。
- 进程内缓存 `projectMetaCache`（5 秒）与行路由的 `accessCache`（10 秒）由核心在成员、视图与字段写入后主动失效；`invite/[token]/accept/route.ts` 不再从另一个路由文件导入缓存。

## API / MCP / CLI Contract

| 接口 | 变化 |
| --- | --- |
| `PATCH /api/projects/[id]` | 只接受元数据；带字段、行或视图时返回 400 |
| `PATCH /api/projects/[id]/cells` 与 `/cells/batch` | 请求可带 `expectedVersion`；冲突返回 409 与当前值、当前 version、更新时间；响应带新 version |
| `POST` 与 `DELETE /api/projects/[id]/rows` | 插入可一次多行（`{ rows, afterRowId }`），行 id 可由服务端生成，单行形式照旧；删除改为请求体 `{ rowIds }`，一次多行，历史由服务端记录 |
| `/api/projects/[id]/fields` | 新增时 `fieldId` 可省略，由服务端生成；删除改为请求体 `{ fieldId }`，历史由服务端记录；重排返回排好的完整顺序，请求里漏掉的字段保持相对顺序排在后面 |
| `POST /api/projects/[id]/import` | 新增。请求为客户端解析好的字段与行，模式为追加或替换；由核心按行比较执行 |
| `POST /api/projects/[id]/history/[entryId]/restore` | 新增。回滚与找回由服务端按快照执行 |
| `POST /api/projects/[id]/export` | 新增。服务端生成 xlsx；请求体可带 Build 视图筛选后剩下的行 id，所以用 POST（2026-09-30 实施时由 GET 改）；API v1 的 xlsx 与之共用工作簿生成，exceljs 不再进入浏览器 |
| 其余内部写入路由 | 路径不变；输入经契约校验，非法输入返回 400 与字段路径 |
| 事件 | 现有事件名不变，载荷增加 `actorId`、`opId`、`version` |
| API v1 | 请求与响应不变 |

验证：

| 验证 ID | 命令 | 映射 | 登记 |
| --- | --- | --- | --- |
| typecheck | `./node_modules/.bin/tsc --noEmit` | T1 | 已登记 |
| unit-tests | `./node_modules/.bin/vitest run` | F2、F3、T3 | 已登记 |
| e2e-smoke | `./node_modules/.bin/playwright test --project=smoke` | F1、F4 | 已登记 |
| visual-regression | `./node_modules/.bin/playwright test --project=visual` | F1 | 已登记 |
| api-contract | `./node_modules/.bin/playwright test --project=api` | F4、F5、T4、T5 | 02 交付前登记 |
| arch-boundaries | `node scripts/gates/arch-boundaries.mjs` | T1、T2 | 01 登记 |
| size-ratchet | `node scripts/gates/size-ratchet.mjs` | T1 | 01 登记 |
| biome-ratchet | `node scripts/gates/biome-ratchet.mjs` | T1 | 01 登记 |
| perf-baseline | `node scripts/gates/perf-baseline.mjs` | E1 | 01 登记 |

## Execution Logic

```text
前提：01 已 delivered；从最新的 main 拉分支
阶段 A  契约 → 核心 → 路由变薄 → v1 服务改调核心      检查点：冒烟、视觉、api-contract 通过
阶段 B  字段类型注册表，三个视图与导出改查注册表          检查点：冒烟、视觉、注册表单测通过
阶段 C  查询层 → 实时接入 → 切片 → 迁移 61 个文件 → 错误边界 → 删除 store 与兼容层 → 门禁收紧
                                                     检查点：全部门禁通过，性能不超过基线 1.25 倍
交付：PR 上全部门禁通过，用户审阅并合并
```

## Risks

| Risk | Level | Mitigation | Verification |
| --- | --- | --- | --- |
| 一次改动面太大，迁移中途长期不可用 | 高 | 三个阶段各有检查点，每个检查点合并一次；兼容层让文件逐个迁移 | 每个检查点的冒烟与视觉基线 |
| 权限收紧或放宽造成用户可见变化 | 高 | D1 由用户决定；变化写进 CHANGELOG；api-contract 覆盖矩阵的每一格 | api-contract 的权限用例 |
| 版本冲突在真实协作中频繁出现 | 中 | 冲突只在同一格被并发修改时发生；D3 的界面让用户一键覆盖 | 冒烟的协作链路与冲突用例 |
| 离线回放与 v1 不带期望版本，仍然是最后写入者胜 | 中 | 这是已知且有意的兼容行为，03 让离线回放带上版本 | api-contract 覆盖“无期望版本写入递增” |
| 按行比较的导入在大表上变慢 | 中 | 按行 id 与内容哈希比较，批量写入；用 5000×60 的数据测一次 | api-contract 的大表用例计时 |
| 事件精确更新漏掉某类事件，界面与服务端不一致 | 中 | 未识别的事件类型一律使对应键失效；冒烟的协作链路 | e2e-smoke |
| 与 Google 登录、鉴权加固的改动冲突 | 中 | 它们在 01 的格式化之后开工；02 不改 `auth.ts` 与登录相关路由 | 云端范围审查 |

## Decisions

| Question | Decision | Rationale |
| --- | --- | --- |
| 服务端状态库 | TanStack Query（ADR-2） | 乐观更新、失效与请求去重现成可用，替换自写的乐观更新表 |
| D1 权限矩阵（2026-09-24 用户批准） | 查看为 viewer 以上；编辑单元格、增删行、追加式导入为 editor 以上；增删字段、调整字段顺序、替换式导入、回滚为 owner 或系统管理员；持久锁对非锁定者生效 | 与 API v1 导入要求 editor 一致，保持对外兼容；字段结构影响全部成员，只给 owner。界面上 editor 会多出增删行入口 |
| D2 导入与导出（已批准） | 导入由客户端解析、服务端执行；导出由服务端生成 | 客户端保留 `.xls` 支持；exceljs 只在服务端，两条导出路径合一 |
| D3 冲突界面（已批准） | 编辑器保持打开并换成最新值，提示里给出用户的输入与“用我的值覆盖” | 不丢用户输入，也不静默覆盖别人 |
| version 语义 | 00 架构 5.2 节：每次写入加一；给了期望版本就先比较；没给就照常写入并加一 | 与 v1 已公布的 version 一致，也是 04 整次撤销的前提 |
| 事件在 02 的形态 | 现有事件名不变，只增加 actorId、opId、version | 信封与传输归 03；这些字段 03 的信封也需要，不是过渡代码 |
| 兼容层 | 迁移期间允许存在，交付前必须删除，门禁检查 | 逐文件迁移才能每步可验证；不跨需求存活 |
| 行序 | 整数，插入时重排 | 不改 schema；重排在一个事务里完成 |
| 修改字段配置（2026-09-30 实施时） | editor 以上 | D1 只把增删字段与调整字段顺序给 owner；现状界面允许 editor 修改名称、类型、宽度、配置、布局与固定，保持不变 |
| 行重排（2026-09-30 实施时） | 核心不提供 | 界面没有行拖拽入口，`store.reorderRows` 从未被调用；整项目 PATCH 不再接受行，它随之删除。以后需要时按插入的整数重排加一个操作 |
| 删除行、删除字段与持久锁（2026-09-30 实施时） | 删除一行或一列等于写其中的每一格：任一格对执行者锁定即 423 | 与单元格写入同一条规则，不另立规则；因此他人的列锁会挡住删行，他人的行锁会挡住删字段 |
| 视图、状态、成员的权限（2026-09-30 实施时） | 设置视图可见字段为 editor 以上；切换项目状态与管理成员为 owner 或系统管理员 | D1 未列出，沿用现有路由的规则；成员角色只接受 owner、editor、viewer（现状内部路由不校验角色） |
| 项目状态（2026-09-30 实施时） | 内部路由与 v1 同一实现：状态不变时不写入；切换时记一条 `status_changed` 历史，只发布一次 `project-updated` | 现状内部路由不记历史，v1 记历史但发布两次 |
| 导入与回滚的历史（2026-09-30 实施时） | 导入只记一条 `batch_update` 完整快照（导入前的项目）；回滚与找回记一条 `fields_only`；找回的字段追加到各视图的可见字段 | 现状导入时对话框与 store 各记一条（其中一条不可恢复）；找回时各视图的可见字段被重置为全部字段 |
| 改名事件（2026-09-30 实施时） | 改名发布新事件 `project-renamed`，切换当前视图仍发布 `current-view-changed` | 现状改名不发布事件，其他客户端要刷新才看到；新事件由阶段 C 的实时模块处理 |
| API v1 导入（2026-09-30 实施时） | 追加与按键更新在一个事务里完成，全部成功或全部不写；替换按 D1 只允许 owner，editor 的 Key 返回 FORBIDDEN（2026-10-06 用户确认）；完成后发布 `data-imported` | 现状逐行写入、失败时返回部分结果，替换对 editor 开放，已打开的页面收不到通知；请求与响应的字段不变 |
| AI 与 Python 字段的结果（2026-09-30 实施时） | 经核心逐行写入，带值发布；被他人锁定的格记为该行失败 | 现状直接写库、不看持久锁、不发布事件 |
| 导入与持久锁（2026-11-06 用户决定） | owner（含系统管理员）的导入越过他人的持久锁：替换、回滚只有 owner 能做，所以不查锁；owner 的追加与按键更新也不查锁。其他人的按键更新只要改动了被他人锁定的格（不存在的格当作空值），整次导入就被拒绝：内部返回 423，API v1 返回 `CONFLICT`。只匹配、不改动的格（例如键列）不受影响。追加只建新行，不涉及锁 | 导入是对整张表的操作，由 owner 负责；如果按格查锁，任何一把锁都会让替换导入无法使用。单格写入、删行、删字段仍对 owner 生效（2026-09-30 的规则不变），锁只有 owner 能建，所以挡住 owner 的只会是另一位 owner。Codex 在 PR #11 指出导入不查锁，此项补上 |
| 核心之外的单元格写入（2026-09-30 实施时） | arch-boundaries 新增规则 `no-cell-write-outside-core`（写方法与触及 `"CellData"` 的原生执行），当天的 6 处记入基线，只减不增 | 剩下的是工作流按钮状态（`src/lib/workflow/**`、`workflowJobEnqueue.ts` 归 03，三条取消路由与它们同属一套状态机，由 03 一起改调核心）与项目复制（只写入新建项目的单元格，没有并发、锁与版本需要维护） |
| 冲突响应里的写入者（2026-09-30 实施时） | 409 返回当前值、version 与更新时间，不含最后写入者 | `CellData` 不记录写入者，02 不改 schema；D3 的界面不需要写入者；写入者随 04 的 ChangeSet 提供 |
| ChangeSet | 不在 02 建表；核心的每次写入都带 actor 与来源，04 在同一处落库 | 表结构归 04；接口先定下来 |
