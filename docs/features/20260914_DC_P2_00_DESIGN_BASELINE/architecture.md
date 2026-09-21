# 前端与实时架构

> 归属：DC_P2_00_DESIGN_BASELINE · 验收项 F3
> 基线提交：main@012802a。本文是 02、03、04 的设计输入；涉及 Prisma 迁移、WebSocket 协议与依赖的部分，仍需在对应子需求中显式批准。

## 1. 现状要点

| 方面 | 现状 | 证据 |
| --- | --- | --- |
| 状态管理 | 单体 zustand store，2978 行，混合 11 个域，被 61 个文件订阅，其中 28 处不带 selector | `src/lib/store.ts` |
| 实时通道 A | WebSocket 服务只转发客户端发来的 cell-update、row-update、project-update 与 cell-typing，自己产生的只有在线列表、临时锁消息、心跳与确认，下行消息共 11 种。锁与在线状态存在进程内 Map，临时锁 30 秒过期。服务端的数据写入不会产生 WebSocket 消息 | `server/websocket-server.ts` |
| 第二个 WebSocket 实现 | `server/custom-server.ts` 由 `SERVICE_TYPE=combined` 经 `scripts/start.js` 启动，是 `docs/SAE_DEPLOYMENT.md` 推荐的合并模式。它只从 URL 查询参数读取 token 与 projectId，消息类型为大写；前端经 Sec-WebSocket-Protocol 传 token，收发小写类型。合并模式下的实时协作很可能不工作，未实际运行验证 | `server/custom-server.ts`、`src/lib/collaborationManager.ts` |
| 实时通道 B | 服务端事件经 Next.js 进程内的事件总线以 SSE 推送，共 26 种事件，另有 connected 与 ping 两种控制帧。事件只能到达同一进程的订阅者，到不了 WebSocket 客户端；`broadcastViaWS` 只是向同一总线发事件的别名 | `src/lib/serverEvents.ts`、`src/app/api/projects/[id]/events/route.ts` |
| API v1 的写入 | 导入发出 data-imported 与 history-updated，状态变更发出 project-updated，页面收到后重新拉取整个项目；成员接口不发任何事件 | `src/app/api/v1/projects/[id]/data/import/route.ts`、`src/lib/openapi/services/project.service.ts` |
| 兜底轮询 | `useSyncFallback` 每 30 秒轮询一次，只在标签页可见时执行，只挂在首页 `/`，项目页 `/[projectId]` 没有挂载。接口只返回已有行的单元格变更，新增行、字段与成员变更都不经过它 | `src/hooks/useSyncFallback.ts`、`src/app/page.tsx`、`src/app/api/projects/[id]/sync-check/route.ts` |
| 离线 | 离线队列存在 localStorage，最多 100 条，只收单元格编辑，同一单元格只保留最后一次；条目 id 由客户端时间戳加随机数生成，不发给服务端。恢复后逐条调用单元格 PATCH，成功后不广播，协作者的项目页收不到 | `src/lib/offlineQueue.ts` |
| 历史 | HistoryEntry 记录删除行、删除字段、导入、回滚与找回，以及经 API v1 的项目状态变更，每个项目只保留最近 100 条。界面导入一次会写两条，其中 import_data 一条只有字段快照，不能恢复。单元格编辑只进本会话的撤销栈，最多 10 步 | `src/lib/store.ts` 历史记录段、`src/app/api/projects/[id]/history/route.ts`、`src/components/ImportDataDialog.tsx` |
| 并发控制 | `CellData.version` 列存在，但没有任何写入路径递增或校验它，现有单元格的 version 都停在默认值 1。实际的并发控制是 WebSocket 临时锁加后写覆盖；锁请求 500 毫秒没有应答或请求失败时，编辑器照常打开 | `prisma/schema.prisma`、`src/app/api/projects/[id]/cells/route.ts`、`src/components/TableViewV2/editors/withCellLock.tsx` |
| 单元格写入点 | 15 个文件共 24 处直接用 Prisma 写 CellData：内部 API 的 cells、cells/batch、cells/metadata、rows、fields、duplicate 与整项目 PATCH，execute/ai 与 execute/python，工作流的三个路由、`jobProcessor.ts` 与 `workflowJobEnqueue.ts`，以及 API v1 的 `dataImport.service.ts`。整项目 PATCH 会删除全部行再重建全部单元格，version 回到 1，metadata 丢失；界面导入、历史的回滚与找回都走这条路径 | `src/app/api/projects/[id]/route.ts`、`src/lib/store.ts` |
| 锁 | 持久锁只有 owner 与管理员能建，只在浏览器里生效，没有任何服务端写入路径读取 CellLock 表。临时锁在 WebSocket 进程内存里，HTTP 写入看不到。经 HTTP 的写入因此不受任何锁约束 | `src/app/api/projects/[id]/locks/batch/route.ts`、`src/lib/store.ts` 权限判断段 |
| 实时入口 | `src/` 中位于 `src/lib/realtime` 之外、创建传输的文件有 3 个：`src/app/page.tsx`、`src/app/[projectId]/page.tsx`、`src/lib/collaborationManager.ts`。另有 7 个文件直接订阅 collaborationManager 的消息、在线、锁或输入回调 | 口径见表后 |
| 安全 | SSE 与 WebSocket 不校验项目成员关系，单个单元格的 PATCH 不校验编辑角色，见 tool-catalog.md 的 FC8 至 FC11 与本文第 7 节 | 见 FC8 至 FC11 |

实时入口的口径是创建传输的文件数，可以用下面的命令复现，03 交付后应为 0：

```bash
grep -rlE "new (WebSocket|EventSource)\(" src
```

## 2. 分层与依赖方向

```mermaid
flowchart TB
  subgraph Browser[浏览器]
    APP[app 路由与页面组合]
    FEAT[features 按用例组织：table、review、visualize、rules、agent]
    ENT[entities 领域模型：project、field、row、cell、lock、changeset]
    SH[shared 基础设施：api、realtime、ui、lib]
    APP --> FEAT
    APP --> ENT
    APP --> SH
    FEAT --> ENT
    FEAT --> SH
    ENT --> SH
  end
  subgraph Server[服务端]
    ROUTES[API 路由处理器：内部 API、API v1、MCP]
    OPS[operations 领域操作核心：唯一写入者]
    PUB[realtime publisher]
    DB[(PostgreSQL)]
    WS[WebSocket 权威实例：seq、临时锁、在线状态、回放缓冲]
    ROUTES --> OPS
    OPS --> DB
    OPS --> PUB
    PUB -->|内部 HTTP 入口，共享密钥| WS
    OPS -->|查询临时锁| WS
  end
  PLUGIN[dsh 插件包] --> ROUTES
  SH -->|HTTP，SSE 兜底| ROUTES
  SH -->|WebSocket| WS
```

依赖规则，由 01 引入的 dependency-cruiser 强制：

1. 浏览器侧只允许 app 到 features、entities、shared，features 到 entities、shared，entities 到 shared 这几个方向。
2. 一个 feature 不得引用另一个 feature 的内部文件，跨 feature 协作只经 entities 或 shared 暴露的接口。
3. 只有 shared/realtime 可以创建 WebSocket、EventSource 和轮询定时器。
4. 组件不得直接 fetch，所有请求经 shared/api。API v1 的请求与响应复用 `src/lib/openapi/schemas` 已有的 Zod 契约；内部 API 目前没有契约（FC3），由 02 补齐。
5. 服务端所有写入路径，包括内部 API、API v1、MCP、工作流与 dsh 插件包调用的 API，都必须经 operations 核心完成写入与发布。第 1 节列出的 24 处直接写入与整项目 PATCH 的删除重建都要收进来。

**反例**：

- 由客户端在写入成功后自行广播。这是现状：`src/lib/store.ts` 在单元格 PATCH 成功后调用 `collaborationManager.broadcastCellUpdate`。广播不经服务端，哪条写入路径漏了广播，协作者就看不到，离线队列回放就是这样；广播里也没有 actor。
- visualize feature 为了复用字段格式化逻辑，直接引用 table feature 的 columns.tsx。结果是两个 feature 耦合，table 改动会破坏 visualize。正确做法是把格式化放进 entities/field 的字段类型内核。
- 路由自己写库、自己发事件。这是现状：API v1 的导入服务直接用 Prisma 写行，再由路由向进程内总线发 data-imported。事件只到同一进程的 SSE 订阅者，协作者只能重新拉取整个项目，事件里没有 actor 与变更集；成员接口则完全不发事件。

## 3. 状态归属矩阵

每一类状态只有一个归属：server 表示服务端持久化，query 表示查询缓存，slice 表示客户端 zustand 切片，url 表示地址栏参数，derived 表示由其他状态派生、不单独存储。

| 状态 | 归属 | 缓存键或位置 | 由谁写入 | 现状位置 |
| --- | --- | --- | --- | --- |
| 当前用户、令牌 | slice | auth 切片，持久化到 localStorage | 登录与刷新流程 | store 用户认证段与 localStorage |
| 项目列表 | query | ['projects'] | 查询加实时事件 | store 项目管理段 |
| 项目元数据 | query | ['project', id] | 查询加实时事件 | store 项目管理段 |
| 字段定义 | query | ['project', id, 'fields'] | 查询加实时事件 | store 字段操作段 |
| 行与单元格 | query | ['project', id, 'rows', viewKey] | 查询、乐观更新、实时事件 | store 数据操作段；TableViewV2 另有一份本地行副本 |
| 视图模式与选中行 | url | ?mode= 与 ?row= | 路由 | useUrlParams 与 store |
| 已保存视图配置 | server 与 query | ['project', id, 'views'] | 视图 API | store 与 View 表 |
| 临时筛选与排序 | url | ?filter= 与 ?sort= | 表格交互 | 筛选在 store 并存 localStorage；表格现在没有排序 |
| 选区、焦点单元格、编辑态 | slice | selection 切片 | 表格交互 | store 与组件内部 |
| 单元格撤销栈 | slice | undo 切片，仅本会话 | 表格编辑 | store 单元格撤销段 |
| 危险操作历史与运行记录 | query | ['project', id, 'history'] 与 ['project', id, 'changesets'] | 查询加实时事件 | store 历史记录段 |
| 成员与角色 | query | ['project', id, 'members'] | 查询加实时事件 | store 成员管理段 |
| 持久锁 | query | ['project', id, 'locks'] | 锁 API 加实时事件 | store 单元格锁定段 |
| 临时锁、在线用户、输入指示 | slice | presence 切片 | 仅 realtime adapter，来自 ephemeral 消息 | collaborationManager |
| 离线待同步写入 | slice | realtime outbox，持久化到 IndexedDB | 仅 realtime adapter | offlineQueue，存 localStorage |
| 权限判断 | derived | selector：角色加锁加字段只读 | 不存储 | store 权限判断段 |
| 看板配置 | query | ['project', id, 'visualize'] | 看板 API 加实时事件 | VisualizeView 与 store |
| Review 布局草稿 | slice | layoutDraft 切片，保存后写 server | Review 交互 | CanvasView 内部状态 |

约束：

- 实时事件只能由 realtime adapter 写入 query 缓存和 presence、outbox 两个切片，组件与 feature 不直接处理原始消息。
- 服务端数据不复制到切片中；组件需要派生数据时使用 selector 或 query 的 select。
- 权限不存布尔值，每次由 selector 从角色、锁与字段配置计算。selector 的结果只决定界面是否可编辑，真正的拦截在 operations 核心，见第 5.2 节。
- 成员与角色、项目元数据、看板配置的事件类型还没有定义，见第 4.1 节末尾。

**反例**：

- 把 canEdit 布尔值存进 store，并在角色变更事件里手工同步。漏掉一个事件就会让用户在失去权限后仍能编辑，直到刷新。
- 把行数据同时存在查询缓存和切片里，编辑时两边各写一次。实时事件只更新其中一边时，表格与 Review 画布显示不同的值。
- 页面组件从 store 解构 21 个字段且不带 selector，即现状的 [projectId]/page.tsx。任何一个字段变化都会让整页重渲染。

## 4. 实时事件信封与重连回放

事件分两条通道。durable 事件是数据变更，有 seq，进入环形缓冲，可以回放。ephemeral 消息是在线状态、输入指示、临时锁与确认，没有 seq，不进缓冲，不回放。

### 4.1 信封类型草案

```ts
export type ActorKind = 'user' | 'agent' | 'workflow' | 'system';

export interface Actor {
  kind: ActorKind;
  /** 用户 id；agent 为发起用户 id；workflow 为触发者或 system */
  id: string;
  name: string;
  /** agent 所在的 dsh 会话 id */
  sessionId?: string;
  /** dsh 的运行 id；同一令牌同一 runId 的写入归入同一个 ChangeSet */
  runId?: string;
}

/** durable 事件的信封 */
export interface RealtimeEnvelope<T extends DurableEventType = DurableEventType> {
  /** 协议版本；只发给 join 时声明 protocol 为 2 的连接 */
  v: 2;
  projectId: string;
  /** 权威实例每次启动生成；变化时客户端丢弃 lastAppliedSeq 并全量刷新 */
  epoch: string;
  /** 权威实例按项目分配的单调递增序号，客户端永不生成 */
  seq: number;
  type: T;
  /** 权威实例分配 seq 的时间，ISO 8601 */
  at: string;
  actor: Actor;
  /** 同一次运行或批量操作产生的所有事件共享 */
  changeSetId?: string;
  /** 发起写入的客户端提供的幂等键，用于回声抑制与重放去重 */
  opId?: string;
  payload: DurablePayloadMap[T];
}

export interface DurablePayloadMap {
  /** version 是写入后的单元格版本；新行的初始值也用它送达，与 row.created 共享 changeSetId */
  'cell.changed': { changes: Array<{ rowId: string; fieldId: string; value: string; version: number }> };
  'row.created': { rowIds: string[]; afterRowId?: string };
  'row.deleted': { rowIds: string[] };
  'field.changed': { added?: string[]; removed?: string[]; updated?: string[]; order?: string[] };
  /** 只用于持久锁 */
  'lock.changed': { lockId: string; lockType: 'cell' | 'row' | 'column'; targetId: string; state: 'added' | 'removed' };
  'view.changed': { viewId: string };
  'import.completed': { mode: 'append' | 'upsert' | 'replace'; rowCount: number };
  'history.changed': { historyId: string };
  'changeset.updated': { changeSetId: string; status: 'open' | 'committed' | 'reverted' | 'partially-reverted' };
  'workflow.job': { jobId: string; batchId?: string; status: 'queued' | 'running' | 'succeeded' | 'failed' | 'cancelled' };
}
export type DurableEventType = keyof DurablePayloadMap;

/** ephemeral 消息：没有 epoch 与 seq */
export interface EphemeralMessage<T extends EphemeralType = EphemeralType> {
  v: 2;
  projectId: string;
  type: T;
  actor?: Actor;
  payload: EphemeralPayloadMap[T];
}

export interface EphemeralPayloadMap {
  'presence.state': { users: Array<{ actor: Actor; focus?: { rowId: string; fieldId: string }; scope?: string }> };
  'typing.state': { rowId: string; fieldId: string; active: boolean };
  /** 项目当前全部临时锁；join 成功后与每次变化时整份下发 */
  'templock.state': { locks: Array<{ rowId: string; fieldId: string; holder: Actor; expiresAt: string }> };
  /** 只发给请求方 */
  'templock.response': { rowId: string; fieldId: string; granted: boolean; holder?: Actor };
  'ack': { opId: string };
}
export type EphemeralType = keyof EphemeralPayloadMap;

export interface ReplayRequest {
  projectId: string;
  /** 客户端已应用事件所属的 epoch 与最大序号 */
  epoch: string;
  afterSeq: number;
}

export type ReplayResponse =
  | { kind: 'events'; epoch: string; headSeq: number; events: RealtimeEnvelope[] }
  | { kind: 'snapshot-required'; epoch: string; headSeq: number; reason: 'gap-too-large' | 'buffer-evicted' | 'server-restarted' };
```

草案还没有覆盖下列事件，由 03 定义，名称为占位：成员与角色 member.changed，项目元数据 project.changed，看板配置 visualize.changed，单元格 metadata cell.metadata-changed，工作流批次 workflow.batch。

### 4.2 服务端发布与权威实例

```ts
/** 应用进程侧 */
export interface RealtimePublisher {
  /** 经内部 HTTP 入口交给权威实例，返回带 epoch 与 seq 的完整信封 */
  publish<T extends DurableEventType>(event: Omit<RealtimeEnvelope<T>, 'v' | 'epoch' | 'seq' | 'at'>): Promise<RealtimeEnvelope<T>>;
  /** operations 核心写入前查询目标单元格上的临时锁 */
  tempLocks(projectId: string, cells: Array<{ rowId: string; fieldId: string }>): Promise<Array<{ rowId: string; fieldId: string; holder: Actor }>>;
}
```

- 权威：二期只有一个 WebSocket 服务实例，它是 seq、临时锁、在线状态与回放缓冲的权威（ADR-6）。应用进程可以有多个，都经带共享密钥的内部 HTTP 入口向它发布；入口不对浏览器开放。Redis 或 Streams 是以后横向扩展时的选项，不在二期范围内，发布接口保持与传输无关。
- 序号：由权威实例的进程内计数器按项目分配。实例重启后计数器与缓冲清空并生成新的 epoch；连接会断开，客户端重连时得到 snapshot-required。
- 环形缓冲：每个项目保留最近 2000 条 durable 事件，容量由 03 的契约测试固定。ephemeral 消息不占缓冲。
- 顺序：operations 核心在事务提交后调用 publish，seq 的顺序是权威实例收到事件的顺序，不保证等于事务提交顺序。cell.changed 的每个变更因此带单元格 version，客户端按 version 决定是否应用。
- 回放：客户端在 WebSocket 连接上发送 ReplayRequest，由权威实例应答。WebSocket 不可用时不回放，客户端使查询缓存失效并重新获取。
- SSE：只作为 WebSocket 不可用时的只读兜底，只送 durable 事件。应用进程把 publish 返回的完整信封交给本进程的 SSE 订阅者。
- ChangeSet 创建、关闭与撤销时发布 changeset.updated。

### 4.3 与现有协议的过渡

- 现有词汇：WebSocket 下行 11 种，即 users-update、heartbeat-ack、message-ack、cell-lock-response、cell-lock-acquired、cell-lock-released、cell-typing、cell-update、row-update、project-update、batch；SSE 26 种事件，另有 connected 与 ping。仓库内的消费者只有前端，以及 `scripts/debug-ws.ts` 与压测脚本两个开发工具。
- 新词汇不复用任何现有事件名。现有 SSE 的 rows-added、rows-removed、history-updated、view-updated、data-imported 保持原名与原载荷，直到被删除。
- 客户端在 join 的载荷里声明 `protocol: 2`，SSE 用同名查询参数。声明了的连接只收新词汇，没有声明的连接只收现有词汇，同一个连接不会收到两套。
- 过渡期内服务端要为旧连接合成现在由客户端转发的三种消息 cell-update、row-update、project-update，来源是 operations 核心发布的 cell.changed、row.created、row.deleted、field.changed 与 view.changed；旧连接发来的转发只送给其他旧连接。旧客户端可能收到转发与合成的同一条消息，应用结果相同。其余服务端产生的旧消息与 SSE 事件原样发送。
- 旧词汇不长期保留。03 的最后一步删除旧消息的发送、转发与合成，前端只保留 protocol 2，realtime-contract 测试断言旧类型不再出现。
- 03 只保留一个 WebSocket 实现，合并模式使用同一份协议代码。

### 4.4 客户端 adapter 状态机

```mermaid
stateDiagram-v2
  [*] --> connecting
  connecting --> replaying: WebSocket 已连接且本地有 lastSeq
  connecting --> open: WebSocket 已连接且无本地状态
  connecting --> degraded: WebSocket 连续失败，SSE 可用
  replaying --> open: 回放事件已应用
  replaying --> open: 收到 snapshot-required 并完成全量刷新
  open --> connecting: 连接断开
  degraded --> connecting: 周期性重试 WebSocket
  open --> offline: 浏览器离线
  degraded --> offline: 浏览器离线
  offline --> connecting: 网络恢复
```

应用规则：

1. durable 事件只应用同一 epoch 内 seq 大于 lastAppliedSeq 的，重复事件直接丢弃；epoch 变化时全量刷新。
2. 发现序号缺口时暂停应用，调用 replay 补齐；得到 snapshot-required 时使相关查询缓存失效并重新获取。
3. cell.changed 的每个变更只在 version 大于本地 version 时应用。
4. 自己发起的写入带 opId；收到带相同 opId 的事件时只确认乐观更新，不重复应用。
5. 离线期间的写入进入 outbox，每条带读取时的 version；恢复后先刷新令牌，再按原顺序提交，服务端以 opId 去重，version 不符的返回冲突，不覆盖。
6. ephemeral 消息直接覆盖 presence 切片；join 成功后权威实例下发一次当前的在线状态与临时锁。
7. 30 秒轮询只在 degraded 状态下启用。

**反例**：

- 同一事件经两条路各发一次。这是现状：工作流路由对同一事件既调用 `projectEventBus.emit` 又调用 `broadcastViaWS`，后者只是同一总线的别名，订阅者收到两次，前端靠 finishedRowIds 这类去重集兜住。没有 seq 就只能逐个事件类型手工去重。
- 客户端自行给事件编号。两个客户端并发编号必然冲突，重连时无法判断缺了哪些事件。
- 给在线状态与输入指示也分配 seq 并放进缓冲。在线列表在每次单元格聚焦与失焦时都会广播，2000 条缓冲很快被挤满，短暂断线就只能全量刷新，回放出来的在线状态也已经过时。
- 离线恢复后不带 version 直接回放。现有离线队列只收单元格编辑，回放幂等，不会产生重复行；它的风险是用离线期间的旧值覆盖协作者之后的修改，服务端现在不返回冲突。outbox 以后收行新增时，没有 opId 的重试才会插入重复行。

## 5. actor 署名与整次运行撤销

### 5.1 数据模型草案

```prisma
model ChangeSet {
  id           String       @id @default(cuid())
  projectId    String
  actorKind    String       // user | agent | workflow | system
  actorId      String       // agent 运行时记录发起用户
  actorName    String
  sessionId    String?      // dsh 会话 id
  runId        String?      // dsh 运行 id
  ruleId       String?      // 本次运行依据的规则，见 rules-as-skills.md
  ruleVersion  Int?
  source       String       // ui | api-v1 | agent-tool | workflow | import | revert | history-restore
  label        String
  status       String       @default("open") // open | committed | reverted | partially-reverted
  revertOf     String?      // 撤销产生的 ChangeSet 指向被撤销的那一个
  otherChanges Json?        // 本次运行中不随整次撤销恢复的变更摘要：字段、看板、锁
  createdAt    DateTime     @default(now())
  committedAt  DateTime?
  revertedAt   DateTime?
  project      Project      @relation(fields: [projectId], references: [id], onDelete: Cascade)
  cellChanges  CellChange[]
  rowChanges   RowChange[]

  @@index([projectId, createdAt])
  @@index([projectId, actorKind, createdAt])
  @@index([projectId, runId])
}

model CellChange {
  id          String    @id @default(cuid())
  changeSetId String
  projectId   String
  rowId       String
  fieldId     String
  oldValue    String?
  newValue    String?
  oldVersion  Int
  newVersion  Int
  opId        String?
  createdAt   DateTime  @default(now())
  changeSet   ChangeSet @relation(fields: [changeSetId], references: [id], onDelete: Cascade)

  @@index([projectId, rowId, fieldId, createdAt])
  @@unique([changeSetId, opId])
}

model RowChange {
  id          String    @id @default(cuid())
  changeSetId String
  projectId   String
  rowId       String
  kind        String    // created | deleted
  snapshot    Json?     // 仅 deleted：整行单元格的值与 version，用于撤销
  createdAt   DateTime  @default(now())
  changeSet   ChangeSet @relation(fields: [changeSetId], references: [id], onDelete: Cascade)

  @@index([projectId, rowId])
}
```

删除项目依赖数据库级联，`src/app/api/projects/[id]/route.ts` 的 DELETE 只删 Project。ChangeSet 因此带 project 关系，Project 模型要加反向字段 `changeSets ChangeSet[]`；CellChange 与 RowChange 经 changeSet 级联删除。这三个模型与 rules-as-skills.md 的两个模型，名称都不与现有 19 个模型冲突。

CellData 增加三个可空列，用于表格直接渲染署名而不必联表：

```prisma
model CellData {
  // 现有字段保持不变
  lastActorKind   String?
  lastActorId     String?
  lastChangeSetId String?
}
```

### 5.2 写入与撤销语义

- operations 核心是 CellData 的唯一写入者。每次写入 version 加一；调用方给出期望版本时先比较再写，不一致返回冲突；没有给出期望版本的写入照常执行并递增。
- 写入前校验角色与持久锁，对人、agent、工作流与导入一视同仁。临时锁经权威实例的内部入口查询，目标单元格被其他 actor 持有时返回 rejected。
- 整项目 PATCH 的删除重建由行级操作取代，界面导入、回滚与找回不再重建全部单元格，version、metadata 与署名列才能保持连续。
- 每次写入都属于一个 ChangeSet：人在界面上的一次编辑、一次粘贴或一次导入，agent 的一次运行，一次工作流批次。同一次运行的多次工具调用如何归入同一个 ChangeSet，见第 8 节。
- 每次单元格写入记一条 CellChange，行的新增与删除记 RowChange。字段、看板与锁的变更只在 otherChanges 里记摘要。
- 整次运行撤销只覆盖单元格与行，按创建时间倒序处理该 ChangeSet 的全部变更：
  1. 单元格的当前 version 等于 newVersion，说明之后没人改过，恢复 oldValue，写入一条新的 CellChange，归属一个 source 为 revert 的新 ChangeSet。
  2. 当前 version 不等于 newVersion，或单元格、所在行已经不存在，记为冲突并跳过。任何情况下都不覆盖。
  3. created 的行只有在其单元格之后没有被其他 ChangeSet 改过时才删除，否则记为冲突。deleted 的行按 snapshot 恢复，行 id 不变，单元格 version 在 snapshot 的值上加一。
  4. 全部恢复且 otherChanges 为空时原 ChangeSet 标为 reverted；有冲突或 otherChanges 不为空时标为 partially-reverted，并把冲突清单与未撤销的变更清单返回给界面。
- 二期 HistoryEntry 与 ChangeSet 并存。历史抽屉继续承载删除行、删除字段与导入的快照，以及它们的回滚与找回；ChangeSet 负责署名、按运行筛选与整次撤销。回滚与找回经 operations 核心执行，本身记为一个 source 为 history-restore 的 ChangeSet。
- 人工修正率：统计 actorKind 为 agent 的 CellChange 中，同一单元格在其后由 actorKind 为 user 写入的比例，统计窗口由 00 的人工基线口径确定。

### 5.3 反例

- 撤销时把整个项目恢复到运行前的快照。运行期间协作者做的修改会被一并抹掉。现有的回滚与找回就是这样落库的。
- 只在 WebSocket 消息里携带 actor 而不落库。刷新页面后署名消失，修正率无法统计。
- 继续只用 HistoryEntry。它不记录单元格编辑，agent 的逐格写入没有任何记录，既无法署名也无法整次撤销，这是现状。
- 把现有的 version 当成已经生效的机制。现状所有单元格的 version 都是 1，拿它做撤销判断会把别人改过的单元格当成没人改过而覆盖。

## 6. 错误与加载边界

- 每个 feature 的根组件包一层 error boundary，捕获渲染错误与查询错误，提供重试按钮，不让单个 feature 的错误导致整页白屏。
- 懒加载的 feature 用 Suspense 占位，占位尺寸与最终内容一致，避免布局跳动。
- 共享契约校验失败时抛出带 schema 名称的错误，由 feature 的 error boundary 展示，并上报一次。

**反例**：只在 Next.js 顶层 error.tsx 捕获错误。Visualize 里一个 widget 的配置解析异常会让整个工作台不可用，这是现状：全仓没有 feature 级 error boundary，Suspense 只在 `src/app/[projectId]/page.tsx` 被导入而没有使用。

## 7. 03 的前置条件

以下是移交的产品缺陷，00 不修复，编号见 tool-catalog.md 的盘点发现。

- FC8、FC9：SSE 信任查询参数里的 userId，WebSocket 的 join 不校验项目成员关系，并原样转发客户端载荷。03 在经事件流下发带单元格值与 actor 的完整信封之前，必须先给两条通道补上身份与项目成员校验。
- FC10：单个单元格的 PATCH 不校验编辑角色，也不校验 rowId 与 fieldId 属于该项目。operations 核心接管单元格写入时一并消除；在那之前可以作为独立缺陷先修。
- FC11：上传接口不校验调用者是否属于 projectId 前缀对应的项目，随 FC1 的修复任务处理。
- FC12：锁不在服务端生效，由第 5.2 节的 operations 核心解决。

## 8. 评审后留给子需求的设计问题

这些问题在本文里没有解决，每条一行，写明归属。scope 的依据是 frs-export.json。

| 问题 | 归属 |
| --- | --- |
| operations 核心要在 02 建立，不能等到 04。03 必须经它发布事件，而 `src/lib/operations/**` 现在只在 04 的 scope 里 | 02，需调整 02 与 04 的 scope |
| 变体工具指向的内部路由 `src/app/api/projects/[id]/` 下的 cells、rows、fields、locks、workflows、visualize 不在 04 与 06 的 scope 里 | 04、06，调整 scope 或改在 `/api/v1` 下新建 |
| 存储驱动只有 put 与 delete，没有读取方法，`src/lib/storage/**` 不在任何子需求的 scope 里；dc_read_attachment 需要它 | 04 |
| A3 涉及的 `src/app/ClientBody.tsx` 不在 03 的 scope 里 | 03，调整 scope |
| `src/lib/openapi/withOpenApiRoute.ts` 一条路由只支持一种鉴权方式，界面要调用 changesets 与 revert 接口就需要同时接受登录态与作用域令牌；该文件也不在 04 的 scope 里 | 04 |
| ChangeSet 与 CellChange 的保留策略。HistoryEntry 现在每个项目只留 100 条；一次 5000 行 60 列的导入会产生 30 万条 CellChange | 04 |
| 写入如何加入一个打开的 ChangeSet。建议方向：插件在每次写入时带上 dsh 的运行 id，服务端按令牌与 runId 把写入归入同一个 ChangeSet，首次写入时创建，显式关闭或超过空闲时间后关闭；规则 id 与版本随同一机制上报 | 04 |
| 是否增加 FieldChange 模型，让字段的增删改也能撤销 | 04 |
| 第 4.1 节末尾列出的事件类型还没有定义 | 03 |
| 临时锁对 operations 核心的可见性：内部入口的查询接口、超时，以及权威实例不可达时写入如何处理 | 03 |
| publish 在事务提交后失败时的补偿；应用进程多于一个时，其他进程上的 SSE 订阅者收不到兜底事件 | 03 |
| 手写的部分唯一索引 `unique_active_job` 不在 schema.prisma 里，03 或 04 生成迁移时可能被删除；未运行 prisma migrate diff 验证 | 03 与 04 的第一个迁移，与 ADR-16 一并处理 |
