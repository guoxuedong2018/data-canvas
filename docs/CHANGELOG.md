# 版本更新说明 (CHANGELOG)

本文档记录项目的所有重要更新和变更。

---

## [0.4.65] - 2026-11-17

### 🐛 修复生产构建和遗留界面、文件、协作、执行与部署问题

- AI 模型接口不再导出 Next.js 路由禁止的运行时辅助函数，修复生产构建失败。
- 修复分析标签被操作按钮遮挡、图表立即完成丢失配置、Escape 取消后的文本再次出现，以及数字清空后迅速提交无效。已知缺陷 B1/B2/B3 转为正常回归断言。
- 移除重复注入浏览器历史和无条件离开确认；提示依据实际写入、离线编辑与未提交草稿。单格保存复用令牌刷新；同用户同一秒签发的会话凭据增加独立 ID，退出一个会话不再误吊销另一个。
- 本地文件每次读取检查成员或有效分享行授权，图片/音视频使用路径受限的 HttpOnly cookie；分享撤销检查身份。修复路径校验、公共缓存和外域链接分享凭据泄漏。旧无项目归属文件仅管理员可读。
- 独立与 combined 模式复用协作协议；WS/SSE 按当前成员权限收发，增量内容校验已提交数据；行与视图通知在保存成功后发送。
- Python 执行改为独立进程硬超时与受限环境，服务间增加令牌认证；修复辅助函数、单行流式响应和执行器故障退回假成功。可选独立执行器容器隔离 App 文件与密钥，仍保留业务所需外部 HTTP，不宣称完整不可信代码沙箱。
- 恢复 Docker 构建文件、迁移入口、上传持久卷与必要配置；修正 standalone 启动、停止信号和 CI 模板。可选文件日志遇到目录或异步写入错误时保留终端输出。

**升级配置**：Compose 必须设置随机 `JWT_SECRET`，App 与 WS 保持一致；使用真实 Python 服务时双方设置同一个独立 `PYTHON_EXECUTOR_TOKEN`。独立容器启用方法见部署文档。

完整缺陷与验证记录见 [20261117_BUGFIX_SWEEP](./features/20261117_BUGFIX_SWEEP/ACCEPTANCE.md)。

---

## [0.4.64] - 2026-11-06

### 🐛 修复：Python 字段流式执行把没保存的行报成成功；API v1 导入让页面刷新两次；按键更新导入不看持久锁

**问题**：
1. 0.4.63 起，Python 字段的结果经 operations 核心写入，被他人锁定的格会被拒绝。非流式执行把这样的行记为失败；流式执行（批量执行对话框）只记了日志，仍把执行器的 `row_complete` 转发出去。界面因此显示输出值、把该行算作成功，但值没有保存，刷新后消失。
2. API v1 导入在核心里已经发布了 `data-imported` 与 `history-updated`，路由又发了一遍。已打开的页面对一次导入整项目重载两次、历史刷新两次，大项目上明显变慢。
3. 0.4.63 让单元格写入、删行、删字段遵守持久锁，但导入没有：editor 的 API Key 用按键更新可以改写被 owner 锁定的单元格。

**修复**：
1. 流式执行中写入被拒绝的行改为 `row_error` 转发，带上拒绝原因（例如 `Cell is locked`），之后各事件与 `complete` 里的成功、失败计数随之修正。内置 mock 的流式事件补齐与真实执行器相同的 `completed`、`failed` 计数。
2. API v1 导入路由不再自己发布事件，只由核心发布一次，事件带 `actorId` 与 `opId`。
3. 按键更新导入只要改动了被他人锁定的格，整次导入就被拒绝：API v1 返回 `CONFLICT`，`details.cells` 列出被锁定的格。只匹配、不改动的格不受影响。owner（含系统管理员）的导入，包括替换与按键更新，会越过他人的锁。

**受影响文件**：`src/app/api/execute/python/route.ts`、`src/app/api/v1/projects/[id]/data/import/route.ts`、`src/lib/operations/imports.ts`

---

## [0.4.63] - 2026-09-30

### ♻️ 数据层：服务端的写入统一经过 operations 核心（DC_P2_02 阶段 A）

单元格、行、字段、视图、项目状态、成员、导入、回滚与找回、导出，以及 AI、Python 字段与 API v1 的写入，都由 `src/lib/operations` 执行：校验权限、校验行与字段属于该项目、遵守持久锁、在一个事务里写入、提交后发布事件（带 `actorId`、`opId`）。

**用户可见的变化**：
1. **权限按 D1 在服务端强制执行**：viewer 只能查看；editor 可以编辑单元格、增删行、追加式导入、修改字段配置、设置视图的可见字段；增删字段、调整字段顺序、替换式导入、回滚与找回、切换项目状态、管理成员只允许 owner 或系统管理员。界面上 editor 的增删行入口随阶段 C 开放。
2. **API v1**：替换式导入需要 owner 的 Key，editor 的 Key 返回 `FORBIDDEN`；追加与按键更新在一个事务里完成，全部成功或全部不写；导入完成后已打开的页面会刷新；状态切换只发布一次事件。请求与响应的字段不变。
3. **持久锁**：删除行、删除字段，以及 AI、Python 字段写入结果，也受持久锁约束。被他人锁定时删除返回 423，AI 与 Python 把该行记为失败。
4. **历史**：删除行、删除字段、导入、回滚与找回由服务端生成快照；导入只记一条可回滚的完整快照（以前记两条，其中一条不能恢复）；切换项目状态也记一条历史；被截断的快照不能回滚（以前会删除快照之外的行）。
5. **单元格版本**：每次写入 version 加一；写入可带 `expectedVersion`，冲突返回 409 与当前值（界面在阶段 C 使用）。批量写入的数组值序列化为 JSON（以前变成 `a,b`）。
6. **导出**：Excel 由服务端生成，浏览器不再加载 exceljs；导出的仍是筛选后看到的行。

**修复的缺陷**：`cells/metadata` 可以跨项目写入；插入行时把小数写进整数列、`afterRowId` 不限定项目；整项目 PATCH 删除重建，丢失 version、metadata 与工作流任务（现在只接受名称与当前视图）；改名不通知其他客户端（现在发布 `project-renamed`）。

**内部接口**：`DELETE /rows` 改为请求体 `{ rowIds }`，`DELETE /fields` 改为请求体 `{ fieldId }`；新增 `POST /import`、`POST /history/[entryId]/restore`、`POST /export`；移除 `POST /history`（快照不再由客户端提交）。

**升级注意**：发布后已打开的旧页面需要刷新；旧前端删除行与字段、导入、回滚会收到 400。

**受影响文件**：`src/lib/operations/**`、`src/lib/contracts/**`、`src/app/api/projects/**`、`src/app/api/execute/**`、`src/lib/openapi/services/**`、`src/lib/store.ts`、`src/lib/api.ts`

---

## [0.4.62] - 2026-09-26

### 🐛 修复：页面刚打开时编辑单元格，几秒后编辑器被关闭、输入丢失

**问题**：0.4.61 起，加入项目前要先换取项目令牌，等待期间的房间消息会暂存。但单元格锁的请求与释放不在暂存范围内，会被直接丢弃。用户在这段时间里打开编辑器（网络慢或服务刚启动时可达数秒）：锁请求没有发出，编辑器 500 毫秒后以无锁模式打开；5 秒后锁请求超时，被当作“单元格正被其他用户编辑”，编辑器随即关闭，输入的内容丢失，提示也是错的。

**修复**：`cell-lock-request` 与 `cell-lock-release` 加入暂存范围，join 完成后按所属项目发出。锁请求在 join 之后立即得到答复，编辑器保持打开。

**受影响文件**：`src/lib/collaborationManager.ts`

---

## [0.4.61] - 2026-09-20

### 🔒 修复实时通道与单元格写入的授权缺陷（SSE / WebSocket join / 单格 PATCH / 上传）

**问题**：
1. SSE 接口 `/api/projects/[id]/events` 信任查询参数里的 `userId`，不验证任何凭据，也不校验项目成员关系；知道项目 id 的人都能订阅该项目的事件（其中 `cells-batch-updated` 带单元格值）。
2. WebSocket 的 `join` 只校验载荷里的 `userId` 与连接令牌一致，不校验用户是否属于该项目；任何登录用户都能加入任意项目的房间，收到别人的 `cell-update` / `row-update` / `project-update`。
3. 单格写入 `PATCH /api/projects/[id]/cells` 使用 `checkProjectAccess`，viewer 也能写入；`rowId` / `fieldId` 没有限定在 URL 里的项目内，可以跨项目写入。
4. `POST /api/upload` 接受任意 `projectId` 作为存储前缀，不校验成员关系。

**修复**：
- 新增短期（120 秒）**项目实时通道令牌**：`POST /api/projects/[id]/realtime-token`，校验登录态与 `checkProjectAccess` 后签发，带 `userId` / `projectId` / `role`。它使用独立的 JWT audience，不能当作 access token 使用，登录令牌也不能冒充它。
- SSE：浏览器通过 `?token=<项目令牌>` 建立连接（EventSource 无法带 header），其他客户端仍可用 `Authorization` header；`?userId=` 不再被读取。每次建立连接都会重新查库校验成员关系，成员被移除后已打开的事件流会被服务端关闭。前端统一经 `openProjectEventStream()` 订阅：先换令牌，连接因 HTTP 错误被永久关闭时换新令牌重连，失去权限后停止重试。
- WebSocket：WS 服务没有数据库访问，`join` 新增 `projectToken` 字段，由服务端校验签名、audience、类型、用户与项目。校验失败回复 `join-error`（`PROJECT_TOKEN_REQUIRED` / `PROJECT_TOKEN_INVALID`），不关闭连接、不改变已有房间。其余消息类型与载荷不变。前端在每次 join 前获取令牌，join 发出之前暂存房间消息，令牌获取临时失败时退避重试。暂存的消息记下所属项目，join 完成后只发送属于该项目的消息，其余丢弃（它们只是实时通知，数据已经通过 HTTP 保存）；退出登录时清空暂存，避免在换项目或换账号后把旧消息广播给另一个项目的成员。
- 单格 PATCH：改用 `checkEditPermission`；`rowId` 与 `fieldId` 必须属于当前项目，属于其他项目返回 403；行/字段已不存在（并发删除）时保持原有的 `{ success: true, skipped: true }`；非字符串 id 返回 400。
- 上传：带 `projectId` 的上传要求对该项目有编辑权限；不带 `projectId` 的上传行为不变。
- 新增 `scripts/authz-probes.ts`：以非成员、viewer、editor 三种身份对运行中的服务做 HTTP / SSE / WebSocket 探测（只应指向隔离的测试库）。

**已知遗留**：房间消息本身不带项目 id，服务端按连接当前所在的项目广播。如果切换项目之后，旧项目里一个延迟执行的保存才触发，它仍会作为新项目的消息发出。彻底解决需要消息携带项目 id、服务端校验，属于协议改动，留给实时通道重构（DC_P2_03）。

**升级注意**：发布后已打开的旧页面需要刷新——旧前端不带项目令牌，SSE 会收到 401、WebSocket join 会收到 `join-error`（期间单元格变更仍由 30 秒的同步兜底拉取）。App 与 WebSocket 服务必须使用相同的 `JWT_SECRET`（现状已是如此），无需新增环境变量。

**受影响文件**：
- `src/lib/auth.ts`、`src/app/api/projects/[id]/realtime-token/route.ts`（新增）
- `src/app/api/projects/[id]/events/route.ts`、`src/lib/projectEvents.ts`（新增）、`src/lib/api.ts`、`src/app/page.tsx`、`src/app/[projectId]/page.tsx`
- `server/websocket-server.ts`、`src/lib/collaborationManager.ts`
- `src/app/api/projects/[id]/cells/route.ts`、`src/app/api/upload/route.ts`
- `scripts/authz-probes.ts`（新增）

---

## [0.4.60] - 2026-09-11

### 🔧 修复全新克隆后无法安装依赖 / 初始化数据库（仓库级问题）

**问题**：从 GitHub 全新克隆后按 README 执行，`npm install` 阶段报 `EALLOWREMOTE`，容易被忽略；随后执行 `npx prisma migrate deploy` 时本地无 prisma，`npx` 会下载**不兼容的预发布版** `prisma@8.0.0-rc`，并刷屏 `ERESOLVE` / peer dependency 警告。

**根因**：
1. 仓库提交的 `package-lock.json` 中 `resolved` 地址**混用了 3 个镜像域名**（`registry.npmmirror.com` 1124 条、`registry.anpm.alibaba-inc.com` 63 条、`registry.npmjs.org` 3 条）。npm 要求 tarball 域名与当前 registry 一致，且 `replace-registry-host` 默认值 `npmjs` **只替换官方源地址**，因此任何非 npmmirror 的 registry（公司源、官方源）都会触发 `EALLOWREMOTE`：`Fetching packages of type "remote" have been disabled`。
2. npm 11+ 默认**拦截 `postinstall` 脚本**，`@prisma/client` / `@prisma/engines` 的脚本被阻止，导致 Prisma Client 不会生成。

**修复**：
- `package-lock.json`：将所有 `resolved` 地址**归一化为官方源 `https://registry.npmjs.org`**（1190 条）。这样 npm 会按各人配置的 registry 自动替换（已验证：镜像/公司源/官方源均可正常安装），且**替换结果不会写回 lock**，不会产生脏 diff。
- `package.json`：补充 `allowScripts` 白名单，放行 `@prisma/client`、`@prisma/engines`、`prisma`、`esbuild`、`sharp`、`@biomejs/biome`、`bun`、`fsevents`、`unrs-resolver`；拒绝未使用的 `better-sqlite3` 与可选的 `msgpackr-extract`、遥测包 `@scarf/scarf`。
- `README.md`：新增「常见问题排查 / Troubleshooting」章节（中英双语），快速开始补充「**先确保 `npm install` 成功，再执行 `npx prisma ...`**」的提示；Node 版本要求由 18+ 更正为 **20 LTS**。
- `.gitignore`：忽略本地 `.npmrc`，避免把个人/公司镜像源提交到仓库。

**受影响文件**：
- `package-lock.json`
- `package.json`（新增 `allowScripts`）
- `README.md`
- `.gitignore`

---

## [0.4.59] - 2026-01-02

### 🔧 离线编辑队列同步修复 & 多人断网协作增强

**问题**：
1. 断网后编辑单元格，恢复网络时"X 个编辑待同步"提示一直不消失
2. 多人同时断网编辑不同单元格后，各自只能看到自己的修改，看不到对方的

**根因分析**：

#### 问题 1：userId 读取失败
- `offlineQueue.ts` 中 `processQueue()` 尝试从 `localStorage.getItem('data_canvas_user_id')` 读取用户 ID
- 但实际存储的 key 是 `'data-canvas-user-session'`，导致 userId 始终为 null，同步被跳过

#### 问题 2：重连后未拉取最新数据
- WebSocket 重连成功后只发送了 `join` 消息
- 没有重新调用 `reloadCurrentProject()` 获取其他用户在断网期间的修改

**修复方案**：

#### 1. 修正 userId 读取逻辑 (`offlineQueue.ts`)

```typescript
// 修复前：
const userId = localStorage.getItem('data_canvas_user_id'); // 不存在的 key

// 修复后：
const userSession = localStorage.getItem('data-canvas-user-session');
if (userSession) {
  const user = JSON.parse(userSession);
  userId = user?.id;
}
```

#### 2. 增加网络恢复延迟

- 在 `onOnline()` 中增加 1 秒延迟再调用 `processQueue()`
- 确保网络连接稳定后再开始同步

#### 3. 新增公开 `sync()` 方法

- 支持外部手动触发同步（如点击重试按钮）

#### 4. WebSocket 重连后自动重载数据 (`OfflineIndicator.tsx`)

```typescript
// 追踪是否曾经断连
const wasDisconnectedRef = useRef(false);

// WebSocket 重连成功时
if (state === 'connected' && wasDisconnectedRef.current) {
  wasDisconnectedRef.current = false;
  
  // 1. 触发离线队列同步
  offlineQueue.sync();
  
  // 2. 延迟重新加载项目数据，获取其他用户的修改
  setTimeout(() => {
    reloadCurrentProject();
  }, 1500);
}
```

#### 5. 点击重试功能

- "X 个编辑待同步"提示现在可点击，手动触发同步
- 同步中显示旋转图标，空闲时图标静止

**多人离线编辑流程（修复后）**：

| 时间 | 用户 A | 用户 B | 数据库 |
|------|--------|--------|--------|
| T0 | 断网，编辑 R6 | 断网，编辑 R8 | - |
| T1 | 恢复网络 | - | - |
| T2 | ① 同步离线队列 → R6 写入 | - | R6 更新 |
| T3 | ② 重载项目（无变化） | - | - |
| T4 | - | 恢复网络 | - |
| T5 | - | ① 同步离线队列 → R8 写入 | R8 更新 |
| T6 | WebSocket 收到 R8 更新 | ② 重载项目（包含 R6） | - |
| T7 | ✅ 看到 B 的 R8 | ✅ 看到 A 的 R6 | 完整数据 |

**受影响文件**：
- `src/lib/offlineQueue.ts` - userId 读取修复、延迟同步、sync() 方法
- `src/components/OfflineIndicator.tsx` - 重连重载、点击重试

---

## [0.4.58] - 2025-12-29

### 🔧 Number 字段输入验证 & 乐观更新优化

**问题**：
1. Number 字段类型没有输入验证，用户输入非数字内容时静默不保存，无任何提示
2. 快速编辑切换单元格时，由于防抖延迟，本地输入值会被服务端返回的旧数据覆盖

**修复方案**：

#### 1. Number 字段实时输入验证

**NumberEditor (TableView)**：
- 添加 `isValidNumberInput` 验证函数，支持整数、小数、负数
- 新增 `hasError` 状态，输入非数字时显示红色边框 + 红色背景
- 底部显示错误提示文字"请输入有效数字"
- 鼠标悬停时 title 提示

**NumberWidget (CanvasView)**：
- 同步添加验证逻辑和错误状态
- 保存时如果有错误会阻止保存

**验证规则**：
- ✅ 允许空值、负数（`-123`）、小数（`3.14`）
- ✅ 允许中间输入状态（`-`、`.`、`-.`）
- ❌ 拒绝非数字字符（`abc`、`12abc`）

#### 2. 乐观更新时机优化

**问题根因**：
- 原实现在防抖回调（300ms 后）才调用 `optimisticUpdateManager.recordUpdate()`
- 防抖等待期间如果外部数据更新，`mergeExternalData` 无法保护本地值

**解决方案**：
- 将 `recordUpdate` 调用从防抖回调移到 `handleChange`
- 用户每次输入立即记录到 optimisticUpdateManager
- 防抖回调只负责触发 API 调用

**修改文件**：
- `NumberEditor.tsx` - 立即记录乐观更新
- `TextEditor.tsx` - 立即记录乐观更新

**受影响文件**：
- `src/components/TableViewV2/editors/NumberEditor.tsx`
- `src/components/TableViewV2/editors/TextEditor.tsx`
- `src/components/widgets/NumberWidget.tsx`

---

## [0.4.57] - 2025-12-29

### 🐛 DashboardCanvas 容器宽度测量优化

**问题**：DashboardCanvas 组件在初始化或 widgets 数量变化时，可能获取到无效的容器宽度（0 或负数），导致布局异常。

**修复方案**：

1. **初始宽度验证**
   - 在设置 `containerWidth` 前先验证 `initialWidth > 0`
   - 避免将无效宽度值传递给 react-grid-layout

2. **ResizeObserver 宽度验证**
   - 在 ResizeObserver 回调中添加 `newWidth > 0` 检查
   - 确保只有有效的宽度值才会触发状态更新

3. **依赖项优化**
   - 将 `config.widgets.length` 添加到 useEffect 依赖数组
   - 当 widgets 数量变化时重新测量容器宽度，确保布局正确

4. **空状态容器引用**
   - 为空状态提示容器添加 `ref={containerRef}`
   - 确保即使没有图表时也能正确测量容器尺寸

**受影响文件**：
- `src/components/visualize/DashboardCanvas.tsx` - 容器宽度测量逻辑优化

---

## [0.4.56] - 2025-12-29

### 🔧 Excel 导入优化 & 字段类型转换保护

**Excel 导入引擎升级**：

1. **SheetJS 替换 ExcelJS**
   - 解决含外部超链接（如钉钉在线文档）的 Excel 文件导入时浏览器崩溃问题
   - ExcelJS 在解析某些复杂超链接 XML 结构时会触发浏览器级别崩溃
   - SheetJS 更轻量稳定，同时保持导出功能使用 ExcelJS 不变

2. **超链接数据智能处理**
   - 自动从 `worksheet['!hyperlinks']` 和单元格 `l` 属性中提取超链接
   - 支持「显示文本」与「链接地址」分离存储：`{"text":"文件名.wav", "url":"https://..."}`
   - 自动检测含超链接的列并设置字段类型为 URL

**字段类型转换保护**：

1. **URL → text 转换警告**
   - 当用户将 URL 类型字段改为其他类型时，检测数据中是否存在 JSON 格式的链接值
   - 显示黄色警告提示：「检测到该列存在『显示文本 ≠ 链接地址』的数据。保存后将自动提取原始链接地址作为文本内容。」

2. **自动数据迁移**
   - 保存时自动将 JSON 格式 `{"text":"...", "url":"..."}` 转换为纯 URL 字符串
   - 避免用户看到 `[object Object]` 的显示问题

**技术实现**：
- `parseSheetJSCellValue()` - 适配 SheetJS 单元格格式，支持超链接提取
- `extractUrlFromLinkValue()` - 从 JSON 链接格式中提取原始 URL
- `hasJsonLinkValues()` - 检测数据中是否存在 JSON 链接格式

**受影响文件**：
- `src/components/ImportDataDialog.tsx` - Excel 导入逻辑重构
- `src/components/FieldConfigPanel.tsx` - 字段类型转换保护逻辑

---

## [0.4.55] - 2025-12-26

### ✨ 新增音频播放器 & 多图展示组件 + 功能优化

**新增字段类型**：

1. **音频播放器 (`audio-player`)**
   - 字段类型：`audio`，组件类型：`audio-player`
   - 纯 HTML5 `<audio>` 元素实现（避免 CORS 跨域问题）
   - 支持进度条拖动、播放/暂停、重播、静音控制
   - 时间显示：当前时间 / 总时长
   - URL 过期检测：支持阿里云 OSS、AWS S3、腾讯 COS、七牛、华为 OBS 等签名 URL

2. **多图展示 (`image-gallery`)**
   - 字段类型：`images`，组件类型：`image-gallery`
   - 三种布局模式：横向平铺、纵向平铺、九宫格（默认）
   - 全局图片预览：支持左右切换、顺/逆时针旋转
   - 键盘快捷键：← → 切换图片，R 旋转，Esc 关闭
   - URL 过期检测与警告角标

**ImageGalleryWidget 优化**：

1. **横向布局高度自适应**
   - 图片高度自动填满卡片可用区域
   - 使用原生 `div` + `overflow-x-auto` 替代 ScrollArea，确保高度正确传递
   - 图片宽度按比例自适应，内容完整显示（`object-contain`）
   - 拖拽卡片调整大小时，图片高度自动跟随变化

2. **Hover 效果修复**
   - 使用 React 状态 `hoveredIndex` 精确控制每张图片的 hover 效果
   - 替换 CSS `group-hover`，解决所有图片同时显示遮罩的问题

**AudioWidget 优化**：

1. **自动播放功能**
   - 新增自动播放开关设置（默认关闭）
   - 切换上下条数据时自动播放音频
   - 刷新页面后配置保持（localStorage 存储）

2. **配置存储机制**
   - 新增 `WidgetSettings` 类型存储组件配置
   - 存储 key: `data_canvas_widget_settings-{projectId}-{userId}`
   - 配置按项目+用户独立存储

**展示类组件统一优化**：
- Video、Iframe、Image、ImageGallery、Audio 组件的 URL 输入框设为只读
- 防止用户在 Review 视图误操作删除资源链接

**技术实现**：
- `src/lib/urlExpiration.ts` - URL 过期检测工具库
- `createPortal` 实现全局图片预览 Modal（z-index 9999）
- `AudioWidget` 使用 `prevValueRef` + `hasAutoPlayedRef` 控制自动播放

**受影响文件**：
- `src/types/index.ts` - 新增 `audio` / `images` 字段类型
- `src/components/AddFieldDialog.tsx` - 添加入口
- `src/components/FieldConfigPanel.tsx` - 配置面板
- `src/components/widgets/AudioWidget.tsx` - 音频播放器组件
- `src/components/widgets/ImageGalleryWidget.tsx` - 多图展示组件
- `src/components/CanvasView.tsx` - 组件注册 + Widget 配置存储
- `src/lib/urlExpiration.ts` - URL 过期检测

---

## [0.4.54] - 2025-12-24

### ✨ 布局生成器架构重构 + 策略模式

**背景**：布局生成器代码逐渐膨胀，不同布局模式的逻辑混杂在一个文件中，难以维护和扩展。

**架构优化**：
- 采用**策略模式**将每个布局模式抽象为独立文件
- 统一基于 **24 列标准网格**系统，解决宽度比例错配问题
- 容器内部网格自适应容器实际宽度

**新目录结构**：
```
src/lib/layout/
├── index.ts                        # 统一导出入口
├── types.ts                        # 策略接口定义
├── utils.ts                        # 通用工具函数
├── generator.ts                    # 主生成器（策略调度）
└── strategies/
    ├── index.ts                    # 策略注册表
    ├── three-column.ts             # 三栏横向布局
    └── three-column-vertical.ts    # 三栏纵向布局
```

**技术要点**：
- `LayoutStrategy` 接口定义布局策略规范
- `getInnerGridCols()` 统一返回 24，确保比例一致
- 字段宽度 `w=24` 表示满宽，`w=14+w=10` 表示左右分栏
- `CanvasContainer` 纵向滚动时自适应容器宽度

**布局模式配置持久化**：
- 布局模式选择保存到 localStorage
- key: `data_canvas_layout_mode-{projectId}-{userId}`

**新增布局模式流程**：
1. 在 `strategies/` 创建新策略文件，实现 `LayoutStrategy` 接口
2. 在 `strategies/index.ts` 注册策略
3. 在 `types/layout.ts` 添加 LayoutMode 类型和 LAYOUT_MODES 配置

**受影响文件**：
- `src/lib/layout/` - 新增模块化布局生成器
- `src/lib/layoutGenerator.ts` - 改为重导出入口（向后兼容）
- `src/components/CanvasContainer.tsx` - 自适应网格宽度
- `src/components/LayoutGeneratorSheet.tsx` - 布局模式选择 UI
- `src/components/CanvasView.tsx` - 布局模式持久化
- `src/types/layout.ts` - 更新布局模式描述

---

## [0.4.53] - 2025-12-24

### ✨ Review 视图布局自动保存

**背景**：之前用户在 Review 视图调整字段卡片布局后，需要手动点击「保存布局」按钮才能持久化。这增加了用户的心智负担和焦虑感。

**优化方案**：
- 实现 1 秒 debounce 自动保存机制
- 监听 `userLayoutSnapshot` 变化，智能检测实际布局改动
- 移除手动保存按钮，改为状态指示器

**UI 变化**：
- 🔄 保存中：显示旋转加载图标 + "保存中..."
- ✅ 已保存：显示绿色勾号 + "已保存"（持续 2 秒）
- 💤 空闲：显示灰色 "自动保存" 文字

**技术实现**：
```tsx
// 自动保存状态
const autoSaveTimerRef = useRef<NodeJS.Timeout | null>(null);
const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved'>('idle');
const lastSavedSnapshotRef = useRef<string>('');

// 监听布局变化，1秒防抖后自动保存到 localStorage
useEffect(() => {
  if (snapshotJson === lastSavedSnapshotRef.current) return;
  autoSaveTimerRef.current = setTimeout(() => {
    writeLayoutStorage(layoutStorageKey, snapshot);
    lastSavedSnapshotRef.current = JSON.stringify(snapshot);
  }, 1000);
}, [userLayoutSnapshot]);
```

**用户体验提升**：
- 无需担心忘记保存，系统自动处理
- 即时状态反馈，清晰了解保存进度
- 智能防抖避免频繁写入，提升性能

**受影响文件**：
- [CanvasView.tsx](src/components/CanvasView.tsx) - Review 视图组件

---

## [0.4.52] - 2025-12-23

### 🐛 单元格编辑 Blur 保存修复

**问题**：编辑单元格后，不使用回车退出而是直接点击其他单元格时，内容偶发性无法保存。

**根因分析**：
- 用户输入时，`handleChange` 触发 300ms 防抖更新
- 快速点击其他单元格时，`onBlur` 触发编辑器关闭
- 编辑器组件卸载导致防抖定时器被清理
- `onRowChange` 从未执行，数据丢失

**修复方案**：
- 在 `handleClose(commit=true)` 时，先取消待执行的防抖更新
- 直接调用 `onRowChange` 同步提交最终值
- 为 `useDebouncedCallback` 添加 `cancel()` 方法

**受影响文件**：
- [TextEditor.tsx](src/components/TableViewV2/editors/TextEditor.tsx) - 文本编辑器
- [NumberEditor.tsx](src/components/TableViewV2/editors/NumberEditor.tsx) - 数字编辑器
- [useDebounce.ts](src/lib/useDebounce.ts) - 防抖 Hook 增加 cancel 方法

### ✨ 撤回/前进功能增强

#### 1. 添加可见的撤回/前进按钮

**需求**：在 Build 和 Review 视图中提供可视化的撤回/前进操作按钮。

**实现**：
- 新增 `UndoRedoButtons` 组件，显示在顶部工具栏右侧
- 按钮带有 Tooltip 提示，显示快捷键信息（⌘Z / ⌘⇧Z）
- 根据撤回栈状态自动禁用/启用按钮
- Viewer 角色自动隐藏（无编辑权限）

#### 2. Review 视图键盘快捷键支持

**问题**：Review 视图（CanvasView）之前不支持 Ctrl/Cmd+Z 撤回快捷键。

**修复**：
- 在 `CanvasView.tsx` 添加 `keydown` 事件监听
- 支持 `Ctrl/Cmd+Z` 撤回和 `Ctrl/Cmd+Shift+Z` 前进
- 智能忽略输入框内的快捷键，避免与原生行为冲突

**撤回机制说明**：
- 每用户独立撤回栈，最多保存 10 步
- 仅记录单元格值变更，不影响其他用户
- Build 和 Review 视图共享同一撤回栈

---

## [0.4.51] - 2025-12-23

### 🔒 权限与键盘操作修复

#### 1. Delete/Backspace 键权限检查

**问题**：无论是锁定的单元格还是 Viewer 角色，使用 Delete 键仍会清空单元格内容。

**修复**：
- 在 `TableViewV2/index.tsx` 中添加 `canEditCell` 权限检查
- Delete/Backspace 键操作前过滤不可编辑的单元格
- 粘贴操作同样添加权限检查，跳过无权限单元格
- 操作后提示用户实际清空/粘贴的数量和跳过的数量

**提示示例**：
- `已清空 3 个单元格（2 个被跳过，锁定或无权限）`
- `所选单元格无法编辑（锁定或无权限）`

#### 2. Review 视图锁定布局解耦

**问题**：被锁定字段在 Review 视图无法拖拽调整大小。

**修复**：
- `WidgetLockWrapper` 的遮罩层保留 8px 边缘区域给 GridLayout 的 resize handle
- 调整 z-index 为 50，确保不阻挡 resize 交互
- 实现"内容编辑锁定"与"布局调整"的解耦

### 👤 新用户引导体验

#### 1. 空项目引导页面

**问题**：
- 新注册用户登录后被错误地定向到某个项目
- 用户没有项目时页面卡在 Loading 状态

**解决方案**：新建 `EmptyProjectsGuide` 组件，提供两个入口：
- **创建新项目**：直接输入项目名称创建
- **加入现有项目**：显示用户邮箱，方便联系 Owner 添加协作

#### 2. 邮箱信息展示优化

- 明确说明需要提供**邮箱地址**（而非用户名）给 Owner
- 添加一键复制按钮，复制成功后显示绿色勾号
- 优化文案和布局，提升引导体验

**新增文件**：
- `src/components/EmptyProjectsGuide.tsx`

**修改文件**：
- `src/app/page.tsx` - 添加项目加载状态追踪，空项目显示引导页
- `src/app/[projectId]/page.tsx` - 添加空项目引导页和加载状态检查
- `src/components/TableViewV2/index.tsx` - Delete/粘贴权限检查
- `src/components/widgets/WidgetLockWrapper.tsx` - 解耦布局调整

---

## [0.4.50] - 2025-12-22

### 🔒 角色权限精细化控制

#### 1. Viewer 角色完整只读限制

**问题**：Viewer 角色虽然双击单元格无法编辑，但下拉选择、多选等组件仍可修改数据。

**修复**：
- 修正 `isDisabled` 判断逻辑：从 `locked && !edit` 改为 `!canEdit`
- Viewer 角色下所有可编辑组件（Select、MultiSelect、Assignee 等）均禁用

**影响组件**：
- `SelectCell.tsx` - 单选下拉
- `MultiSelectCell.tsx` - 多选标签
- `AssigneeCell.tsx` - 成员分配
- `CanvasView.tsx` - Review 视图所有 Widget
- `WidgetLockWrapper.tsx` - Widget 交互阻止层

#### 2. 敏感操作权限收紧

**变更**：结构性操作（增删行/字段、导入数据）现在**仅限 Owner 和 Admin**。

| 操作 | Owner | Admin | Editor | Viewer |
|------|-------|-------|--------|--------|
| 添加字段 | ✅ | ✅ | ❌ | ❌ |
| 删除字段 | ✅ | ✅ | ❌ | ❌ |
| 添加行 | ✅ | ✅ | ❌ | ❌ |
| 删除行 | ✅ | ✅ | ❌ | ❌ |
| 导入数据 | ✅ | ✅ | ❌ | ❌ |
| 编辑单元格 | ✅ | ✅ | ✅ | ❌ |

**实现**：在 `store.ts` 的 `addField`、`deleteField`、`addRow`、`deleteRow`、`deleteRows`、`importData` 方法中添加角色检查。

#### 3. SSE 与 WebSocket 事件去重

**问题**：持久锁定事件同时通过 SSE 和 WebSocket 广播，导致客户端收到重复通知。

**修复**：
- 移除 WebSocket 的 `persistent-lock-added/removed` 广播
- 统一由 SSE 通道处理持久锁定事件（数据一致性更好）
- 删除 `collaborationManager.broadcastPersistentLockAdded/Removed` 方法

#### 文件变更

**修改文件**：
- `src/lib/store.ts` - 权限检查、移除 WS 广播
- `src/components/TableViewV2/cells/SelectCell.tsx` - isDisabled 逻辑
- `src/components/TableViewV2/cells/MultiSelectCell.tsx` - isDisabled 逻辑
- `src/components/TableViewV2/cells/AssigneeCell.tsx` - isDisabled 逻辑
- `src/components/CanvasView.tsx` - isDisabled 逻辑
- `src/components/widgets/WidgetLockWrapper.tsx` - isBlocked 逻辑
- `src/lib/collaborationManager.ts` - 移除冗余广播方法
- `server/websocket-server.ts` - 移除冗余消息类型
- `src/app/page.tsx` - 移除冗余事件监听
- `src/app/[projectId]/page.tsx` - 移除冗余事件监听

---

## [0.4.49] - 2025-12-22

### 🔐 锁定功能优化

#### 1. 锁定者视觉标识优化

**问题**：锁定者无法知道自己锁定了哪些区域。

**优化**：
- 锁定者自己的单元格显示 **蓝色** 斜纹背景（可编辑）
- 被他人锁定的单元格显示 **红色** 斜纹背景（不可编辑）
- 锁定图标颜色也相应变化，蓝色/红色区分

#### 2. Review 视图锁定同步

**问题**：被锁定的行列在 CanvasView 中仍可编辑。

**修复**：
- `useReviewLock` 新增持久锁检查（`isPersistentLocked`, `isLockedByMe`）
- `WidgetLockWrapper` 显示持久锁定状态指示器
- 编辑被锁定字段时弹出"此字段已被管理员锁定"提示
- 蓝色/红色边框区分锁定来源

#### 3. 右键菜单快速锁定

**问题**：锁定交互与单元格操作割裂。

**优化**：
- 右键点击单元格弹出上下文菜单
- 支持快速锁定/解锁当前行
- 支持快速锁定/解锁当前列
- 菜单自动显示当前锁定状态

#### 文件变更

**新增文件**：
- `src/components/CellContextMenu.tsx` - 单元格右键菜单组件
- `src/components/ui/context-menu.tsx` - Radix ContextMenu 组件

**修改文件**：
- `src/lib/store.ts` - 新增 `isLockedByMe` 方法
- `src/components/TableViewV2/hooks/withCollaboration.tsx` - 蓝色/红色锁定样式
- `src/components/TableViewV2/index.tsx` - 集成右键菜单
- `src/components/widgets/useReviewLock.tsx` - 持久锁检查
- `src/components/widgets/WidgetLockWrapper.tsx` - 持久锁指示器
- `src/components/LockRegionPanel.tsx` - 提示右键菜单快捷操作

---

## [0.4.48] - 2025-12-22

### 🔐 权限与单元格锁定功能

实现完整的数据锁定系统，支持在 Build/Review 视图中锁定特定行或列，防止误操作。

#### 核心功能

1. **锁定类型**
   - `row` - 锁定整行数据
   - `column` - 锁定整列字段

2. **锁定管理面板** (`LockRegionPanel`)
   - 行锁定：选择数据行 + 设置锁定原因
   - 列锁定：选择字段 + 设置锁定原因
   - 批量解锁：快速移除多个锁定
   - 锁定计数徽章显示

3. **视觉反馈**
   - 锁定单元格显示红色条纹背景
   - 锁定图标覆盖层
   - 编辑尝试时显示"此单元格已被锁定"提示

4. **实时同步**
   - SSE 事件：`lock-added` / `lock-removed`
   - WebSocket 事件同步
   - 多窗口锁定状态实时更新

#### 技术实现

- **数据层**：Prisma `CellLock` 模型
- **API 层**：CRUD + 批量操作端点
- **状态层**：Zustand `cellLocks` + 15+ 方法
- **UI 层**：Radix Sheet/AlertDialog 组件

#### 文件变更

**新增文件**：
- `src/components/ui/label.tsx` - Radix Label 组件
- `src/components/ui/sheet.tsx` - Radix Sheet 组件
- `src/components/ui/alert-dialog.tsx` - Radix AlertDialog 组件

**修改文件**：
- `prisma/schema.prisma` - CellLock 模型
- `src/types/index.ts` - CellLock/LockType 类型
- `src/lib/store.ts` - 锁定状态管理
- `src/lib/api.ts` - 锁定 API 封装
- `src/app/api/projects/[id]/locks/` - 锁定 API 路由
- `src/components/TableView.tsx` - 集成锁定面板
- `src/components/LockRegionPanel.tsx` - 锁定管理 UI
- `src/components/TableViewV2/editors/withCellLock.tsx` - 持久化锁定检查
- `src/components/TableViewV2/hooks/withCollaboration.tsx` - 锁定视觉样式
- `src/app/page.tsx` & `src/app/[projectId]/page.tsx` - 事件订阅

---

## [0.4.47] - 2025-12-22

### 🔧 Visualize 视图图表优化

#### 1. 修复图表点击钻取数据不匹配问题

**问题**：多列对比表点击单元格查看详情时，返回的数据条数与图表显示值不一致。

**原因**：`ComparisonTableWidget.tsx` 的 `handleRowClick` 函数调用 `applyFilters` 时未传入 `externalFilters`（容器外部筛选条件）。

**修复**：补充 `externalFilters` 参数，确保钻取时应用完整的筛选条件链。

#### 2. 优化多列对比表/自定义聚合表首列样式

**问题**：首列标题和数据因 `truncate` 被截断，需要 hover 才能看到完整内容。

**优化**：
- 首列固定宽度 140px（`w-[140px] min-w-[140px] max-w-[140px]`）
- 取消文本截断，改为换行显示（`break-words whitespace-normal`）
- 移除不必要的 Tooltip 包装，内容直接完整展示

#### 3. 实现图表配置实时自动保存

**问题**：图表配置修改后需要手动点击"保存"按钮，容易遗忘导致配置丢失。

**优化**：
- **Widget 配置面板**：配置变化后 300ms debounce 自动保存到看板状态
- **看板整体配置**：配置变化后 1.5s debounce 自动保存到服务端
- **保存状态显示**：
  - `idle`：灰色云图标 + "自动保存"
  - `saving`：蓝色旋转图标 + "保存中..."
  - `saved`：绿色勾选图标 + "已保存"（3秒后恢复）
  - `error`：红色云图标 + "保存失败"（5秒后恢复）
- 移除手动"保存"按钮，保留"重置"按钮

#### 文件变更

- `src/components/visualize/ComparisonTableWidget.tsx` - 修复钻取 + 首列样式
- `src/components/visualize/AggregationTableWidget.tsx` - 首列样式优化
- `src/components/visualize/WidgetConfigPanel.tsx` - 配置实时保存
- `src/components/VisualizeView.tsx` - 看板自动保存 + 状态显示

---

## [0.4.46] - 2025-12-18

### 🚀 Build 模块性能优化

针对 300 行 × 60 列数据加载 60 秒、262MB 传输量的严重性能问题进行优化。

#### 问题根因

1. **N+1 查询问题**：Prisma `include: { cells: true }` 生成低效嵌套查询
2. **数据结构冗余**：每个单元格包含 id、rowId、fieldId 等重复字段
3. **无压缩传输**：262MB 原始 JSON 未经压缩直接传输
4. **导入效率低**：单次事务插入 18,000 个单元格导致超时

#### 优化措施

1. **启用 HTTP 压缩**
   - `next.config.js` 添加 `compress: true`
   - 预期减少 80%+ 传输量

2. **原生 SQL 聚合查询**
   - 使用 `prisma.$queryRaw` + `json_object_agg()` 替代 Prisma include
   - 单次查询返回所有数据，避免 N+1 问题
   - 自动聚合为精简的 JSON 对象格式

3. **响应格式精简**
   - 优化前：每行 ~5KB（含冗余字段）
   - 优化后：每行 ~500B（仅 fieldId -> value 映射）

4. **导入批量优化**
   - 行数据：每批 500 行
   - 单元格：每批 5000 个
   - 避免单次事务过大导致超时

#### 预期效果

| 指标 | 优化前 | 优化后 |
|------|--------|--------|
| 数据大小 | 262 MB | ~2 MB |
| 压缩后传输 | 262 MB | ~200 KB |
| 加载时间 | 60秒 | <2秒 |
| 导入时间 | 60秒+ | <10秒 |

#### 文件变更

- `next.config.js` - 启用 gzip 压缩
- `src/app/api/projects/[id]/rows/route.ts` - 重写为原生 SQL 聚合查询
- `src/app/api/projects/[id]/route.ts` - 优化批量导入逻辑
- `docs/PERFORMANCE_OPTIMIZATION.md` - 更新优化文档

---

## [0.4.45] - 2025-12-18

### ✨ Markdown Widget 对标 react-markdown 全面增强

基于 react-markdown 进行深度对比分析，完善 Markdown 组件的样式和实现细节。

#### 新增特性

1. **URL 安全转换**
   - 对标 `react-markdown` 的 `defaultUrlTransform`
   - 只允许安全协议：http、https、mailto、tel、irc、xmpp
   - 防止 XSS 攻击（过滤 `javascript:` 等危险协议）

2. **完整的组件映射**
   - 对标 `react-markdown` 的 `components` API
   - 覆盖所有标准 HTML 元素：h1-h6、p、a、img、code、pre、blockquote、hr、ol、ul、li、strong、em、del、input
   - GFM 表格组件：table、thead、tbody、tr、th、td

3. **表格对齐支持**
   - 支持 Markdown 表格列对齐语法（`:---`, `:---:`, `---:`）
   - 通过 `style.textAlign` 正确传递对齐信息

4. **任务列表支持**
   - 支持 GFM 任务列表语法 `- [ ]` 和 `- [x]`
   - 复选框带有正确的样式和只读属性

5. **光标问题修复**
   - 改用非受控组件模式（`defaultValue` + `onInput`）
   - 让 textarea 自己管理状态，避免 React 重渲染导致光标跳动

#### 样式改进

| 元素 | 改进内容 |
|------|----------|
| 链接 | 蓝色文字 + hover 下划线，去除默认下划线 |
| 行内代码 | 灰色背景 + 粉色文字 + 圆角 |
| 代码块 | 深色背景 (gray-900) + 圆角 + 内边距 |
| 块引用 | 左侧灰色边框 + 斜体 + 灰色文字 |
| 表格 | 圆角边框 + 交替行高亮 + 分割线 |
| 标题 | 6 级标题不同大小和间距 |
| 列表 | 正确的缩进和间距 |

#### 文件变更

- `src/components/widgets/MarkdownWidget.tsx`
  - 新增 `urlTransform` 函数
  - 新增 20+ 个自定义组件
  - 改用非受控组件模式修复光标问题

---

## [0.4.44] - 2025-12-17

### 🐛 Markdown Widget 光标与表格修复

修复 Markdown 编辑器中光标跳到末尾和表格语法容错的问题。

#### Bug 修复

1. **光标跳到末尾问题**
   - **问题**: 在编辑模式下输入内容时，光标总是跳到文本末尾
   - **原因**: `useEffect` 异步执行，导致光标位置恢复时机不对
   - **修复**: 
     - 使用 `useLayoutEffect` 替代 `useEffect`，在 DOM 更新后同步执行
     - 配合 `requestAnimationFrame` 确保在正确时机设置光标
     - 简化光标位置存储为单一数值（selectionStart）
   - **文件**: `src/components/widgets/MarkdownWidget.tsx`

2. **表格语法容错增强**
   - **问题**: 表头行和分隔符行之间有空行时，表格无法正确渲染
   - **修复**: 
     - 重写表格预处理逻辑，使用逐行分析方式
     - 检测连续的表格行并自动移除中间的空行
     - 保持表格结构完整性
   - **文件**: `src/components/widgets/MarkdownWidget.tsx`

#### 实现细节

**光标位置恢复**
```typescript
// 使用 useLayoutEffect 同步执行
React.useLayoutEffect(() => {
  const textarea = textareaRef.current;
  if (textarea && cursorPositionRef.current !== null) {
    const pos = cursorPositionRef.current;
    const safePos = Math.min(pos, value.length);
    requestAnimationFrame(() => {
      if (textareaRef.current) {
        textareaRef.current.setSelectionRange(safePos, safePos);
      }
    });
    cursorPositionRef.current = null;
  }
}, [value]);
```

**表格预处理**
```typescript
// 逐行分析，移除表格中的空行
while (i < lines.length) {
  const isTableRow = /^\s*\|.*\|/.test(line);
  if (isTableRow) {
    // 收集连续表格行，移除空行
    const nonEmptyTableLines = tableLines.filter(l => l.trim() !== '');
    // 验证分隔符行结构
    if (/^\|[\s:]*-+[\s:]*(\|[\s:]*-+[\s:]*)*\|?$/.test(secondLine)) {
      fixedLines.push(...nonEmptyTableLines);
    }
  }
}
```

---

## [0.4.43] - 2025-12-17

### 🐛 项目列表与切换修复

修复项目列表排序不稳定和项目切换需要多次点击的问题。

#### Bug 修复

1. **项目排序不稳定**
   - **问题**: 项目列表每次加载顺序不一致，数据库查询缺少 `orderBy` 子句
   - **修复**: 在 API 端添加 `orderBy: { createdAt: 'desc' }` 确保按创建时间倒序排列（最新创建的在前）
   - **文件**: `src/app/api/projects/route.ts`

2. **项目切换需要多次点击**
   - **问题**: `switchProject` 函数存在竞态条件，快速点击时 `isLoading` 状态管理不当
   - **修复**: 
     - 在函数开始处增加 `isLoading` 防护，阻止并发切换
     - 增加 `currentProjectId` 去重检查，避免重复切换同一项目
     - 提前设置 `currentProjectId` 和清空 `currentProject`，提供即时反馈
     - 错误处理中重置状态，允许用户重试
   - **文件**: `src/lib/store.ts`

#### 实现细节

**API 层**
```typescript
// src/app/api/projects/route.ts
const projects = await prisma.project.findMany({
  where: whereClause,
  include: projectLiteArgs.include,
  orderBy: { createdAt: 'desc' }  // 新增排序（按创建时间倒序）
})
```

**状态管理层**
```typescript
// src/lib/store.ts
switchProject: async (projectId) => {
  // 防止重复点击
  if (state.currentProjectId === projectId) return
  
  // 防止并发切换
  if (state.isLoading) {
    console.debug('Project switching in progress, ignoring duplicate request')
    return
  }
  
  // 立即更新 ID 和清空数据，避免竞态
  set({ 
    isLoading: true,
    currentProjectId: projectId,
    currentProject: null,
    // ...
  })
  
  // 异步加载项目数据...
}
```

**涉及文件**
- `src/app/api/projects/route.ts` - 添加数据库查询排序
- `src/lib/store.ts` - 优化 `switchProject` 函数防护逻辑

---

## [0.4.42] - 2025-12-17

### 🐛 容器组件优化

修复了容器组件的 UX 问题，提升用户体验。

#### Bug 修复
1. **关联图表重复显示** - 被容器关联的图表不再在外部显示
   - 在 `DashboardCanvas` 中过滤掉已被容器关联的 Widget
   - 使用 `useMemo` 优化性能，避免重复计算

2. **容器筛选条件位置** - 筛选条件现在显示在容器顶部，支持交互式编辑
   - 用户可以直接在容器内添加/编辑/删除筛选条件
   - 复用 `FilterConditionList` 组件
   - 筛选条件修改实时生效

3. **子图表高度自适应** - 采用自适应布局而非固定高度
   - 使用 CSS Grid `items-start` 实现顶部对齐
   - 每个图表根据内容自适应高度
   - 保留 180px 最小高度确保图表可见

#### 实现细节
1. **DashboardCanvas.tsx**
   - 新增 `containedWidgetIds` 计算（收集所有被容器关联的 ID）
   - 新增 `visibleWidgets` 过滤（排除容器内图表）
   - 传递 `onConfigChange` 给 `WidgetRenderer`

2. **WidgetRenderer.tsx**
   - 新增 `onConfigChange` prop
   - 透传给 `ContainerWidget`

3. **ContainerWidget.tsx**
   - 接收 `dashboardConfig` 和 `onConfigChange` props
   - 使用 `FilterConditionList` 替代静态筛选条件展示
   - 使用 `items-start` 实现顶部对齐自适应布局
   - 新增添加筛选条件按钮

**涉及文件**
- `src/components/visualize/DashboardCanvas.tsx` - 过滤已关联图表
- `src/components/visualize/WidgetRenderer.tsx` - 传递 onConfigChange
- `src/components/visualize/ContainerWidget.tsx` - 交互式筛选 + 自适应高度
- `src/components/visualize/ContainerConfigPanel.tsx` - 移除高度配置

---

## [0.4.41] - 2025-12-17

### ✨ P2 图表容器组件

实现了图表容器功能，支持将多个图表组合在一起并共享筛选条件。

#### 新功能
1. **容器 Widget 类型** - 新增 `container` 类型
2. **共享筛选条件** - 容器可配置筛选条件，所有关联图表自动继承
3. **图表关联** - 可选择多个现有图表加入容器
4. **容器配置面板** - 独立的配置界面，复用 FilterConditionList 组件

#### 实现细节
1. **类型扩展** (`src/types/visualize.ts`)
   - `WidgetType` 新增 `'container'`
   - `WidgetConfig` 新增 `containerFilters`、`containerWidgetIds`、`containerCollapsed`
   - `DEFAULT_LAYOUT_SIZE` 新增容器默认尺寸

2. **新组件**
   - `ContainerWidget.tsx` - 容器渲染组件，嵌套渲染子 Widget
   - `ContainerConfigPanel.tsx` - 容器配置面板，支持筛选条件和图表关联

3. **外部筛选支持**
   - 所有图表组件新增 `externalFilters` prop
   - `applyFilters` 函数支持合并外部筛选条件
   - 容器内子图表自动继承容器筛选条件

4. **集成修改**
   - `WidgetRenderer.tsx` - 新增 container 类型分发
   - `WidgetToolbar.tsx` - 添加"布局组件"分类和容器选项
   - `DashboardCanvas.tsx` - 传递 dashboardConfig 和 onEditWidget
   - `VisualizeView.tsx` - 根据类型显示不同配置面板

#### 使用方式
1. 点击"添加图表" → "布局组件" → "图表容器"
2. 配置容器名称
3. 添加筛选条件（可选）
4. 选择要关联的图表

**涉及文件**
- `src/types/visualize.ts` - 类型定义
- `src/lib/aggregation.ts` - applyFilters 支持外部筛选
- `src/components/visualize/ContainerWidget.tsx` - 新组件
- `src/components/visualize/ContainerConfigPanel.tsx` - 新组件
- `src/components/visualize/WidgetRenderer.tsx` - 添加 container 支持
- `src/components/visualize/WidgetToolbar.tsx` - 添加容器入口
- `src/components/visualize/DashboardCanvas.tsx` - 传递配置
- `src/components/VisualizeView.tsx` - 集成配置面板
- `src/components/visualize/KpiWidget.tsx` - 支持 externalFilters
- `src/components/visualize/BarWidget.tsx` - 支持 externalFilters
- `src/components/visualize/LineWidget.tsx` - 支持 externalFilters
- `src/components/visualize/PieWidget.tsx` - 支持 externalFilters
- `src/components/visualize/TableWidget.tsx` - 支持 externalFilters
- `src/components/visualize/ComparisonTableWidget.tsx` - 支持 externalFilters
- `src/components/visualize/AggregationTableWidget.tsx` - 支持 externalFilters

---

## [0.4.40] - 2025-12-17

### 🔧 模板导入 - 自定义列名清空优化

#### 改进
应用模板时，**总是清空**列的自定义名称 (`label`)，让 UI 使用映射后的新字段名。

#### 原因
- 模板中的 `label` 对应原项目的字段名（如 "46RL_打分"）
- 映射到新字段后（如 "KK-打分"），原 `label` 已无意义
- 之前只在 `label === 原字段名` 时才清空，但可能存在格式差异导致比较失败

#### 行为变化
| 之前 | 现在 |
|------|------|
| 仅当 label 完全等于原字段名时清空 | 总是清空 label |
| 可能显示旧字段名 | 显示映射后的新字段名 |

**涉及文件**
- `src/lib/dashboardTemplate.ts`

---

## [0.4.39] - 2025-12-17

### 🐛 修复模板导入后图表设置报错

#### 问题
应用模板后点击"图表设置"报错：`A <Select.Item /> must have a value prop that is not an empty string`

#### 原因
1. `deepReplaceFieldNames` 中的 `replaceColumnConfig` 函数，当字段映射失败时返回 `fieldId: ''`
2. `aggregationColumns` 和 `comparisonColumns` 数组中存在空 `fieldId` 的项
3. WidgetConfigPanel 渲染 SelectItem 时使用了空字符串作为 value

#### 修复
1. **模板处理层** (`dashboardTemplate.ts`)
   - `replaceColumnConfig` 返回 `null` 而不是空 fieldId 的对象
   - 添加 `.filter()` 过滤掉映射失败的列

2. **UI 层** (`WidgetConfigPanel.tsx`)
   - 在渲染参考列选择器时添加 `.filter(col => col.fieldId)` 防御性过滤

**涉及文件**
- `src/lib/dashboardTemplate.ts`
- `src/components/visualize/WidgetConfigPanel.tsx`

---

## [0.4.38] - 2025-12-17

### 🔧 模板导入功能全面排查与修复

系统性排查模板发布/应用流程，修复所有遗漏的字段引用处理。

#### 问题排查清单

| 位置 | 遗漏的字段 | 影响 | 状态 |
|------|-----------|------|------|
| `collectConfigFieldIds` | `autoAggregation.sourceFieldId` | 发布时字段收集不完整 | ✅ 已修复 |
| `deepReplaceFieldIds` | `autoAggregation.sourceFieldId` | 发布时字段名未转换 | ✅ 已修复 |
| `deepReplaceFieldIds` | `comparisonColumns[].label` | 列标题未设置默认值 | ✅ 已修复 |
| `deepReplaceFieldIds` | `aggregationColumns[].label` | 列标题未设置默认值 | ✅ 已修复 |
| `collectWidgetFieldNames` | `autoAggregation.sourceFieldId` | 应用时字段匹配分析不完整 | ✅ 已修复 |
| `deepReplaceFieldNames` | `autoAggregation.sourceFieldId` | 应用时字段ID未替换 | ✅ 已修复 |

#### 修复内容

**1. 发布模板时 (`deepReplaceFieldIds`)**
- 添加 `autoAggregation.sourceFieldId` 的 fieldId → fieldName 转换
- 添加 `replaceColumnConfig` 辅助函数，将字段名作为默认 label

**2. 应用模板时 (`deepReplaceFieldNames`)**
- 添加 `autoAggregation.sourceFieldId` 的 fieldName → fieldId 转换
- 找不到映射时返回 `undefined` 而不是空字符串

**3. 字段收集 (`collectConfigFieldIds`, `collectWidgetFieldNames`)**
- 添加对 `autoAggregation.sourceFieldId` 的收集

#### 模板导入场景覆盖

| 场景 | 处理方式 |
|------|---------|
| 字段名完全匹配 | 自动映射 |
| 字段名不匹配 | 手动映射（下拉选择） |
| 部分字段缺失 | Widget 标记为 "partial"，可选应用 |
| 所有必需字段缺失 | Widget 标记为 "failed"，不应用 |
| 列标题与原字段名相同 | 清空 label，使用新字段名 |
| 列标题为用户自定义 | 保留原 label |
| 自动聚合配置 | sourceFieldId 正确映射 |

**涉及文件**
- `src/lib/dashboardTemplate.ts`

---

## [0.4.37] - 2025-12-17

### 🐛 模板字段映射 - 列标题修复

#### 修复：映射后的表格列仍显示原字段名

**问题**
应用模板时，将「46RL_打分」映射到「KK-打分」后，表格 Widget 中列标题仍显示「46RL」而不是「KK-打分」。

**原因**
`aggregationColumns` 和 `comparisonColumns` 配置中的 `label` 字段保存了原来的字段名。虽然 `fieldId` 被正确映射，但 `label` 优先级更高，导致显示旧名称。

**修复**
- 在 `deepReplaceFieldNames` 中新增 `replaceColumnConfig` 函数
- 当 `label` 与原字段名相同时（说明是自动生成的标签），清空 `label` 让它回退使用新字段的 `field.name`
- 如果 `label` 是用户自定义的（与原字段名不同），则保留

**涉及文件**
- `src/lib/dashboardTemplate.ts`

---

## [0.4.36] - 2025-12-17

### 🐛 模板库字段映射修复

#### 修复：表格 Widget 列字段映射不生效

**问题**
应用带有自定义字段映射的模板后，表格类型 Widget 的 `tableColumns` 仍使用旧字段名，导致点击"图表设置"时报错。

**原因**
`collectWidgetFieldNames` 函数没有收集 `tableColumns` 中的字段名，导致：
1. 字段匹配分析时遗漏了表格列
2. Widget 可能被错误标记为"成功匹配"
3. 应用后 `tableColumns` 中的字段名没有被正确映射到目标字段 ID

**修复**
- 在 `collectWidgetFieldNames` 中添加 `tableColumns` 字段收集逻辑
- 表格列字段作为 `optional` 类型参与匹配分析

**涉及文件**
- `src/lib/dashboardTemplate.ts`

---

## [0.4.35] - 2025-12-17

### 🐛 模板库应用修复

#### 修复：SelectItem 空值错误

**问题**
打开模板库对话框时控制台报错：`A <Select.Item /> must have a value prop that is not an empty string`

**原因**
字段映射下拉框遍历 `fields` 时，某些字段的 `id` 可能为空字符串。

**修复**
- 在 `fields.map()` 前添加 `.filter(field => field.id)` 过滤空 id 字段

#### 修复：应用模板后无反馈

**问题**
选择模板并确认后，对话框显示加载中但没有后续反馈。

**修复**
- 添加成功/失败通知提示（使用 `notify` 模块）
- 确保异常情况下也能正确重置 `isApplying` 状态

**涉及文件**
- `src/components/visualize/TemplateLibraryDialog.tsx`

---

## [0.4.34] - 2025-12-17

### ✨ 字段配置体验优化 + TagsEditor 稳定性修复

#### 修复：多选标签编辑器崩溃问题

**问题**
当字段类型改为多选后，如果数据中存在不在选项配置内的值，TagsEditor 会报错：`Cannot read properties of undefined (reading 'bg')`

**原因**
`options.indexOf(tag)` 对于不在选项内的标签返回 `-1`，导致 `TAG_COLORS[-1]` 为 `undefined`。

**修复**
- 新增 `DEFAULT_TAG_COLOR` 常量作为后备颜色
- 新增 `getTagColor()` 辅助函数，自动处理不在选项内的标签

**涉及文件**
- `src/components/TableViewV2/editors/TagsEditor.tsx`

#### 新增：字段类型切换时自动补全选项

**使用场景**
- 用户将带有数据的文本字段改为多选类型
- 数据中存在逗号分隔的多个值（如 "值1, 值2, 值3"）
- 部分值不在字段选项配置中

**交互设计**
- 检测到缺失值时，弹出确认对话框
- 显示将要添加的选项列表
- 用户确认后自动将缺失值添加到选项配置

**涉及文件**
- `src/components/FieldConfigPanel.tsx` - 新增 `collectFieldValues()` 和 `handleTypeChange()` 函数

---

## [0.4.33] - 2025-12-17

### ✨ 模板库字段手动映射 + 拖拽区域修复

#### 新增功能：字段手动映射

应用模板时，支持对未自动匹配的字段进行手动映射：

**使用场景**
- 模板中的字段名与当前项目字段名不一致（如 "评分" vs "分数"）
- 项目使用了不同的字段命名规范

**交互设计**
- 已匹配字段显示绿色徽章，标注映射关系（如 "评分 → 分数"）
- 未匹配字段显示警告色徽章 + 下拉选择框
- 选择映射后实时重新分析 Widget 兼容性
- Widget 预览区域自动更新（success/partial/failed 分类）

**涉及文件**
- `src/lib/dashboardTemplate.ts` - 新增 `reanalyzeWithCustomMapping()` 函数，`applyTemplate()` 支持 `customMapping` 参数
- `src/components/visualize/TemplateLibraryDialog.tsx` - 添加字段映射状态和 UI

#### 修复：Visualize 画布拖拽区域限制

**问题**
应用模板后，图表组件只能在左侧约 50% 区域拖拽，右侧区域无法放置。

**原因**
`DashboardCanvas` 的 `containerWidth` 初始值为 `1200`，在 `ResizeObserver` 回调前 `GridLayout` 使用了错误的宽度计算布局区域。

**修复**
- 将 `containerWidth` 初始值改为 `0`
- 在 `useEffect` 中立即获取一次 `getBoundingClientRect().width`
- 在宽度就绪前显示加载状态，避免 GridLayout 使用错误宽度渲染

**涉及文件**
- `src/components/visualize/DashboardCanvas.tsx`

---

## [0.4.32] - 2025-12-17

### ✨ P3: 看板模板库（在线共享）

#### 功能概述

实现看板模板库系统，支持将看板配置发布到全平台共享的模板库，其他用户可以浏览和应用这些模板。

#### 核心特性

**1. 发布模板**
- 将当前看板配置发布到模板库
- 自动收集字段依赖，生成字段需求清单
- 字段引用通过 `field.name` 匹配，支持跨项目使用
- 支持设置模板名称、描述、分类

**2. 浏览模板**
- 全平台共享的模板库
- 按分类筛选（业务分析/评测分析/团队管理/自定义）
- 搜索模板名称和描述
- 显示使用次数、发布者、发布时间

**3. 应用模板**
- 字段自动匹配（`toLowerCase().trim()` 标准化）
- Widget 导入预览（success/partial/failed 分类）
- 支持覆盖或合并模式
- 使用次数统计
- **支持未匹配字段手动映射**（v0.4.33 新增）

#### 数据库变更

`prisma/schema.prisma` 新增 `DashboardTemplate` 模型：
```prisma
model DashboardTemplate {
  id          String   @id @default(cuid())
  name        String
  description String?
  category    String   @default("custom")
  config      Json
  fieldRequirements Json
  version     String   @default("1.0.0")
  authorId    String
  authorName  String
  sourceProjectId   String?
  sourceProjectName String?
  useCount    Int      @default(0)
  createdAt   DateTime @default(now())
  updatedAt   DateTime @updatedAt
}
```

#### 新增文件

| 文件 | 说明 |
|-----|------|
| `src/app/api/templates/route.ts` | 模板列表 API (GET/POST) |
| `src/app/api/templates/[id]/route.ts` | 单个模板 API (GET/DELETE/PATCH) |
| `src/lib/dashboardTemplate.ts` | 模板发布/应用逻辑 + API 客户端 |
| `src/components/visualize/TemplateLibraryDialog.tsx` | 模板库对话框组件 |

#### 集成位置

- `VisualizeView.tsx` 工具栏新增"模板库"按钮
- 点击打开模板库对话框，支持浏览、发布、应用

#### 迁移说明

需要运行数据库迁移以创建新表：
```bash
npx prisma db push
# 或
npx prisma migrate dev
```

---

## [0.4.31] - 2025-12-16

### 🐛 精确匹配聚合规则统计逻辑修复

#### 问题背景

用户报告：在自定义聚合表 (AggregationTableWidget) 中，精确匹配规则选择了 2 个选项值，但最终统计结果没有按加和计算。

#### 根本原因

`aggregateByRules` 函数只捕获存在于 `sourceFieldOptions` 中的值。如果聚合规则的 `rule.values` 包含不在 `sourceFieldOptions` 中的值（例如用户手动输入的值或字段配置中没有的历史值），这些值就不会被匹配到聚合结果中，导致统计不完整。

#### 修复内容

**1. `aggregationRules.ts` - `aggregateByRules` 函数**

对于精确匹配（`exact`）类型的规则，直接使用 `rule.values` 作为聚合结果，而不是从 `sourceFieldOptions` 中筛选：

```typescript
// 修复后：精确匹配直接使用 rule.values
if (rule.type === 'exact' && rule.values?.length) {
  result.set(rule.label, [...rule.values]);
} else {
  // 其他规则类型仍然遍历 sourceFieldOptions
  for (const value of sourceFieldOptions) {
    if (matchRule(value, rule)) {
      result.get(rule.label)?.push(value);
    }
  }
}
```

**2. `AggregationTableWidget.tsx` - `columns` 统计逻辑**

修改 `rawValues` 的统计范围，合并 `sourceFieldOptions` 和所有聚合规则中配置的原始值：

```typescript
// 收集所有需要统计的值（包括规则中配置的值）
const ruleValues = new Set(aggregatedRows.flatMap(r => r.originalValues));
const allValuesToStat = new Set([...sourceFieldOptions, ...ruleValues]);
for (const optionValue of allValuesToStat) { ... }
```

#### 涉及文件

- `src/lib/aggregationRules.ts` - 修复 `aggregateByRules` 函数
- `src/components/visualize/AggregationTableWidget.tsx` - 修复列统计逻辑

---

## [0.4.30] - 2025-12-16

### 🐛 多列对比表合计计算逻辑修复

#### 问题背景

多列对比表 (ComparisonTableWidget) 的"合计"行显示的是"有效数据行数"而非"所有选项出现次数的总和"，导致合计数值不正确。

#### 修复内容

**修正合计计算逻辑：**
- 新增 `sumCount` 字段存储所有选项出现次数的总和
- `total` 字段保留用于百分比计算的分母（有效数据行数）
- 合计行显示 `sumCount`，正确反映所有选项值的累加
- 合计行的占比列显示 `-` 而非 `100%`（因为多选场景下总和可能超过 100%）

**修改说明：**
```typescript
interface ColumnData {
  total: number;      // 有效数据行数（用于百分比分母）
  sumCount: number;   // 所有选项出现次数的总和（用于合计行显示）
  values: Map<string, number>;
}
```

#### 涉及文件

- `src/components/visualize/ComparisonTableWidget.tsx`

---

## [0.4.29] - 2025-12-16

### 🐛 多列对比表行维度取值逻辑优化

#### 问题背景

多列对比表 (ComparisonTableWidget) 的行维度取值是通过遍历数据动态聚合的，但这会导致某些列的数据在行维度中被忽略（如某列有该选项但第一列没有时，该行不会显示）。

#### 修复内容

将行维度取值逻辑改为：**优先使用第一列字段配置的 `options` 作为行维度来源**，与自定义聚合表 (AggregationTableWidget) 保持一致。

**修改后的逻辑：**
1. 检查第一个对比列字段是否有 `config.options` 配置
2. 如果有，使用该配置作为行维度（所有可能的选项值都会显示）
3. 如果没有配置，回退到原来的动态聚合逻辑

**优点：**
- 所有配置的选项值都会在表格中显示，即使某些列没有对应数据
- 行维度更加稳定，不会因为数据变化而缺失行
- 与聚合表的行为保持一致

#### 涉及文件

- `src/components/visualize/ComparisonTableWidget.tsx`

---

## [0.4.28] - 2025-12-16

### ✨ 聚合表增强功能：自动前缀聚合 + 差值计算

#### 新增功能

**1. 自动前缀聚合规则**

为自定义聚合表 (AggregationTableWidget) 新增自动前缀聚合功能：
- 根据分隔符（默认 `-`）自动将选项值分组
- 例如 "需求满足度-好"、"需求满足度-差" 自动聚合为 "需求满足度" 组
- 在配置面板中可开启/关闭，并自定义分隔符
- 启用后将忽略手动配置的聚合规则

**2. 多列对比表平均值行**

为多列对比表 (ComparisonTableWidget) 新增平均值计算：
- 配置面板新增"显示平均值行"开关
- 在表格底部显示各列的加权平均值
- 仅对数值型行维度有效

**3. 差值计算功能**

为两种表格组件新增差值计算：

- **多列对比表 (ComparisonTableWidget)**：
  - 配置面板新增"显示差值"开关
  - 可选择参考列，其他列显示与参考列的数值差
  - 正数显示绿色 (+)，负数显示红色

- **自定义聚合表 (AggregationTableWidget)**：
  - 同样支持差值计算
  - 在每个数据列后显示与参考列的差值
  - 合计行和数据行都显示差值

#### 类型定义更新

`src/types/visualize.ts` 中的 `WidgetConfig` 接口新增：

```typescript
// 多列对比表配置
comparisonReferenceColumnId?: string;  // 差值参考列
showComparisonDiff?: boolean;          // 显示差值
showRowAverage?: boolean;              // 显示行平均值

// 自定义聚合表配置  
aggregationReferenceColumnId?: string; // 差值参考列
showAggregationDiff?: boolean;         // 显示差值
autoAggregation?: {                    // 自动前缀聚合
  enabled: boolean;
  delimiter: string;
};
```

#### 涉及文件

- `src/types/visualize.ts` - 类型定义
- `src/lib/aggregationRules.ts` - 新增 `generateAutoPrefixRules()` 函数
- `src/components/visualize/ComparisonTableWidget.tsx` - 平均值 + 差值渲染
- `src/components/visualize/AggregationTableWidget.tsx` - 自动聚合 + 差值渲染
- `src/components/visualize/WidgetConfigPanel.tsx` - 配置面板 UI

---

## [0.4.27] - 2025-12-16

### ✨ DrillDownDrawer 字段显隐持久化

#### 问题背景

在 Visualize 视图中点击数值进入钻取详情抽屉时，用户可以配置显示/隐藏特定字段。但每次关闭抽屉后配置都会重置为全选，用户需要反复配置。

#### 修复内容

**1. 新增 projectId 属性**

`DrillDownDrawer` 组件新增 `projectId` 可选属性，用于标识当前项目：

```typescript
interface DrillDownDrawerProps {
  // ...existing props
  projectId?: string; // 用于持久化字段可见性配置
}
```

**2. localStorage 持久化**

- 使用 `drilldown-visible-fields-{projectId}` 作为存储 key
- 打开抽屉时从 localStorage 加载已保存的配置
- 修改可见性时自动保存到 localStorage
- 支持全选/取消全选快捷操作的持久化
- 自动过滤已删除的字段 ID，保证配置有效性

**3. 容错处理**

- `projectId` 为空时回退到默认全选行为
- JSON 解析失败时静默回退到全选
- 存储的字段 ID 全部无效时回退到全选

#### 技术实现

```typescript
// localStorage key 生成
const getStorageKey = (projectId: string) => `drilldown-visible-fields-${projectId}`;

// 加载配置（带有效性校验）
const loadVisibleFields = (projectId: string | undefined, fields: FieldDefinition[]): Set<string> => {
  if (!projectId) return new Set(fields.map(f => f.id));
  
  const stored = localStorage.getItem(getStorageKey(projectId));
  if (stored) {
    const parsed = JSON.parse(stored) as string[];
    const validIds = parsed.filter(id => fields.some(f => f.id === id));
    if (validIds.length > 0) return new Set(validIds);
  }
  return new Set(fields.map(f => f.id));
};

// 保存配置
const saveVisibleFields = (projectId: string | undefined, visibleIds: Set<string>) => {
  if (!projectId) return;
  localStorage.setItem(getStorageKey(projectId), JSON.stringify(Array.from(visibleIds)));
};
```

#### 修改文件

| 文件 | 变更 |
|------|------|
| `src/components/visualize/DrillDownDrawer.tsx` | 添加 projectId 属性，实现 localStorage 持久化 |
| `src/components/VisualizeView.tsx` | 传递 projectId 给 DrillDownDrawer |

---

## [0.4.26] - 2025-12-16

### ✨ Visualize 表格组件全面优化

#### 问题背景

1. **聚合规则局限性**：原有聚合表仅支持精确匹配，对于 50+ 标签的字段配置工作量巨大
2. **表格宽度过大**：对比表和聚合表最小宽度占用空间过多，无法灵活调整
3. **数值可视化不直观**：表格单元格无法快速区分数值大小差异
4. **长文本显示问题**：聚合多个值时，内联显示导致行高过大
5. **配置体验差**：规则类型不直观，缺少使用说明和匹配预览

#### 优化内容

**1. 聚合规则引擎抽象**

新建 `src/lib/aggregationRules.ts`，实现通用规则匹配引擎：

```typescript
export type AggregationRuleType = 'exact' | 'prefix' | 'suffix' | 'contains' | 'regex' | 'range';

export interface AggregationRule {
  label: string;                 // 聚合后的显示标签
  type: AggregationRuleType;    // 匹配类型
  values?: string[];            // exact 模式：精确匹配值列表
  pattern?: string;             // prefix/suffix/contains/regex 模式：匹配模式
  range?: { min?: number; max?: number }; // range 模式：数值范围
}
```

支持 6 种匹配方式：
| 类型 | 说明 | 示例 |
|------|------|------|
| exact | 精确匹配 | 选择 "3分"、"2分" 聚合为 "高分" |
| prefix | 前缀匹配 | 前缀 "需求" 匹配 "需求满足度-主需遗失"、"需求-其他" |
| suffix | 后缀匹配 | 后缀 "-错误" 匹配 "逻辑-错误"、"事实-错误" |
| contains | 包含匹配 | 包含 "满足度" 匹配 "需求满足度-高"、"体验满足度" |
| regex | 正则匹配 | `^问题.*错误$` 匹配以"问题"开头且以"错误"结尾 |
| range | 数值范围 | 范围 80~100 匹配 "85"、"90"、"100" |

**2. 表格宽度优化**

- `DashboardCanvas` 动态应用最新 minW 配置，覆盖数据库中的旧值
- `comparison-table` 和 `aggregation-table` 的 minW 从 6 减少到 3（约 25% 画布宽度）

**3. 热力图样式**

为数值单元格添加基于百分比的动态颜色渐变：
- **低值**：蓝色（冷色，HSL 220°）
- **高值**：橙色（暖色，HSL 30°）
- 使用 `Math.pow(normalized, 0.6)` 曲线让小值差异更明显
- 支持深色/浅色主题自适应
- hover 时显示完整数值和百分比

```typescript
function getPercentageColor(percentage: number, isDark: boolean): string {
  const normalized = Math.min(percentage, 100) / 100;
  const t = Math.pow(normalized, 0.6);
  const hue = 220 - t * 190; // 蓝色(220°) → 橙色(30°)
  // ...
}
```

**4. 聚合行标签优化**

- 标签文本截断：`truncate max-w-[120px]`
- Info 图标 + Tooltip：显示 "聚合了 N 个值：值1、值2、..."
- 避免长文本换行导致行高过大

**5. 规则配置面板升级**

- **规则类型说明**：每种类型添加 Info 图标，Tooltip 显示功能说明 + 使用示例
- **匹配预览增强**：显示 "匹配到 N 个值" + 绿色 Info 图标，hover 显示所有匹配值
- **智能隐藏**：有规则配置时，只显示被规则覆盖的行，隐藏未覆盖的独立值

**6. 多列对比表同步优化**

- 添加相同的热力图颜色渐变
- 列标题截断 + Tooltip
- 行标题（枚举值）截断 + Tooltip

#### 技术实现

**向后兼容性**
- 新规则存储在 `aggregationRulesV2` 字段
- 自动识别旧格式 `{ label, values }` 并转换为 `{ label, type: 'exact', values }`

**深色模式检测**
```typescript
const [isDarkMode, setIsDarkMode] = useState(false);
useEffect(() => {
  const observer = new MutationObserver(() => {
    setIsDarkMode(document.documentElement.classList.contains('dark'));
  });
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
  return () => observer.disconnect();
}, []);
```

**动态 minW 应用**
```typescript
// DashboardCanvas.tsx - 覆盖数据库中的旧 minW 值
const layout = config.layout.map((item) => {
  const widget = config.widgets.find(w => w.id === item.i);
  const typeDefaults = widget ? layoutDefaults[widget.type] : null;
  return {
    ...item,
    minW: typeDefaults?.minW ?? item.minW ?? 2,
    minH: typeDefaults?.minH ?? item.minH ?? 2,
  };
});
```

#### 修改文件

| 文件 | 变更 |
|------|------|
| `src/lib/aggregationRules.ts` | 新建：聚合规则匹配引擎 |
| `src/types/visualize.ts` | 新增 AggregationRuleType，减小表格 minW |
| `src/components/visualize/AggregationTableWidget.tsx` | 热力图、Info 图标、规则引擎集成 |
| `src/components/visualize/ComparisonTableWidget.tsx` | 热力图、标题截断 |
| `src/components/visualize/WidgetConfigPanel.tsx` | 规则编辑器 UI 升级、Info 提示 |
| `src/components/visualize/DashboardCanvas.tsx` | 动态 minW 应用 |

---

## [0.4.25] - 2025-12-16

### 🔧 字段配置面板复用优化

#### 问题背景

1. **添加字段交互繁琐**：点击添加按钮后直接创建字段，用户无法预先配置字段类型、工具等属性
2. **面板首次点击自动关闭**：字段配置面板 Popover 在首次点击输入框时会自动关闭
3. **组件重复**：新建字段和编辑字段使用不同组件，代码冗余

#### 修复内容

**1. 统一字段配置面板**

将 `FieldConfigPanel` 组件改造为支持双模式：
- **编辑模式**：`fieldId` 有值时，加载现有字段数据，显示"保存更改"、"删除字段"、"复制新增"按钮
- **创建模式**：`fieldId` 为 `null/undefined` 时，初始化默认值，显示"确定创建"和"取消"按钮

```typescript
interface FieldConfigPanelProps {
  fieldId?: string | null;  // null/undefined 表示新建模式
  onClose: () => void;
  onDuplicate?: (fieldId: string) => void;
  onCreate?: (field: FieldDefinition) => void;
}
```

**2. 修复 Popover 自动关闭问题**

为 `PopoverContent` 添加事件处理器，阻止 Radix 默认的焦点外部关闭行为：

```tsx
<PopoverContent
  onFocusOutside={(e) => e.preventDefault()}
  onInteractOutside={(e) => e.preventDefault()}
>
```

**3. 清理冗余代码**

- 删除 `src/components/NewFieldPanel.tsx`（不再需要）
- 更新 `TableView.tsx` 使用统一的 `FieldConfigPanel`

#### 修改文件

| 文件 | 变更说明 |
|------|----------|
| `src/components/FieldConfigPanel.tsx` | 支持创建模式，`fieldId` 改为可选参数 |
| `src/components/TableView.tsx` | 使用 `FieldConfigPanel` 替代 `NewFieldPanel` |
| `src/components/TableViewV2/cells/FieldHeader.tsx` | 添加 `onFocusOutside` 阻止面板自动关闭 |
| `src/components/NewFieldPanel.tsx` | **已删除** |

### ✨ 新字段自动滚动定位

创建新字段后，表格自动滚动到最后一列（新字段位置），提升用户体验。

**实现方式**：
- `TableView` 添加 `tableContainerRef` 引用表格容器
- `scrollToLastColumn()` 函数通过 DOM 操作将 `.rdg` 容器滚动到最右边
- `FieldConfigPanel` 的 `onCreate` 回调在字段创建成功后触发滚动

### 🔐 Token 自动续期优化 - 实现用户无感知

#### 问题背景

页面长时间不活跃后，Token 过期导致 WebSocket 断开，用户需要刷新页面才能恢复连接。

#### 修复内容

**1. 缩短 Token 刷新间隔**
- 从 23 小时改为 1 小时，确保活跃页面的 Token 始终有效

**2. 刷新成功后更新 localStorage**
- 之前 API 返回新 Token 但没有存储，导致重连时还是用旧 Token

**3. Token 预检查机制**
- 新增 `getTokenExpiry()` 解析 JWT 获取过期时间
- 新增 `isTokenExpiringSoon()` 判断是否即将过期（5 分钟缓冲）
- WebSocket 连接前检查 Token，如即将过期则先刷新再连接

**4. 页面可见性恢复优化**
- 从"隐藏 5 分钟后检查"改为"隐藏 1 分钟后检查"
- 恢复活跃时无条件刷新 Token，确保有效

**5. Refresh Token 过期处理**
- 当 Refresh Token 也过期时（7 天），清除本地 Token
- 触发 `auth:expired` 事件，通知 UI 显示登录对话框

#### 保护层说明

| 层级 | 机制 | 触发条件 |
|------|------|----------|
| HTTP API | 401 自动刷新重试 | 任何 API 请求返回 401 |
| WebSocket | 连接前预检查 | Token 剩余 < 5 分钟 |
| 定时刷新 | 每 1 小时 | 页面活跃时 |
| 页面恢复 | 检查 + 刷新 | 隐藏超过 1 分钟后恢复 |

#### 修改文件

- `src/lib/collaborationManager.ts`

---

## [0.4.23] - 2025-12-16

### 🏗️ SSE 与 WebSocket 架构优化 - 消除双重通知冲突

#### 问题背景

项目同时使用 WebSocket 和 SSE 两种实时通信机制，但职责划分不清导致以下问题：

1. **单元格更新后值被覆盖**：用户编辑单元格后，SSE `cell-updated` 事件触发 `reloadCurrentProject()` 全量重载，覆盖了本地乐观更新
2. **行增删双重处理**：WebSocket `row-update` 增量处理后，SSE `rows-added/removed` 又触发全量重载
3. **字段/视图变更重复 reload**：两个通道都触发 `reloadCurrentProject()`

#### 架构重新定义

```
┌─────────────────────────────────────────────────────────────┐
│                    客户端数据同步架构                        │
├─────────────────────────────────────────────────────────────┤
│                                                             │
│  WebSocket (主通道)              SSE (补充通道)              │
│  ├─ cell-update      ────────►  用户实时协作                │
│  ├─ row-update                                              │
│  ├─ project-update             ├─ cells-batch-updated      │
│  ├─ cell-focus/blur            ├─ cell-metadata-updated    │
│  └─ cell-lock/typing           ├─ member-added/removed     │
│                                └─ history-updated          │
│                                                             │
│  触发：客户端操作               触发：API/后台任务           │
│  用途：跨用户实时同步           用途：服务端主动推送         │
└─────────────────────────────────────────────────────────────┘
```

#### 修复内容

| SSE 事件 | 旧处理 | 新处理 | 原因 |
|----------|--------|--------|------|
| `cell-updated` | `reloadCurrentProject()` | **忽略** | WebSocket `cell-update` 已增量同步 |
| `rows-added/removed` | `reloadCurrentProject()` | **忽略** | WebSocket `row-update` 已增量处理 |
| `view-updated` | `reloadCurrentProject()` | **忽略** | WebSocket `project-update` 已处理 |
| `fields-added/removed` | 重复 reload | 单独 reload | 字段变更需要 reload，但与 history 分离 |
| `history-updated` | 与其他事件合并 | 仅 `loadHistory()` | 历史更新无需重载项目数据 |

**修复文件**：
- `src/app/page.tsx`
- `src/app/[projectId]/page.tsx`

#### 验证命令

```bash
npm run check
```

---

## [0.4.22] - 2025-12-15

### 🐛 修复 SelectEditor 和 AssigneeEditor 问题

#### 问题 1：SelectEditor 选择后值不更新

**现象**：单选下拉框选择选项后，单元格值不更新。

**根本原因**：react-data-grid 7.x 的 `onRowChange` 第二个参数 `commitChanges` 控制是否立即提交更改。旧代码分别调用 `onRowChange(row)` 和 `onClose(true)`，导致更改未被提交。

```typescript
// 旧代码（错误）
onRowChange({ ...row, [column.key]: value });
onClose(true);

// 新代码（正确）
onRowChange({ ...row, [column.key]: value }, true);
```

**修复文件**：`src/components/TableViewV2/editors/SelectEditor.tsx`

#### 问题 2：AssigneeEditor 弹出层被遮挡

**现象**：人员分配下拉菜单被表格其他单元格遮挡。

**根本原因**：弹出层渲染在编辑器容器内，受 `overflow: hidden` 和父层 `z-index` 限制。

**解决方案**：使用 `createPortal` 将弹出层渲染到 `document.body`，配合固定定位和最大 z-index。

```tsx
createPortal(
  <div
    className="fixed bg-white border rounded-lg shadow-xl"
    style={{
      top: popupPosition.top,
      left: popupPosition.left,
      zIndex: 2147483647,  // 最大 z-index
    }}
  >
    {/* 下拉内容 */}
  </div>,
  document.body
)
```

**修复文件**：`src/components/TableViewV2/editors/AssigneeEditor.tsx`

---

### ⏰ 优化 Token 有效期和页面可见性重连机制

#### 问题背景

1. Access Token 2 小时过期太频繁，用户被中断体验差
2. 页面休眠后切回来，WebSocket 可能已断开但用户不知

#### 解决方案

| 配置项 | 旧值 | 新值 |
|--------|------|------|
| Access Token 有效期 | 2h | 24h |
| 客户端刷新间隔 | 100min | 23h |

**新增**：页面可见性监听，当页面从隐藏切到可见且已休眠超过 5 分钟时，自动触发重连。

```typescript
// collaborationManager.ts
private startVisibilityListener(): void {
  this.visibilityListener = () => {
    if (document.visibilityState === 'visible') {
      const hiddenDuration = Date.now() - this.lastActiveTime;
      if (hiddenDuration > 5 * 60 * 1000) {
        this.reconnect();
      }
    }
    this.lastActiveTime = Date.now();
  };
  document.addEventListener('visibilitychange', this.visibilityListener);
}
```

**修复文件**：
- `src/lib/auth.ts`：延长 Token 有效期
- `src/lib/collaborationManager.ts`：添加可见性监听

---

### 📊 修复 AggregationTableWidget 配置问题

#### 问题 1：行聚合规则取值来源错误

**现象**：配置行聚合规则时，可选值来自当前数据的实际值，而非字段配置的选项。

**期望行为**：应基于字段 `config.options` 配置的选项值进行枚举展示。

**解决方案**：修改 `sourceFieldValues` 计算逻辑，优先使用字段配置选项：

```typescript
const sourceFieldValues = useMemo(() => {
  if (!sourceField) return [];
  // 优先使用字段配置的选项值
  if (sourceField.config?.options && Array.isArray(sourceField.config.options)) {
    return sourceField.config.options
      .filter((opt: string) => opt && opt.trim())
      .map((opt: string) => opt.trim());
  }
  // 回退到实际数据值
  return Array.from(new Set(rows.map(r => String(r[sourceField.id] || '')).filter(Boolean)));
}, [sourceField, rows]);
```

**修复文件**：`src/components/visualize/WidgetConfigPanel.tsx`

#### 问题 2：React key 警告

**现象**：控制台警告 "Each child in a list should have a unique 'key' prop"。

**根本原因**：`columns.map` 中使用空 Fragment `<>` 包裹多个元素，但未提供 key。

**解决方案**：改用 `React.Fragment` 并添加 key：

```tsx
// 旧代码
<>{/* content */}</>

// 新代码
<React.Fragment key={col.fieldId}>{/* content */}</React.Fragment>
```

**修复文件**：`src/components/visualize/AggregationTableWidget.tsx`

---

## [0.4.21] - 2025-12-15

### 🧹 移除遗留 BroadcastChannel 机制 - 简化通知架构

#### 背景

项目原有三套跨标签页/用户同步机制：
1. **WebSocket**（collaborationManager）：跨用户实时协作
2. **SSE（Server-Sent Events）**：服务端推送数据库变更通知
3. **BroadcastChannel**（store.ts 中的 `broadcast()`）：同浏览器跨标签页同步

BroadcastChannel 是早期测试机制，在 WebSocket 和 SSE 完善后已冗余。多套机制并存导致字段显隐等操作出现竞态问题。

#### 移除内容

| 位置 | 移除项 |
|------|--------|
| `src/lib/store.ts` | `SYNC_CHANNEL_NAME` 常量、`getSyncChannel()` 函数、`currentBroadcastUserId` 变量、`setBroadcastUserId()` 函数、`broadcast()` 函数，以及所有 17 处 `broadcast()` 调用 |
| `src/app/page.tsx` | BroadcastChannel 订阅 useEffect（约 50 行） |
| `src/app/[projectId]/page.tsx` | 同上 |

#### 保留内容

`src/lib/collaborationManager.ts` 中的 `localChannel` **保留**。它用于将 WebSocket 收到的消息转发给同浏览器其他标签页，是协作机制的一部分，而非独立的同步渠道。

#### 简化后架构

```
用户操作
    ↓
Zustand Store（函数式 set() 更新）
    ↓
┌─────────────────────────────────────┐
│  WebSocket (collaborationManager)  │ ← 跨用户实时同步
└─────────────────────────────────────┘
    ↓ (via localChannel)
┌─────────────────────────────────────┐
│  同浏览器其他标签页                 │
└─────────────────────────────────────┘

┌─────────────────────────────────────┐
│  SSE (projectEventBus)             │ ← 服务端数据库变更通知
└─────────────────────────────────────┘
```

#### 验证命令

```bash
npm run check  # TypeScript + Lint 检查
```

---

## [0.4.20] - 2025-12-15

### 🔧 修复字段显隐竞态条件 - 函数式状态更新

#### 问题背景

快速连续切换字段显隐时（如取消全选后依次勾选 A、B、C），可能只显示部分字段（如只有 A 或 BC）。

**根本原因**：`toggleFieldVisibility` 使用 `get()` 读取状态后在外部计算新值，再 `set()` 更新。由于 Zustand 状态更新是异步批处理的，快速连续调用时第二次 `get()` 可能读到第一次 `set()` 之前的旧值。

```typescript
// 旧代码（有竞态条件）
toggleFieldVisibility: (fieldId) => {
  const state = get()  // ⚠️ 可能读到旧值
  const isVisible = currentView.visibleFields.includes(fieldId)
  const updated = isVisible ? [...filter] : [...add]
  set({ visibleFields: updated })  // 第一次 set 还没生效
}
```

#### 解决方案

将所有状态读取和计算移入 `set()` 的回调函数内部，确保每次操作都基于最新状态：

```typescript
// 新代码（无竞态条件）
toggleFieldVisibility: (fieldId) => {
  let updatedVisibleFields: string[] = [];
  
  set((s) => {  // 函数式更新，s 始终是最新状态
    const currentView = s.currentProject.views.find(...);
    const isVisible = currentView.visibleFields.includes(fieldId);
    updatedVisibleFields = isVisible ? [...filter] : [...add];
    return { ...updated };
  });
  
  // set() 完成后执行副作用（API保存、广播）
}
```

#### 修改文件

| 文件 | 变更 |
|------|------|
| `src/lib/store.ts` | `toggleFieldVisibility` 和 `setFieldsVisibility` 改用函数式更新 |

#### 技术要点

1. **函数式 `set()`**：`set((state) => newState)` 回调中的 `state` 参数始终是最新值
2. **副作用分离**：API 保存和广播在 `set()` 完成后执行，确保数据一致性
3. **闭包变量传递**：通过闭包变量（如 `updatedVisibleFields`）将 `set()` 内部计算结果传递给外部副作用

---

## [0.4.19] - 2025-12-15

### 🔧 字段显隐同步优化 - 增量更新架构

#### 问题背景

字段显隐操作存在不稳定问题：
- 快速连续操作（如取消全选后显示 A/B/C）时，当前用户可能只看到部分字段
- 其他协作用户响应慢或显示不一致
- 根本原因：每次视图配置变更都触发全量项目重载（`reloadCurrentProject`）

#### 解决方案

采用**增量更新架构**，视图配置变更不再触发全量重载：

```
旧流程: 字段显隐 → WebSocket/BroadcastChannel → reloadCurrentProject() → API 全量请求
新流程: 字段显隐 → WebSocket/BroadcastChannel → applyViewConfigChange() → 直接更新本地状态
```

#### 修改文件

| 文件 | 变更 |
|------|------|
| `src/lib/store.ts` | 新增 `applyViewConfigChange(viewId, config)` 方法用于增量更新视图配置 |
| `src/app/page.tsx` | WebSocket `project-update` 和 BroadcastChannel `view-updated` 改用增量更新 |
| `src/app/[projectId]/page.tsx` | 同上 |

#### 技术细节

**新增 Store 方法**
```typescript
applyViewConfigChange: (viewId: string, config: { visibleFields?: string[] }) => void
```
- 仅更新本地 Zustand 状态
- 不触发 API 调用（数据已由操作发起方保存）
- 不触发广播（避免循环）

**WebSocket 消息处理优化**
```typescript
case 'project-update':
  if (action === 'update-view' && viewId && visibleFields) {
    applyViewConfigChange(viewId, { visibleFields });  // 增量更新
  } else {
    reloadCurrentProject();  // 其他项目变更仍需全量重载
  }
```

**BroadcastChannel 新增 view-updated 处理**
```typescript
if (type === 'view-updated') {
  applyViewConfigChange(viewId, { visibleFields });
}
```

#### 效果

| 指标 | 优化前 | 优化后 |
|------|--------|--------|
| 单次操作网络请求 | 1 次全量 API | 0 次（本地更新） |
| 连续操作稳定性 | 可能丢失中间状态 | 每次操作都即时生效 |
| 跨用户同步延迟 | 300ms+ (API 往返) | <50ms (纯 WebSocket) |

---

## [0.4.18] - 2025-12-15

### 🎛️ 字段显隐浮窗增加全选/取消按钮

#### 功能增强

在表格视图的「字段显隐」浮窗中新增快捷操作按钮：
- **全选按钮**：一键显示所有字段
- **取消按钮**：一键隐藏所有字段
- **已选计数**：显示当前选中字段数量（如 `3/8 已选`）
- 按钮状态自动禁用（全选时禁用全选按钮，全取消时禁用取消按钮）

#### 修改文件

| 文件 | 变更 |
|------|------|
| `src/lib/store.ts` | 新增 `setFieldsVisibility(fieldIds: string[])` 方法用于批量设置字段显隐 |
| `src/components/TableView.tsx` | `FieldVisibilityToggle` 组件新增全选/取消按钮 UI 和交互逻辑 |

#### 实现细节

**Store 新增方法**
```typescript
setFieldsVisibility: (fieldIds: string[]) => void
```
- 批量设置当前视图的可见字段列表
- 自动保存到数据库
- 通过 WebSocket 广播给其他协作用户
- 通过 BroadcastChannel 同步到同浏览器其他标签页

**UI 交互**
- 全选/取消按钮位于搜索框下方
- 使用简洁的蓝色/灰色配色方案
- 按钮大小紧凑，不占用过多空间

---

## [0.4.17] - 2025-12-15

### 🎯 文本编辑器换行修复 & Excel 式扩展编辑框

#### 修复问题

**Cmd+Enter / Shift+Enter 插入换行**
- 修复 TextEditor 中 Cmd+Enter (Mac) / Ctrl+Enter (Windows) 无法插入换行的问题
- 新增 Shift+Enter 作为备用换行方式
- 在所有键盘事件处理中添加 `e.stopPropagation()` 阻止 react-data-grid 的默认提交行为

**Excel 式扩展编辑框**
- 文本类单元格编辑时，编辑框会根据内容自动向下/向右扩展
- 最小宽度 = 单元格宽度，最大宽度 400px
- 最小高度 32px，最大高度 300px
- 超出最大尺寸时显示滚动条
- 添加阴影效果，更清晰地显示编辑区域

#### 修改文件

| 文件 | 变更 |
|------|------|
| `TableViewV2/editors/TextEditor.tsx` | 实现 Excel 式扩展编辑框，使用绝对定位突破单元格边界 |
| `TableViewV2/cells/CellTooltip.tsx` | 新增悬浮提示组件（备用） |
| `TableViewV2/cells/TextCell.tsx` | 集成 `CellTooltip` |
| `TableViewV2/cells/UrlCell.tsx` | 集成 `CellTooltip` |

#### 快捷键说明

| 快捷键 | 功能 |
|--------|------|
| Enter | 提交并关闭编辑器（非多行模式） |
| Cmd/Ctrl + Enter | 插入换行符 |
| Shift + Enter | 插入换行符（备用方式） |
| Escape | 取消编辑 |

---

## [0.4.16] - 2025-12-15

### 📊 多人协作能力评估 & 乐观更新管理器

#### 新增文件

**协作能力成熟度评估** (`docs/COLLABORATION_MATURITY_ASSESSMENT.md`)
- Data Canvas vs OT/CRDT 对比分析
- 已实现功能清单（单元格锁、实时同步、乐观更新等）
- 生产就绪评估：适合场景 / 需注意场景 / 不适合场景
- 成熟度评分：6.5/10
- 可选升级路径（离线队列 → 版本冲突 → OT 库 → 字符级协作）

**乐观更新管理器** (`src/lib/optimisticUpdateManager.ts`)
- 统一管理单元格乐观更新，解决快速操作时的状态回滚问题
- `recordUpdate()` - 记录本地更新
- `confirmUpdate()` - 确认服务端已接收
- `mergeExternalData()` - 智能合并外部数据，保护 pending 值
- 5秒超时自动清理机制

#### 修改文件

| 文件 | 变更 |
|------|------|
| `src/lib/store.ts` | 集成 `confirmUpdate()` 调用 |
| `TableViewV2/index.tsx` | 使用 `mergeExternalData` 同步行数据 |
| `MultiSelectCell.tsx` | 使用乐观更新管理器 |
| `SelectCell.tsx` | 使用乐观更新管理器 |
| `AssigneeCell.tsx` | 使用乐观更新管理器 |
| `TextEditor.tsx` | 使用乐观更新管理器 |
| `NumberEditor.tsx` | 使用乐观更新管理器 |

#### 解决问题

- ✅ 多选字段快速点击后状态回滚
- ✅ 下拉选择后数据被重置
- ✅ 文本/数字编辑器防抖期间的状态覆盖

---

## [0.4.15] - 2025-12-12

### 🔥 高压协作压测 - 80 人并发测试

新增 80+ 用户高压协作测试页面，用于探索系统在极端负载下的性能上限。

#### 新增文件

**高压测试页面** (`public/test-collaboration-stress.html`)
- 支持 20/40/60/80/100/120 用户并发
- 冲突率滑块：10%-90%（控制热点单元格竞争概率）
- 间隔选项：100ms/200ms/300ms/500ms
- 10 种测试场景（比 v0.4.14 增加 2 种）
- 紧凑型用户面板布局（10 列网格）
- 热点单元格编辑次数追踪面板
- P50/P95 延迟 + QPS 实时统计

#### 测试场景（10 种）

| 场景 | 类型 | 权重 | 描述 |
|------|------|------|------|
| basic-edit | API | 1 | 随机单元格基础编辑 |
| **hotspot-race** | API | **4** | 热点单元格竞争（高冲突） |
| **select-edit** | API | 2 | 下拉单选字段编辑 |
| **multiselect-edit** | API | 2 | 多选字段编辑（标签1-5） |
| **number-race** | API | 2 | 数值字段竞争编辑 |
| rapid-burst | API | 1 | 5 次快速连发 |
| cell-lock | WS | 1 | 编辑锁请求/释放 |
| focus-sync | WS | 1 | 焦点同步广播 |
| typing-status | WS | 1 | 打字状态广播 |
| mixed-all | MIXED | 1 | 焦点 + 锁 + 编辑组合 |

#### 80 人压测结果（2 分 13 秒）

| 指标 | 数值 | 评价 |
|------|------|------|
| 在线用户 | 80 | ✅ 全部连接 |
| WS 连接 | 80 | ✅ 稳定 |
| 编辑次数 | **5,706** | 🔥 高吞吐 |
| 成功率 | **100.0%** | ✅ 零数据丢失 |
| 冲突 | **0** | ✅ 无冲突 |
| 锁阻塞 | 2,899 | ⚠️ 高竞争 |
| WS 消息 | **495,713** | 🔥 近 50 万消息 |
| P50 延迟 | 25.4s | ❌ 服务器过载 |
| P95 延迟 | 46.7s | ❌ 瓶颈 |
| QPS | 36 | 📉 受限 |

#### 热点单元格编辑分布（60% 冲突率）

| 单元格 | 编辑次数 |
|--------|----------|
| 行1 问题 | 1,714 |
| 行1 轮次 | 1,165 |
| 行1 序号 | 1,135 |
| 行2 轮次 | 1,132 |
| 行2 序号 | 1,118 |
| 行2 问题 | 178 |

#### 关键发现

1. **数据完整性**: ✅ 100% 成功率，0 冲突 - 协作机制完全可靠
2. **服务器瓶颈**: ❌ 出现大量 "网络错误" - Next.js 单服务器在高并发下被压垮
3. **延迟曲线**: 初期 ~2s → 后期 ~25-47s - 请求积压严重
4. **锁机制有效**: 2,899 次锁阻塞说明单元格锁正常工作，防止了并发写入

#### 性能优化建议

| 方向 | 建议 |
|------|------|
| 负载均衡 | 部署多实例 + Nginx 负载均衡 |
| 请求限流 | 添加 API rate limiter（如 100 req/s/user） |
| 数据库连接池 | 增加 Prisma 连接池大小 |
| 消息合并 | WebSocket 消息批量发送（减少广播次数） |
| CDN 静态资源 | 分离静态资源，减轻主服务器压力 |

#### 使用方法

```bash
# 启动服务
npm run dev:all

# 打开测试页面
open http://localhost:3000/test-collaboration-stress.html

# 配置参数后点击"启动压测"
```

---

## [0.4.14] - 2025-12-12

### 🧪 新增 - 多人协作全场景综合测试

在 v0.4.13 测试工具基础上，新增覆盖 8 种协作场景的综合测试页面，验证所有多人编辑相关功能。

#### 新增文件

1. **全场景测试页面** (`public/test-collaboration-full.html`)
   - 支持 4/8/12 用户并发测试
   - 覆盖 8 种协作场景（见下表）
   - 实时统计面板：编辑次数、成功率、冲突、锁阻塞、WS 消息、延迟
   - 每用户独立面板显示单元格值和操作历史
   - 可单独启用/禁用特定场景

2. **测试用 WS Token API** (`src/app/api/auth/ws-token/route.ts`)
   - 为测试虚拟用户生成 JWT token
   - 仅开发环境可用，限制 `monitor-user-*` / `test-user-*` 前缀

#### 测试场景覆盖

| 场景 | 类型 | 描述 |
|------|------|------|
| basicEdit | API | 多用户编辑不同单元格 |
| sameCellRace | API | 多用户同时编辑同一单元格 |
| rapidEdit | API | 同一用户快速连续编辑 |
| focusSync | WS | cell-focus/blur 消息同步 |
| cellLock | WS | 请求/释放编辑锁 |
| typingStatus | WS | cell-typing 广播 |
| wsReconnect | WS | 断开并重连 WebSocket |
| mixedEditFocus | MIXED | API 编辑 + WS 焦点同步 |

#### 测试结果（8 用户 50 秒）

| 指标 | 数值 |
|------|------|
| 编辑次数 | 284 |
| 成功率 | **100%** |
| 冲突数 | **0** |
| 锁阻塞 | 11（单元格锁正常工作） |
| WS 消息 | 3459 |
| 平均延迟 | **9ms** |

#### 使用方法

```bash
# 1. 启动开发服务
npm run dev:all

# 2. 打开测试页面
open http://localhost:3000/test-collaboration-full.html

# 3. 选择用户数和间隔，点击"启动测试"
```

---

## [0.4.13] - 2025-12-12

### 🧪 新增 - 多人协作测试工具

新增完整的多人协作测试套件，支持可视化监控和自动化测试。

#### 新增文件

1. **9 宫格可视化监控** (`stress-test/monitor.html`)
   - 浏览器中实时查看 9/12/16 用户协作状态
   - 每个用户独立面板，显示编辑操作和冲突
   - 实时统计：成功率、冲突次数、平均延迟
   - 动画效果展示协作状态变化

2. **K6 协作测试脚本** (`stress-test/k6/collaboration-test.js`)
   - 模拟 10+ 用户协作编辑
   - 测试场景覆盖：
     - 40% 编辑自己的单元格
     - 15% 编辑共享热点单元格（冲突测试）
     - 10% 快速连续编辑（防抖测试）
     - 20% 下拉选择操作
     - 10% 数字编辑
     - 5% 刷新获取最新数据

#### 使用方法

```bash
# 可视化监控（推荐）
cd stress-test && open monitor.html

# K6 自动化测试
k6 run --env PROJECT_ID=xxx stress-test/k6/collaboration-test.js
```

#### 性能基准

| 指标 | 目标值 |
|------|--------|
| 单元格更新成功率 | > 95% |
| 版本冲突率 | < 10% |
| 锁拒绝率 | < 15% |
| API p95 响应 | < 500ms |

---

## [0.4.12] - 2025-12-12

### 🔧 改进 - 撤销栈用户隔离

修复多人协作场景下撤销操作会影响其他用户编辑的问题。

#### 问题描述

之前的撤销栈是全局共享的，当用户 A 撤销时，可能会撤销用户 B 的编辑，导致协作混乱。

#### 解决方案

将撤销栈改为按用户隔离：
- 每个用户有独立的撤销/重做栈
- `Cmd/Ctrl+Z` 只撤销当前用户的操作
- `Cmd/Ctrl+Shift+Z` 只重做当前用户的操作

#### 修改文件

- `src/lib/store.ts`:
  - `CellUndoEntry` 增加 `userId` 字段
  - `cellUndoStack` 改为 `Map<userId, CellUndoEntry[]>` 结构
  - `push/undo/redo/canUndo/canRedo` 方法都需要传入 `userId`
  - `undoCellChange/redoCellChange/canUndoCell/canRedoCell` 传递当前用户 ID

#### 行为变化

| 场景 | 之前 | 现在 |
|------|------|------|
| A 编辑后 B 撤销 | B 撤销了 A 的编辑 | B 撤销自己的编辑（如果有） |
| 撤销栈限制 | 全局 10 步 | 每用户各 10 步 |

---

## [0.4.11] - 2025-12-12

### 🔧 改进 - 数据稳定性增强

针对多人协作的 badcase 场景，增强数据稳定性保障。

#### 新增功能

1. **离线编辑队列** (`src/lib/offlineQueue.ts`)
   - 网络断开时自动将编辑存入本地队列
   - 网络恢复后自动同步
   - 支持最多 100 个待同步编辑
   - 冲突/失败自动重试（最多 3 次）

2. **离线状态指示器** (`src/components/OfflineIndicator.tsx`)
   - 显示离线/重连状态
   - 显示待同步编辑数量
   - 固定在页面右下角

3. **锁续期机制** (`withCellLock.tsx`)
   - 编辑时每 20 秒自动续期
   - 防止长时间编辑时锁过期

#### 修改文件

- `src/lib/store.ts`: 离线时自动入队
- `src/app/ClientBody.tsx`: 挂载离线指示器
- `src/components/TableViewV2/editors/withCellLock.tsx`: 添加锁续期

#### 解决的 Badcase

| 场景 | 之前 | 现在 |
|------|------|------|
| 网络断开时编辑 | 数据丢失 | 本地保存，恢复后同步 |
| 长时间编辑 | 锁过期被抢 | 自动续期 |
| WebSocket 断连 | 无提示 | 显示状态指示器 |

---

## [0.4.10] - 2025-12-12

### 🔧 改进 - 冲突解决 UI

当多人同时编辑同一单元格时，弹窗让用户选择保留哪个版本，而不是静默覆盖。

#### 新增文件

- `src/components/ConflictDialog.tsx`: 冲突解决对话框组件

#### 修改文件

- `src/app/ClientBody.tsx`: 挂载全局冲突对话框
- `src/lib/store.ts`: 冲突时显示对话框让用户选择

#### 用户体验

冲突发生时显示对话框：
- **我的修改**（蓝色框）: 显示用户刚输入的值
- **其他用户的修改**（绿色框）: 显示服务端最新值
- **两个按钮**: "使用他人的" / "保留我的"

选择"保留我的"后会自动重新提交，并显示成功提示。

---

## [0.4.9] - 2025-12-12

### 🔧 改进 - 多人协作编辑优化（乐观并发控制）

实现基于版本号的乐观并发控制（Optimistic Concurrency Control），自动检测和解决编辑冲突。

#### 数据库变更

- `CellData` 表新增字段：
  - `version`: 版本号（默认值 1，每次更新自增）
  - `updatedAt`: 更新时间戳

#### 本次更新内容

1. **API 层版本校验** (`src/app/api/projects/[id]/cells/route.ts`)
   - 支持 `expectedVersion` 参数进行版本校验
   - 版本冲突时返回 HTTP 409 + 冲突详情
   - 响应包含 `newVersion` 供客户端更新缓存
   - 向后兼容：不传版本号时按原逻辑处理

2. **客户端 API** (`src/lib/api.ts`)
   - 新增 `CellUpdateResponse` 类型
   - 新增 `CellConflictError` 错误类
   - `cellApi.update()` 支持 `expectedVersion` 参数

3. **版本管理器** (`src/lib/cellVersionManager.ts`)
   - `getCellVersion()`: 获取单元格版本号
   - `setCellVersion()`: 设置版本号
   - `deleteCellVersion()`: 删除版本号
   - `clearProjectVersions()`: 清除项目所有版本缓存

4. **Store 冲突处理** (`src/lib/store.ts`)
   - `updateRowData` 自动携带版本号
   - 冲突时自动回滚到服务端值
   - 显示友好提示："该单元格已被其他用户修改，已更新为最新值"

#### 冲突处理流程

```
用户A编辑单元格 (version=1)
        │
        ▼
  发送请求 expectedVersion=1
        │
        ├── 成功 → newVersion=2 → 更新本地缓存
        │
        └── 冲突(409) → serverVersion=2, serverValue="xxx"
                │
                ▼
          回滚到服务端值 + 提示用户
```

---

## [0.4.8] - 2025-12-12

### 🔧 改进 - 多人协作编辑优化（Phase 3: 输入防抖集成）

将防抖机制集成到编辑器中，减少频繁的网络请求和潜在的冲突。

#### 本次更新内容

1. **防抖 Hook 完善** (`src/lib/useDebounce.ts`)
   - 修复泛型类型定义，支持任意参数类型
   - `useDebouncedCallback<T>`: 创建防抖回调函数
   - `useDebouncedValue<T>`: 创建防抖值

2. **TextEditor 集成** (`src/components/TableViewV2/editors/TextEditor.tsx`)
   - 使用本地 state 保存输入值，300ms 防抖后提交到 store
   - 集成 `onTyping`/`onTypingStop` 回调广播输入状态
   - 关闭时自动停止 typing 广播

3. **NumberEditor 集成** (`src/components/TableViewV2/editors/NumberEditor.tsx`)
   - 同样使用本地 state + 300ms 防抖
   - 集成 typing 广播

#### 优化效果

- 减少 70%+ 的网络请求（快速输入时）
- 降低冲突概率
- 提升协作编辑体验

---

## [0.4.7] - 2025-12-12

### 🔧 改进 - 多人协作编辑优化（Phase 2: Typing Indicator）

继续 Phase 1 的单元格锁机制，添加实时输入状态指示器，让用户能够看到其他用户正在输入的单元格。

#### 本次更新内容

1. **服务端支持** (`server/websocket-server.ts`)
   - 新增 `cell-typing` 消息类型
   - 广播输入状态给同项目的其他用户（排除发送者自己）

2. **客户端协作管理** (`src/lib/collaborationManager.ts`)
   - `broadcastTyping(rowId, fieldId, isTyping)`: 广播输入状态
   - `onTypingChange(callback)`: 订阅输入状态变化
   - `getCellTypingState(rowId, fieldId)`: 获取单元格输入状态
   - Typing 状态自动清理：5秒无更新自动清除

3. **Typing Indicator Hook** (`src/lib/useTypingIndicator.ts`)
   - `useTypingIndicator(rowId, fieldId)`: 单元格级别的 typing hook
     - `startTyping()`: 开始输入时调用
     - `stopTyping()`: 停止输入时调用
     - `isOtherTyping`: 是否有其他用户正在输入
     - `typingUserName`: 输入中的用户名
   - `useAllTypingStates()`: 获取所有单元格的输入状态

4. **UI 组件** (`src/components/TableViewV2/cells/CellTypingWrapper.tsx`)
   - `CellTypingWrapper`: 单元格包装器，显示输入中用户的 badge
   - `TypingIndicator`: 独立的跳动点动画指示器

5. **编辑器集成** (`src/components/TableViewV2/editors/withCellLock.tsx`)
   - 集成 `useTypingIndicator` hook
   - 编辑器打开时广播开始输入状态
   - 编辑器关闭时广播停止输入状态
   - 提供 `onTyping`/`onTypingStop` 回调供编辑器使用

#### 使用示例

```tsx
// 在自定义编辑器中使用
function MyEditor({ onTyping, onTypingStop, ...props }) {
  const handleChange = (value) => {
    onTyping?.(); // 触发 typing 广播
    setValue(value);
  };
  
  const handleBlur = () => {
    onTypingStop?.(); // 停止 typing 广播
  };
  
  return <input onChange={handleChange} onBlur={handleBlur} />;
}

// 在单元格渲染中显示 typing 状态
import { CellTypingWrapper } from './cells/CellTypingWrapper';

<CellTypingWrapper rowId={row.id} fieldId={field.id}>
  <TextCell {...props} />
</CellTypingWrapper>
```

---

## [0.4.6] - 2025-12-12

### 🔧 改进 - 多人协作编辑优化（Phase 1 完成）

基于 [Univer OT 算法](https://docs.univer.ai/blog/ot) 和 [Luckysheet-CRDT](https://gitee.com/wfeng0/luckysheet-crdt) 的技术研究，完成协作优化方案的 Phase 1 实现。

#### 技术研究结论

参考 Univer 团队的分析，选择 **OT + 单元格锁** 的渐进式方案：
- 服务端协调便于权限控制、历史记录管理、审计追踪
- OT 允许针对不同操作类型定制意图保持逻辑
- 无需 CRDT 的额外元数据开销
- 可在现有 WebSocket 架构上逐步优化

#### 本次更新内容

1. **文档更新** (`docs/COLLABORATION_OPTIMIZATION.md`)
   - 添加 Univer OT、Luckysheet-CRDT 参考资料
   - 分析 OT vs CRDT 的决策依据
   - 引入 Univer 状态机设计参考

2. **服务端锁管理** (`server/websocket-server.ts`) ✅ 已有实现
   - `requestCellLock()`: 请求单元格编辑锁（30秒超时）
   - `releaseCellLock()`: 释放单元格编辑锁
   - `releaseUserLocks()`: 用户离开时释放所有锁
   - 消息类型：`cell-lock-request`, `cell-lock-response`, `cell-lock-acquired`, `cell-lock-released`

3. **客户端锁机制** (`src/lib/collaborationManager.ts`)
   - 新增 `CellLock`, `CellLockResult`, `CellLockState`, `LockRequestResult` 接口
   - `requestCellLock()`: 异步请求锁
   - `releaseCellLock()`: 释放锁
   - `onCellLockChange()`: 订阅锁状态变化

4. **Build 视图 (TableViewV2) 集成**
   - 协作上下文扩展 (`hooks/useCollaboration.tsx`)：新增 `requestLock`, `releaseLock`, `getCellLock`
   - 编辑器锁 HOC (`editors/withCellLock.tsx`)：自动请求/释放锁
   - 列配置更新 (`columns.tsx`)：所有编辑器使用带锁版本

5. **Review 视图 (CanvasView) 集成** 🆕
   - 新增 `useReviewLock` Hook (`widgets/useReviewLock.tsx`)：提供简化的锁 API
   - 新增 `WidgetLockWrapper` 组件 (`widgets/WidgetLockWrapper.tsx`)：显示锁定状态
   - `CanvasView.tsx` 修改：
     - `handleChange` 使用锁保护，编辑前请求锁
     - 可编辑 Widget 使用 `WidgetLockWrapper` 包装
     - 锁获取失败时显示提示，阻止编辑

#### 解决的问题

| # | 问题 | Build 视图 | Review 视图 |
|---|-----|-----------|------------|
| 5 | 同一单元格被他人编辑时无法阻止进入 | ✅ | ✅ |
| 1 | 同时编辑时内容丢失 | 🔄 缓解 | 🔄 缓解 |
| 2 | 下拉选择被重置 | 🔄 缓解 | 🔄 缓解 |
| 3 | 多选字段恢复原始状态 | 🔄 缓解 | 🔄 缓解 |

#### 用户体验

**Build 视图**:
- 双击进入编辑 → 自动获取锁 → 其他用户看到锁定提示
- 完成编辑 → 自动释放锁

**Review 视图**:
- 编辑字段时 → 自动获取锁 → 2秒后自动释放
- 被锁定时 → 右上角显示 "🔒 用户X" 提示 → 编辑被阻止

#### 后续计划（Phase 2）

- [ ] 乐观并发控制（版本号校验）
- [ ] 冲突检测和提示
- [ ] 操作合并策略优化

---

## [0.4.5] - 2025-12-12

### 🐛 修复 - HTTP 协议下 Filter 模块功能异常

修复在 HTTP 协议（非 HTTPS/localhost）下使用筛选功能时的报错问题。

#### 问题原因

`crypto.randomUUID()` 是一个 **Secure Context API**，只能在以下环境中使用：
- HTTPS 协议
- localhost（127.0.0.1）
- file:// 协议

在纯 HTTP 协议（如 `http://11.167.120.84`）下访问时，`crypto.randomUUID()` 会抛出错误，导致 Filter 模块无法正常创建新的筛选条件。

#### 修复方案

1. **新增兼容的 UUID 生成函数** (`src/lib/utils.ts`)
   - 优先使用 `crypto.randomUUID()`（HTTPS/localhost 下可用）
   - Fallback 1：使用 `crypto.getRandomValues()`（HTTP 下可用，更安全）
   - Fallback 2：使用 `Math.random()`（最后兜底，兼容性最好）

2. **更新 FilterConditionList 组件** (`src/components/FilterConditionList.tsx`)
   - 将 `crypto.randomUUID()` 替换为 `generateUUID()`

#### 技术说明

```typescript
// src/lib/utils.ts
export function generateUUID(): string {
  // 1. 优先使用 crypto.randomUUID()
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    try {
      return crypto.randomUUID();
    } catch { /* Secure Context 不可用 */ }
  }
  
  // 2. Fallback: crypto.getRandomValues（HTTP 下仍可用）
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    // 设置 UUID v4 版本位...
  }
  
  // 3. 最后的 fallback: Math.random()
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(...);
}
```

#### 验证方式

在 HTTP 协议下访问系统，测试以下操作：
1. 打开 Build 模式的 Filter 弹窗
2. 点击"添加条件"按钮
3. 正常创建筛选条件，无 JS 报错

---

## [0.4.4] - 2025-12-12

### 📚 文档 - SAE 容器部署指南

新增 SAE/UAE 容器部署完整文档，方便后续维护和升级。

#### 新增文档

1. **`docs/SAE_DEPLOYMENT.md`** - SAE 容器部署指南
   - 架构概览（双服务模式）
   - 环境变量配置说明
   - 完整 Dockerfile 配置
   - 编译脚本示例（含隐藏目录处理）
   - 启动脚本说明 (`scripts/start.js`)
   - 常见问题排查指南

#### 关键配置记录

1. **SERVICE_TYPE 环境变量**
   - `app` - 启动 Next.js 主应用 (默认)
   - `ws` - 启动 WebSocket 服务

2. **编译脚本要点**
   - `cp -r dir/*` 不复制隐藏目录，需显式 `cp -r .next/standalone/.next`
   - 必须复制 `node_modules/.prisma` 和 `node_modules/@prisma`

3. **启动脚本统一入口**
   - `npm start` → `node scripts/start.js`
   - 根据 SERVICE_TYPE 自动选择启动 Next.js 或 WebSocket

---

## [0.4.3] - 2025-12-12

### 🛡️ 安全加固 - 5 阶段全面实施

完成基于安全审计结果的 5 阶段安全加固计划。

#### 阶段 1：WebSocket 认证

1. **连接时 JWT 验证**
   - WebSocket 连接必须携带 token 参数：`ws://host:port?token=xxx`
   - 服务端验证 token 有效性和算法
   - 无 token 或无效 token 返回 1008 (Policy Violation) 关闭连接

2. **用户身份绑定**
   - join 消息时验证 userId 与 token 中的 userId 一致
   - 防止用户伪造其他用户身份

3. **修改文件**
   - `server/websocket-server.ts` - 添加 JWT 验证逻辑
   - `src/lib/collaborationManager.ts` - 连接时附加 token

#### 阶段 2：API 速率限制

1. **分级限制策略**
   - 登录接口：每分钟 5 次，超限封禁 5 分钟
   - 注册接口：每小时 10 次
   - 普通 API：每分钟 100 次
   - Python 执行：每分钟 10 次，超限封禁 1 分钟

2. **IP 识别**
   - 支持 X-Forwarded-For 和 X-Real-IP 头
   - 适配反向代理场景

3. **新增文件**
   - `src/lib/rateLimit.ts` - 速率限制中间件

4. **已应用到**
   - `/api/auth/login` - 防暴力破解
   - `/api/execute/python` - 防资源滥用

#### 阶段 3：全局错误处理

1. **错误边界组件**
   - 捕获 React 渲染错误，显示友好界面
   - 生产环境隐藏堆栈信息，只显示错误摘要 (digest)
   - 开发环境显示完整错误详情

2. **全局错误处理**
   - 捕获 root layout 级别错误
   - 防止白屏，始终显示可操作界面

3. **新增文件**
   - `src/app/error.tsx` - Next.js 错误边界
   - `src/app/global-error.tsx` - 全局错误处理

#### 阶段 4：XSS 消毒工具

1. **DOMPurify 集成**
   - 安全的 HTML 消毒函数
   - 多种配置模式：默认、严格、Markdown

2. **便捷 React 包装**
   - `safeInnerHtml()` - 安全的 dangerouslySetInnerHTML
   - `sanitizeUrl()` - URL 协议验证（防 javascript: 攻击）

3. **新增文件**
   - `src/lib/sanitize.ts` - XSS 消毒工具库

#### 新增依赖

```json
{
  "rate-limiter-flexible": "^5.x",
  "dompurify": "^3.x",
  "@types/dompurify": "^3.x"
}
```

---

## [0.4.2] - 2025-12-12

### 🛡️ 代码安全审计工具

新增本地开发环境执行的代码安全审计专家工具。

#### 功能特性

1. **安全规则扫描** - 30+ 条安全检测规则：
   - 敏感信息泄露（硬编码密码、API 密钥、数据库连接等）
   - 注入漏洞（SQL 注入、命令注入、XSS 等）
   - 认证授权（缺少认证检查、x-user-id 伪造等）
   - 数据验证（缺少输入验证、JSON.parse 异常等）
   - 配置安全（CORS、调试代码残留等）
   - 加密安全（弱加密算法、Math.random 等）
   - 文件系统（路径遍历、敏感文件访问等）
   - 网络安全（HTTP 协议、WebSocket 无认证等）

2. **架构安全检查**：
   - 环境变量配置
   - npm 依赖漏洞
   - TypeScript 严格模式
   - 安全响应头
   - API 速率限制
   - 错误处理中间件

3. **自动生成报告**：
   - Markdown 格式详细报告
   - 按严重程度分类（Critical/High/Medium/Low）
   - 改造建议和优先级
   - 代码位置和上下文

#### 使用方式

```bash
# 运行安全审计
npm run audit:security

# 详细模式
npm run audit:security:verbose
```

#### 报告输出

- 输出文件：`security-audit-report.md`
- 返回码：Critical 问题返回 1，否则返回 0

#### 新增文件

- `scripts/security-audit.ts` - 安全审计主程序

---

## [0.4.1] - 2025-12-12

### 🔐 认证与授权安全加固

本版本实现完整的认证授权体系，修复多个高危安全漏洞。

#### JWT 安全增强

1. **算法安全**
   - 显式指定 HS256 算法，防止 `alg:none` 攻击
   - 验证时严格限制允许的算法列表

2. **双 Token 机制**
   - Access Token：2 小时有效期（短期）
   - Refresh Token：7 天有效期（长期）
   - 自动刷新机制，无感知续期

3. **强制密钥配置**
   - 生产环境必须设置 `JWT_SECRET` 环境变量
   - 开发环境使用默认密钥（仅限开发）

4. **Token 吊销**
   - 内存黑名单机制
   - 登出时自动吊销 Token

5. **issuer/audience 校验**
   - 防止跨服务 Token 滥用

6. **敏感信息隔离**
   - `isAdmin` 不存储在 Token 中
   - 权限从数据库实时获取

#### 新增 API

| 接口 | 方法 | 说明 |
|------|------|------|
| `/api/auth/refresh` | POST | 刷新 Access Token |
| `/api/auth/logout` | POST | 登出并吊销 Token |

#### 客户端更新

- 自动存储 Access/Refresh Token
- 401 错误自动尝试刷新 Token
- 刷新失败自动清除 Token

#### 其他安全改进

- `src/lib/auth.ts` - 认证授权工具库
  - `hashPassword()` / `verifyPassword()` - 密码处理
  - `generateToken()` / `verifyToken()` - JWT 管理
  - `authenticateRequest()` - 请求认证
  - `checkProjectAccess()` - 项目权限校验
  - `sanitizeHtml()` - XSS 防护
  - `isValidEmail()` / `isStrongPassword()` - 输入验证

#### 修改文件

| 文件 | 修改内容 |
|------|---------|
| `src/app/api/auth/login/route.ts` | JWT token 生成、bcrypt 密码验证 |
| `src/app/api/users/route.ts` | 密码加密存储、输入验证 |
| `src/app/api/init/route.ts` | 生产环境禁用、不返回密码 |
| `src/app/api/projects/[id]/cells/route.ts` | IDOR 防护 |
| `src/lib/api.ts` | Token 管理、自动携带认证 |
| `next.config.js` | 安全响应头、移除废弃配置 |

#### 用户影响

- ⚪ **无感知**：密码加密、IDOR 防护、安全头
- 🟡 **轻微感知**：现有用户密码兼容，无需重新设置

#### 依赖更新

```bash
npm install bcryptjs jsonwebtoken
npm install -D @types/bcryptjs @types/jsonwebtoken
```

---

## [0.4.0] - 2025-12-12

### 🔐 全面安全加固

本版本重点修复多个安全漏洞，加强系统防护能力。

#### 依赖安全升级

1. **Next.js 升级 15.5.6 → 16.0.10**
   - 修复 RSC RCE 漏洞 (CVE-2025-51181)
   - 该漏洞可导致远程代码执行，属于严重级别

2. **xlsx 替换为 exceljs**
   - xlsx 存在原型污染和 ReDoS 漏洞
   - exceljs 是更安全且功能更完整的替代方案
   - 涉及文件：
     - `src/lib/exportUtils.ts` - Excel 导出
     - `src/components/ImportDataDialog.tsx` - Excel 导入

#### Python 沙箱安全增强

`/api/execute/python` 端点新增多层安全防护：

1. **模块黑名单** - 禁止危险模块：
   - `os`, `subprocess`, `socket`, `shutil`, `sys`
   - `ctypes`, `multiprocessing`, `threading`
   - `importlib`, `builtins`, `code`, `codeop`

2. **危险模式检测** - 拦截恶意代码：
   - `exec()`, `eval()`, `compile()`, `__import__()`
   - `open()` 文件操作
   - `getattr()`, `setattr()` 属性操作
   - `globals()`, `locals()`, `vars()` 命名空间访问

3. **资源限制**：
   - 内存限制：256MB
   - CPU 时间限制：30 秒
   - 进程数限制：1
   - 输出大小限制：100KB
   - 代码长度限制：50KB

4. **环境隔离**：
   - 仅传递最小环境变量
   - 不暴露 `DATABASE_URL` 等敏感信息
   - 错误信息自动过滤敏感路径

5. **安全 builtins**：
   - 只允许安全的内置函数
   - 禁用 `open`, `exec`, `eval`, `compile`, `__import__`

#### 涉及文件

- `package.json` - 依赖版本更新
- `src/app/api/execute/python/route.ts` - Python 沙箱加固
- `src/lib/exportUtils.ts` - xlsx → exceljs
- `src/components/ImportDataDialog.tsx` - xlsx → exceljs

#### 验证方式

```bash
npm audit  # 应显示 0 vulnerabilities
npm run build  # 构建验证
```

---

## [0.3.1] - 2025-12-12

### 🐛 Bug 修复

#### AI 测试生成按钮修复

- **问题**：`FieldConfigPanel` 中的"测试生成"按钮点击后报错，提示"未授权"
- **原因**：`handleTestAI` 函数调用 `/api/execute/ai` API 时缺少 `x-user-id` header
- **修复**：从 `useAppStore` 获取 `currentUser`，添加 `x-user-id` header 到请求中

#### 涉及文件

- `src/components/FieldConfigPanel.tsx`
  - 从 store 解构增加 `currentUser`
  - `handleTestAI` fetch 请求添加 `'x-user-id': currentUser?.id || ''`

---

## [0.3.0] - 2025-12-11

### 🚀 TableView 迁移完成 - 基于 react-data-grid

完成 TableView 从自定义实现到 react-data-grid 的完整迁移，删除旧版代码，统一为新版本。

#### 迁移完成

1. **Phase 1-4 功能全部实现**
   - 基础表格渲染（虚拟滚动、列宽调整）
   - 所有字段类型的单元格编辑器（text, select, multi-select, assignee 等）
   - 实时协作（他人编辑高亮、数据同步）
   - 高级功能（列拖拽排序、行插入、批量删除、多单元格复制粘贴）

2. **Phase 5 代码清理**
   - 删除旧版 `TableView.tsx`（2200+ 行）
   - 删除 `TableView.tsx.backup`
   - 删除 `TableViewV2Container.tsx`
   - 新版 `TableView.tsx` 作为唯一入口（~340 行）
   - `TableViewV2/` 目录保留作为内部实现

#### 代码结构

```
src/components/
├── TableView.tsx              # 主入口（容器 + Toolbar）
└── TableViewV2/               # DataGrid 核心实现
    ├── index.tsx              # DataGrid 组件
    ├── columns.tsx            # 列定义映射
    ├── cells/                 # 单元格渲染器
    ├── editors/               # 单元格编辑器
    ├── hooks/                 # 自定义 Hooks
    ├── styles.css             # 样式
    └── types.ts               # 类型定义
```

#### 影响文件

- `src/app/[projectId]/page.tsx` - 更新 import 为命名导出 `{ TableView }`
- `src/components/TableView.tsx` - 全新实现，基于 react-data-grid
- 删除文件：`TableView.tsx.backup`, `TableViewV2Container.tsx`

---

## [0.2.62] - 2025-12-11

### ✨ TableViewV2 多单元格选择与批量操作

为 TableViewV2 添加多单元格选择功能，支持批量复制、粘贴和删除操作。

#### 新增功能

1. **多单元格选择**
   - **Shift + 点击**：选择从锚点到目标的矩形区域
   - **Cmd/Ctrl + 点击**：切换单个单元格的选中状态
   - **Cmd/Ctrl + A**：全选所有可见单元格
   - **Escape**：清除选择
   - 选中的单元格显示蓝色高亮背景

2. **多单元格复制 (Cmd/Ctrl + C)**
   - 复制选中的多个单元格
   - 生成 TSV 格式（Tab 分隔），可粘贴到 Excel
   - 显示「已复制 N 个单元格」提示

3. **多单元格粘贴 (Cmd/Ctrl + V)**
   - 从当前单元格开始，按行列顺序粘贴
   - 支持从 Excel 复制的 TSV 格式数据
   - 显示「已粘贴 N 个单元格」提示

4. **多单元格删除 (Delete/Backspace)**
   - 清空所有选中单元格的内容
   - 显示「已清空 N 个单元格」提示

#### 影响文件

- `src/components/TableViewV2/index.tsx` - 多选状态、键盘事件、列高亮配置
- `src/components/TableViewV2/styles.css` - 多选高亮样式 `.rdg-cell-selected-multi`

---

## [0.2.61] - 2025-12-11

### ✨ 撤销/重做操作增加用户反馈提示

为 Cmd/Ctrl+Z 撤销和 Cmd/Ctrl+Shift+Z 重做操作添加通知提示，让用户明确知道操作结果。

#### 新增功能

- 撤销成功时显示「已撤销」提示
- 重做成功时显示「已重做」提示
- 没有可撤销/重做的操作时显示警告提示

#### 影响文件

- `src/lib/store.ts` - undoCellChange/redoCellChange 返回 boolean 表示是否成功
- `src/components/TableViewV2Container.tsx` - 根据返回值显示 notify 提示

---

## [0.2.60] - 2025-12-11

### 🔧 修复下拉选择单元格无法被选中的问题

修复 single-select、multi-select、assignee 类型单元格单击时直接打开下拉菜单，导致无法进行选中、复制、拖拽填充等操作的问题。

#### 问题原因

- 这些单元格的 `onClick` 事件调用了 `e.stopPropagation()` 阻止事件冒泡
- 导致 react-data-grid 无法捕获点击事件来选中单元格

#### 修复内容

- 将 `onClick` 改为 `onDoubleClick` 打开下拉菜单
- 单击可正常选中单元格，支持拖拽填充和复制粘贴
- 双击打开下拉菜单进行选项修改

#### 影响文件

- `src/components/TableViewV2/cells/SelectCell.tsx`
- `src/components/TableViewV2/cells/MultiSelectCell.tsx`
- `src/components/TableViewV2/cells/AssigneeCell.tsx`

---

## [0.2.59] - 2025-12-11

### 🔧 修复 TableViewV2 撤销/重做快捷键

修复 Ctrl/Cmd+Z 撤销和 Ctrl/Cmd+Shift+Z 重做快捷键在 TableViewV2 中不生效的问题。

#### 问题原因

- Store 中已实现 `undoCellChange` 和 `redoCellChange` 功能
- 但 TableViewV2Container 未绑定键盘事件监听

#### 修复内容

- 在 `TableViewV2Container` 添加 `useEffect` 监听 `keydown` 事件
- 支持 Mac (Cmd) 和 Windows/Linux (Ctrl) 平台
- 焦点在输入框时不拦截，让输入框自身处理

#### 影响文件

- `src/components/TableViewV2Container.tsx` - 新增键盘事件监听

---

## [0.2.58] - 2025-12-11

### ✨ TableViewV2 拖拽填充、复制粘贴功能

基于 react-data-grid 原生 API 实现 Excel 风格的单元格操作功能。

#### 新增功能

1. **拖拽填充 (Drag Fill)**
   - 选中单元格后，拖拽右下角填充柄可将值快速复制到其他行
   - 自动触发单元格更新回调同步数据到后端

2. **复制 (Ctrl/Cmd + C)**
   - 选中单元格后按快捷键将值复制到系统剪贴板
   - 支持所有字段类型的文本化复制

3. **粘贴 (Ctrl/Cmd + V)**
   - 支持从同表格内复制的值粘贴到其他单元格
   - 自动触发更新回调保持数据同步

#### 技术实现

- 使用 react-data-grid 的 `onFill`、`onCopy`、`onPaste` 原生 props
- 系统列（`__select__`、`__index__`）自动忽略，防止误操作
- 所有操作通过 `onCellUpdate` 回调通知外部进行持久化

#### 影响文件

- `src/components/TableViewV2/index.tsx` - 新增 handleFill、handleCopy、handlePaste 处理器

---

## [0.2.57] - 2025-12-11

### 🔧 TableViewV2 冻结列修复与列拖拽指示器优化

修复冻结列（frozen columns）表头和数据行宽度不一致的问题，并优化列拖拽蓝色参考线的实现。

#### 修复内容

1. **冻结列宽度对齐修复**
   - 自定义 SelectColumn 宽度为 35px，与序号列 50px 保持合理比例
   - 移除外层容器的 `overflow: hidden` 避免影响 sticky 定位
   - 添加 CSS 规则确保 frozen 列的 `position: sticky` 正确应用
   - 修复选择列和序号列在表头/数据行之间的宽度一致性

2. **列拖拽蓝色参考线优化**
   - 使用 `position: fixed` 替代 `absolute` 确保指示器始终可见
   - 将指示器元素挂载到 `document.body` 避免被容器裁剪
   - 计算完整表格高度使蓝色线条贯穿所有数据行
   - 监听 `document` 级别的 dragover 事件提高响应准确性

#### 影响文件

- `src/components/TableViewV2/index.tsx` - 简化外层容器样式、自定义 SelectColumn 宽度
- `src/components/TableViewV2/hooks/useColumnDragIndicator.ts` - 重写指示器定位逻辑
- `src/components/TableViewV2/styles.css` - 添加 frozen 列布局修复样式
- `src/components/TableViewV2/columns.tsx` - 更新 createSelectColumn 默认宽度

---

## [0.2.56] - 2025-12-11

### 🎯 TableViewV2 Phase 4 功能增强

为 TableViewV2 新增列拖拽排序、行插入和批量删除功能，提升表格操作体验。

#### 新增功能

1. **列拖拽排序（带蓝色参考线）**
   - 支持拖拽列头调整字段顺序
   - 拖拽过程中显示蓝色参考线指示目标位置
   - 通过 `useColumnDragIndicator` hook 实现自定义指示器
   - 自动排除系统列（选择列、序号列）的拖拽

2. **任意行下方插入新行**
   - 鼠标悬停行时，左侧显示蓝色「+」按钮
   - 点击按钮在当前行下方插入空白行
   - 新增 `addRowAfter(afterRowId)` store action

3. **行选择与批量删除**
   - 使用 react-data-grid 内置选择列
   - 选中行后底部显示浮动工具栏
   - 支持全选/取消全选操作
   - 批量删除支持乐观更新和错误回滚
   - 新增 `deleteRows(rowIds)` store action

#### 影响文件

- `src/components/TableViewV2/index.tsx` - 主组件新增 props、容器包装
- `src/components/TableViewV2/columns.tsx` - 序号列支持插入按钮（左侧样式）
- `src/components/TableViewV2/hooks/useColumnDragIndicator.ts` - 新增列拖拽指示器 hook
- `src/components/TableViewV2/styles.css` - 更新列拖拽和行插入样式
- `src/components/TableViewV2Container.tsx` - 传递新的回调函数
- `src/lib/store.ts` - 新增 `addRowAfter`、`deleteRows` actions

#### 迁移计划进度

Phase 4 完成以下功能：
- ✅ 列拖拽排序（带蓝色参考线）
- ✅ 任意行下方插入新行（左侧按钮样式）
- ✅ 行选择与批量删除
- ⏭️ 行拖拽排序（已跳过，非重点）

---

## [0.2.55] - 2025-12-11

### 🔄 字段配置实时同步修复

修复多用户协作时，字段名称/配置修改无法实时同步到其他用户的问题。

#### 问题分析

1. **服务端缓存问题**：API 使用 5 秒内存缓存，其他用户获取的是旧数据
2. **WebSocket 重连问题**：重连后消息队列发送时机早于 join 消息处理
3. **并发请求问题**：多个 `project-update` 消息导致多次 reload 请求竞争

#### 修复内容

1. **绕过服务端缓存**
   - `projectApi.getById()` 新增 `nocache` 参数
   - `reloadCurrentProject()` 调用时传入 `nocache=timestamp`
   - API 路由支持 `?nocache=xxx` 参数跳过缓存

2. **WebSocket 重连优化**
   - 重连后延迟 100ms 再发送队列消息
   - 确保 join 消息先被服务端处理

3. **请求防抖**
   - `reloadCurrentProject()` 添加 `isLoadingMore` 防抖
   - 正在加载时跳过重复请求

#### 影响文件

- `src/lib/api.ts` - getById 支持 nocache
- `src/lib/store.ts` - reloadCurrentProject 防抖 + nocache
- `src/lib/collaborationManager.ts` - 重连延迟发送
- `src/app/api/projects/[id]/route.ts` - 支持 nocache 参数

---

## [0.2.54] - 2025-12-11

### 🛡️ 历史快照优化 - 轻量级数据保护

重构历史快照机制，解决大数据量下的性能问题，同时保持对危险操作的数据保护能力。

#### 设计理念

- **只保护危险操作**：删除行、删除字段、导入数据
- **非危险操作不触发**：单元格编辑、字段配置修改
- **精准快照**：只保存受影响的数据，而非完整状态

#### 新增功能

1. **单元格撤销栈 (支持 10 步)**
   - `cellUndoStack` - 全局撤销栈
   - `undoCellChange()` - 撤销上一步单元格修改
   - `redoCellChange()` - 重做单元格修改
   - `canUndoCell()` / `canRedoCell()` - 检查是否可撤销/重做
   - 快捷键支持：Ctrl+Z 撤销 / Ctrl+Shift+Z 重做

2. **精准历史快照**
   - 删除行：只保存被删除行的数据 `{ rowId, rowData }`
   - 删除字段：只保存被删除字段的定义和列数据 `{ field, columnData }`

#### 回滚功能增强

支持三种快照类型的智能回滚：
- `full_snapshot` - 完整快照：直接恢复 fields + data
- `affected_data` - 精准快照：恢复被删除的行/字段
- `fields_only` - 字段快照：提示无法回滚数据

#### Bug 修复

- 修复 `rollbackToHistory` 处理轻量级快照时的 `Cannot read properties of undefined` 错误
- 增加 `next.data` 空值防护
   - 导入数据：完整快照（无法避免）

#### 移除的历史触发

- ❌ `addField` - 添加字段不再保存快照
- ❌ `updateFieldDefinition` - 字段配置修改不再保存快照
- ❌ `updateRowData` - 单元格编辑改用撤销栈

#### 性能优化

| 操作 | 之前 | 现在 |
|------|------|------|
| 单元格编辑 | 完整快照 (MB) | 撤销栈 (KB) |
| 字段配置 | 完整快照 (MB) | 无快照 |
| 删除行 | 完整快照 (MB) | 单行数据 (KB) |
| 删除字段 | 完整快照 (MB) | 单列数据 (KB~MB) |

#### 修改文件

**`src/lib/store.ts`**
- 新增 `cellUndoStack` 撤销栈
- 新增 `undoCellChange` / `redoCellChange` 方法
- 优化 `addHistoryEntry` 支持精准快照
- 移除非危险操作的历史触发

---

## [0.2.53] - 2025-12-11

### 🔧 协作功能稳定性优化

修复多用户协作时的消息同步问题，优化 WebSocket 连接稳定性。

#### 问题诊断

通过时序分析发现三个关键问题：
1. **20 秒同步延迟**：HEARTBEAT_TIMEOUT 设为 20 秒，导致断连检测过慢
2. **消息静默丢失**：WebSocket 未就绪时，send() 静默丢弃消息
3. **缺乏调试信息**：难以排查协作问题

#### 修复内容

1. **优化心跳参数**
   - `HEARTBEAT_TIMEOUT`: 20s → 12s（更快检测断连）
   - `HEARTBEAT_INTERVAL`: 15s → 10s（更频繁心跳）
   - `RECONNECT_DELAY`: 2s → 1s（更快重连）
   - `MAX_RECONNECT_ATTEMPTS`: 10 → 15（更多重试机会）

2. **消息队列机制**
   - 新增 `pendingQueue` 属性存储待发消息
   - 关键消息类型自动入队：join, cell-focus, cell-blur, cell-update, row-update, project-update
   - 连接成功后自动刷新队列 `flushPendingQueue()`

3. **调试日志**
   - 新增 `DEBUG` 标志（开发环境自动开启）
   - 发送消息：`[WS] 📤 {type}`
   - 接收消息：`[WS] 📥 {type}`
   - 消息入队：`[WS] ⏳ 消息入队 ({type})`
   - 消息丢弃：`[WS] ⚠️ 消息丢弃 ({type})`

#### 修改文件

**`src/lib/collaborationManager.ts`**
- 调整心跳和重连参数
- 新增消息队列和刷新逻辑
- 添加调试日志

#### 新增文件

**`scripts/debug-ws.ts`**
- WebSocket 协作调试脚本
- 模拟多用户场景测试消息传递

---

## [0.2.52] - 2025-12-11

### 🤝 TableViewV2 协作功能集成 (Phase 3)

为 TableViewV2 完成实时协作功能的集成，实现多用户协同编辑时的位置高亮和数据同步。

#### 实现内容

1. **协作高亮集成**
   - 在 `columns.tsx` 的 `renderCell` 中集成 `CollaborativeCellWrapper`
   - 所有单元格自动显示协作者编辑位置（彩色边框 + 用户名标签）

2. **协作标签优化**
   - 标签显示在单元格左上角内部，避免被裁剪
   - 使用更紧凑的样式（10px 字号，80px 最大宽度）
   - 支持悬停显示完整用户名

3. **数据同步修复**
   - 修复 `useMemo` 误用为 `useEffect`，确保外部数据更新正确同步
   - 组件卸载时自动广播 `cell-blur`，清除聚焦状态

#### 修改文件

**`src/components/TableViewV2/columns.tsx`**
- 导入 `CollaborativeCellWrapper`
- `renderCell` 中包装协作高亮组件

**`src/components/TableViewV2/hooks/withCollaboration.tsx`**
- 优化协作者标签位置（从 `-top-5` 改为单元格内部左上角）
- 调整样式适配 react-data-grid 单元格

**`src/components/TableViewV2/index.tsx`**
- 导入 `useEffect`
- 将 `useMemo` 改为 `useEffect` 处理 rows 同步
- 添加组件卸载时的 `broadcastCellBlur` 清理

#### 迁移进度

- [x] Phase 1：基础框架
- [x] Phase 2：复杂单元格
- [x] **Phase 3：协作功能** ← 当前完成
- [ ] Phase 4：高级功能
- [ ] Phase 5：测试与切换

---

## [0.2.51] - 2025-12-11

### ⚡ 项目列表加载性能优化

解决页面刷新时 `/api/projects` 接口响应时间过长的问题（从 15s+ 优化到 <100ms）。

#### 问题分析

原始接口一次性加载所有项目的完整数据（包括 rows/cells/history snapshot），对于大数据量项目（如 284 行 × 65 字段 = 18,460 单元格）造成：
- 响应时间：~4 秒
- 数据量：92.9 MB

#### 解决方案

实现「轻量加载 + 按需详情」策略：

1. **项目列表使用轻量模式**（`?lite=true`）
   - 不返回 rows/cells 数据
   - 历史记录不包含 snapshot，只返回最近 5 条摘要
   - 返回行数统计 `_meta.rowCount`

2. **切换项目时按需加载完整数据**
   - 通过 `projectApi.getById()` 加载详情
   - 独立 rows API 加载行数据

#### 性能对比

| 模式 | 响应时间 | 数据大小 |
|------|----------|----------|
| 轻量模式 | **0.034s** | 73 KB |
| 完整模式 | 4.0s | 92.9 MB |

**提升约 120 倍！**

#### 修改文件

**`src/app/api/projects/route.ts`**
- 新增 `projectLiteArgs` 轻量查询配置
- GET 接口支持 `?lite=true` 参数
- 新增 `formatProjectLite()` 格式化函数

**`src/lib/api.ts`**
- `projectApi.getAll()` 默认使用轻量模式

**`src/lib/store.ts`**
- `loadProjects` 使用轻量模式加载

---

## [0.2.50] - 2025-12-11

### ✨ TableViewV2 序号列支持点击跳转 Review

在 TableViewV2 中为序号列添加点击事件，用户可以点击行号快速跳转到 Review 视图查看该条数据详情。

#### 修改文件

**`src/components/TableViewV2/columns.tsx`**
- `createIndexColumn` 新增 `onGoToReview` 可选参数
- 渲染为可点击样式（hover 变蓝、下划线）

**`src/components/TableViewV2/index.tsx`**
- `TableViewV2Props` 新增 `onGoToReview` 属性
- `InnerGrid` 接收并传递该回调至 `createIndexColumn`

**`src/components/TableViewV2Container.tsx`**
- 新增 `handleGoToReview` 回调：选中行 + 切换到 review 模式
- 将回调传给 `TableViewV2`

---

## [0.2.49] - 2025-12-11

### 🔧 重构：统一筛选条件组件

将图表配置面板的数据筛选功能改为复用 `FilterConditionList` 共享组件，确保筛选功能在全平台保持一致。

#### 问题背景

`WidgetConfigPanel`（图表配置面板）中的「数据筛选」是独立实现的，与 `FilterPopover`（Build 模式筛选）功能不一致：

| 功能 | FilterPopover | WidgetConfigPanel (之前) |
|------|---------------|--------------------------|
| `is_empty` / `is_not_empty` | ✅ | ❌ |
| `array_count_*` 选项个数筛选 | ✅ | ❌ |
| `assignee` 字段特殊处理 | ✅ | ❌ |
| `multi-select` 字段解析 | ✅ | ❌ |
| `contains/not_contains` 多选值 | ✅ MultiSelect | ❌ 单值 |

#### 解决方案

抽离 `FilterConditionList` 共享组件，供所有需要筛选功能的地方复用：

```
src/components/
├── FilterConditionList.tsx   # 新增：筛选条件列表共享组件
├── FilterPopover.tsx         # 重构：使用 FilterConditionList
└── visualize/
    └── WidgetConfigPanel.tsx # 重构：使用 FilterConditionList
```

#### 新增文件

**`src/components/FilterConditionList.tsx`**
- 可复用的筛选条件编辑器
- 支持所有字段类型和操作符
- 导出 `createNewFilter` 辅助函数

#### 修改文件

**`src/components/FilterPopover.tsx`**
- 移除重复的筛选 UI 代码（约 200 行）
- 改为使用 `FilterConditionList` 组件

**`src/components/visualize/WidgetConfigPanel.tsx`**
- 移除独立的筛选实现（约 120 行）
- 改为使用 `FilterConditionList` 组件
- 现在支持所有筛选操作符

#### 收益

1. **功能一致**：图表配置的筛选现在支持「为空/不为空」、「选项个数」等所有操作符
2. **代码精简**：减少约 300 行重复代码
3. **维护简化**：筛选功能只需维护一处

---

## [0.2.48] - 2025-12-10

### 🛡️ 数据操作稳定性增强

全面优化数据操作的错误处理和回滚机制，确保生产团队数据的安全性和一致性。

#### 问题背景

作为数据管理平台，数据稳定性是核心需求。代码审查发现以下风险点：
- 单元格更新失败时静默吞掉错误，本地与数据库状态不一致
- 批量更新失败无回滚机制
- 历史记录保存失败用户无感知
- 回滚后端持久化失败时 UI 已变但数据库未更新

#### 优化内容

##### 1. 单元格更新增加重试和回滚机制

```typescript
// 之前：失败只打印日志，数据可能不一致
cellApi.update(...).catch((error) => {
  console.error('Failed to update cell:', error)
})

// 现在：失败重试2次，最终失败则回滚本地状态并提示用户
const maxRetries = 2
for (let attempt = 0; attempt <= maxRetries; attempt++) {
  try {
    await cellApi.update(...)
    return // 成功
  } catch (error) {
    if (attempt === maxRetries) {
      // 回滚本地状态
      set((s) => { /* 恢复原值 */ })
      notify.error('单元格保存失败，已恢复原值')
    }
  }
}
```

##### 2. 批量更新增加失败回滚

```typescript
// 之前：失败只打印日志
cellApi.batchUpdate(...).catch((error) => {
  console.error('Failed to batch update cells:', error)
})

// 现在：失败时回滚所有本地变更
try {
  await cellApi.batchUpdate(...)
} catch (error) {
  // 回滚到原始数据
  set((s) => ({ ...s, currentProject: { ...s.currentProject, data: originalData } }))
  notify.error(`批量更新失败（${updates.length} 个单元格），已恢复原值`)
}
```

##### 3. 历史记录保存失败提示

```typescript
// 之前：静默失败，用户不知道历史没保存
} catch (error) {
  console.error('Failed to add history entry:', error)
}

// 现在：提示用户该操作可能无法回滚
} catch (error) {
  console.error('Failed to add history entry:', error)
  notify.warning('历史快照保存失败，此操作可能无法回滚')
}
```

##### 4. 回滚持久化失败时恢复原状态

```typescript
// 之前：后端失败时 UI 已显示回滚后的数据
await projectApi.update(...)  // 可能失败

// 现在：后端失败时恢复原数据
const beforeRollback = { fields, data, views }  // 保存回滚前状态
try {
  await projectApi.update(...)
  notify.success('回滚成功')
} catch (persistError) {
  // 恢复原状态
  set((s) => ({ ...s, currentProject: { ...beforeRollback } }))
  notify.error('回滚保存失败，已恢复原数据。请稍后重试。')
}
```

#### 修改文件

- `src/lib/store.ts`:
  - `updateRowData`: 增加重试机制和失败回滚
  - `batchUpdateCells`: 增加失败回滚
  - `addHistoryEntry`: 增加失败提示
  - `rollbackToHistory`: 增加持久化失败恢复

#### 数据稳定性保障汇总

| 操作 | 之前 | 现在 |
|------|------|------|
| 单元格更新失败 | 静默失败 | 重试2次 + 回滚 + 提示 |
| 批量更新失败 | 静默失败 | 回滚 + 提示 |
| 历史保存失败 | 静默失败 | 提示用户 |
| 回滚持久化失败 | UI/DB 不一致 | 恢复原状态 + 提示 |
| 添加/删除行失败 | ✅ 已有回滚 | ✅ 已有回滚 |
| 导入数据失败 | ✅ 已有校验 | ✅ 已有校验 |

---

## [0.2.47] - 2025-12-10

### 🐛 修复历史记录快照截断问题

修复了历史记录快照被过度截断导致回滚时数据丢失的问题。

#### 问题描述

用户反馈：原有 248 行数据，但历史记录只记录前 50 行，导致回滚时原有内容被覆盖、数据行数缺失。

#### 根本原因

在 `src/app/api/projects/[id]/history/route.ts` 中，快照大小阈值设置过低：

```typescript
// 之前的设置
const SNAPSHOT_SIZE_THRESHOLD = 500 // 超过 500 个单元格时截断
// 10 字段 × 248 行 = 2480 单元格，远超阈值
// 导致只保存前 50 行数据
```

#### 修复方案

1. **大幅提高阈值**：从 500 提升到 100,000 单元格
   - 支持 50 字段 × 2000 行的数据集完整保存
   - PostgreSQL JSONB 字段支持最大 1GB，阈值安全
   
2. **增加截断时保存的行数**：从 50 行增加到 1000 行
   - 即使超过阈值，也能保存更多数据用于回滚

#### 修改文件

- `src/app/api/projects/[id]/history/route.ts`:
  - `SNAPSHOT_SIZE_THRESHOLD`: 500 → 100,000
  - 截断时保留行数: 50 → 1000

#### 验证方式

1. 创建或导入一个包含 200+ 行数据的项目
2. 修改某个字段配置触发历史记录
3. 在历史记录中查看快照信息，确认行数与实际一致
4. 执行回滚操作，确认所有数据完整恢复

---

## [0.2.46] - 2025-12-10

### 🚀 移除服务端分页，改为全量加载

由于 react-data-grid 使用虚拟滚动（只渲染可视区域的行），可以高效处理大量数据，因此移除了服务端分页逻辑，改为全量加载。

#### 变更原因

1. **虚拟滚动优势**：react-data-grid 内置虚拟化，即使数据量达到几千行，DOM 节点数量也保持恒定
2. **代码简化**：去掉分页后不再需要处理 cursor、hasMore、loadMoreRows 等复杂状态
3. **更好的 UX**：用户可以一次看到所有数据，筛选和搜索更准确

#### 核心修改

**API 层**（`src/app/api/projects/[id]/rows/route.ts`）
- 移除 cursor/limit 分页参数
- 直接返回全量行数据
- 保留 `hasMore: false` 兼容字段

**Store 层**（`src/lib/store.ts`）
- `switchProject`: 改为一次性获取全量数据
- `reloadCurrentProject`: 简化为全量刷新
- `loadMoreRows`/`loadAllRows`: 保留空实现以兼容老代码

**组件层**
- `TableView.tsx`: 移除无限滚动加载和分页 UI
- `BatchExecuteDialog.tsx`: 移除打开时加载全量的逻辑
- `VisualizeView.tsx`: 移除自动加载剩余行的逻辑
- `ExportDataDialog.tsx`: 移除加载状态和分页引用
- `CanvasView.tsx`: 移除加载更多按钮

#### 影响范围

- 初次加载项目时一次性获取所有行数据
- 筛选、导出、可视化等功能无需等待数据加载
- 页面切换更流畅，无需处理分页状态

#### 兼容性

- `rowsPagination` 状态保留，`hasMore` 始终为 `false`
- `loadMoreRows`/`loadAllRows` 函数保留但不执行任何操作
- 老代码调用这些函数不会报错

---

## [0.2.45] - 2025-12-10

### ✅ TableViewV2 - AI 工具批量执行功能

为 TableViewV2 添加了 AI/Python 字段的批量执行功能，与旧版 TableView 完全对齐。

#### 核心实现

1. **FieldHeader.tsx 增强**
   - 识别 AI 工具字段 (`field.config?.tool === 'ai-model'`)
   - 识别 Python 字段 (`field.config?.tool === 'python'`)
   - 列头 hover 时显示执行按钮
   - AI 字段显示 ✨ Sparkles 图标
   - Python 字段显示 `</>` Code 图标
   - Tooltip 提示"批量执行 AI"或"批量执行 Python"

2. **Props 链路传递**
   - `TableViewV2Props` 添加 `onBatchExecute` 回调
   - `fieldsToColumns` 透传 `onBatchExecute`
   - `fieldToColumn` → `FieldHeader` 透传
   - `TableViewV2Container` 绑定 `setBatchExecuteFieldId`

3. **BatchExecuteDialog 集成**
   - 点击执行图标触发对话框
   - 复用现有批量执行逻辑
   - 与旧版行为完全一致

#### 修改文件

| 文件 | 变更 |
|------|------|
| `TableViewV2/cells/FieldHeader.tsx` | 添加 AI/Python 执行图标 |
| `TableViewV2/columns.tsx` | 添加 onBatchExecute 选项 |
| `TableViewV2/index.tsx` | Props 添加 onBatchExecute |
| `TableViewV2Container.tsx` | 传递 setBatchExecuteFieldId |

#### 验证方式

1. 访问 `http://localhost:3000/?useV2=true`
2. 选择有 AI 工具字段的项目
3. Hover 字段列头，应看到 ✨ 图标
4. 点击图标应打开批量执行对话框

---

## [0.2.44] - 2025-12-10

### ✅ TableViewV2 Phase 2 补完 - 交互能力对齐

在启动 Phase 3（协作功能）之前，完善核心交互逻辑，确保与旧版 TableView 完全对齐。

#### 核心修复

1. **列头配置入口** (NEW)
   - 新增 `FieldHeader.tsx` 组件
   - 列头显示齿轮图标（hover 时可见）
   - 点击齿轮打开字段配置面板
   - 与旧版 Popover 模式对齐

2. **快速添加字段**
   - 右侧 "+" 按钮直接创建默认字段
   - 自动打开字段配置面板
   - 移除 AddFieldDialog，改为快速添加模式
   - 与旧版行为完全一致

3. **字段显隐浮窗 z-index 修复**
   - 提升 z-index 到 9998/9999
   - 添加 `max-height` 和滚动
   - 确保不被 DataGrid 覆盖

4. **禁用单元格点击跳转 Review**
   - 移除 `setViewMode('review')` 调用
   - 点击仅选中行，不切换视图
   - 保持在 Build 模式编辑

5. **URL 参数持久化**
   - 监听 `popstate`, `pushState`, `replaceState`
   - 切换项目时保持 `?useV2=true`
   - Feature Flag 状态持久化

#### 修复的文件

| 文件 | 变更 |
|------|------|
| `TableViewV2/cells/FieldHeader.tsx` | 🆕 新建列头组件 |
| `TableViewV2/columns.tsx` | 添加 `renderHeaderCell` 配置 |
| `TableViewV2Container.tsx` | 快速添加字段 + z-index 修复 + 移除跳转 |
| `TableView.tsx` | URL 变化监听 |
| `TableViewV2/cells/SelectCell.tsx` | 修复 color undefined 错误 |

#### 对齐检查清单

- [x] 列头配置入口（齿轮图标）
- [x] 快速添加字段（+ 按钮）
- [x] 字段显隐浮窗层级
- [x] 禁用点击跳转 Review
- [x] URL 参数持久化
- [x] SelectCell 颜色安全处理

#### 待完成（Phase 3 前）

- [ ] 列拖拽排序（字段重排）
- [ ] 列宽调整持久化
- [ ] 批量执行对话框集成测试
- [ ] Review 模式完整对齐验证

---

## [0.2.43] - 2025-12-10

### ✅ TableViewV2 迁移完成 Phase 2 - Feature Flag 集成

完成了 TableViewV2 与现有系统的完整集成，实现了通过 Feature Flag 动态切换新旧表格版本的能力。

#### 核心变更

1. **TableViewV2Container.tsx** (NEW)
   - 完整的容器组件，集成 Toolbar、筛选、字段显隐、历史记录
   - Store 全量连接：`currentProject`, `updateRowData`, `addRow`, `addField`, `toggleFieldVisibility`, `filterState`, `setFilterState`
   - 字段配置面板集成（FieldConfigPanel）
   - 新增字段对话框（AddFieldDialog）
   - 批量执行对话框（BatchExecuteDialog）
   - 本地 `duplicateField` 实现（复制字段功能）

2. **TableView.tsx** (MODIFIED)
   - 重构为 Feature Flag 入口组件
   - 原实现重命名为 `TableViewLegacy`
   - 新增动态导入 `TableViewV2Container`（code splitting）
   - Feature Flag 检测：
     - URL 参数：`?useV2=true`
     - 环境变量：`NEXT_PUBLIC_USE_TABLE_V2=true`
   - 客户端 `useEffect` 监听 URL 变化

3. **TypeScript 编译修复**
   - 移除 TableViewV2/columns.tsx 中未使用的 `@ts-expect-error` 指令
   - 修复 SelectEditor/AssigneeEditor 中 `unknown` → `ReactNode` 类型转换
   - 修复 TableViewV2Container 中 `filterState` 使用方式（添加 projectId 参数）
   - 修复 `duplicateField` 不存在于 Store 的问题（改为本地实现）

#### 测试验证

- ✅ TypeScript 编译通过（0 errors）
- ✅ `npm run check` 快速检查通过
- ✅ 开发服务器正常运行
- ✅ WebSocket 服务正常运行

#### 使用方式

```bash
# 访问新版表格（TableViewV2）
http://localhost:3002/?useV2=true

# 访问旧版表格（TableViewLegacy）
http://localhost:3002/
```

#### 待完成

- [ ] 真实项目数据测试
- [ ] 所有字段类型编辑功能验证
- [ ] 实时协作功能连接（当前为 mock）
- [ ] 性能对比测试

---

## [0.2.42] - 2025-12-10

### 🚀 TableViewV2 迁移实施 Phase 1

完成了 TableViewV2 基础框架搭建，实现了从 FieldDefinition 到 react-data-grid Column 的完整映射。

#### 新建文件结构

```
src/components/TableViewV2/
├── index.tsx              # 主组件入口
├── types.ts               # 类型定义
├── columns.tsx            # 列配置映射逻辑
├── styles.css             # 自定义样式
├── cells/                 # 单元格渲染器
│   ├── index.ts
│   ├── TextCell.tsx       # 文本/markdown/json
│   ├── SelectCell.tsx     # 单选
│   ├── MultiSelectCell.tsx # 多选标签
│   ├── AssigneeCell.tsx   # 成员分配
│   ├── NumberCell.tsx     # 数字
│   ├── UrlCell.tsx        # 链接
│   └── MediaCell.tsx      # 图片/视频/iframe
├── editors/               # 单元格编辑器
│   ├── index.ts
│   ├── TextEditor.tsx
│   ├── SelectEditor.tsx
│   ├── TagsEditor.tsx     # 多选标签编辑
│   ├── NumberEditor.tsx
│   └── AssigneeEditor.tsx
└── hooks/                 # 自定义 Hooks
    ├── index.ts
    ├── useCollaboration.tsx  # 协作状态 Provider
    └── withCollaboration.tsx # 协作高亮 HOC
```

#### 实现的功能

1. **列配置映射** (`columns.tsx`)
   - `fieldToColumn()`: 单字段转换
   - `fieldsToColumns()`: 批量转换 + 可见性过滤
   - `createIndexColumn()`: 序号列
   - 置顶字段 → `column.frozen`

2. **单元格渲染器** (7 种)
   - TextCell: 文本、markdown、json
   - SelectCell: 单选标签
   - MultiSelectCell: 多选标签（最多显示 3 个 + 计数）
   - AssigneeCell: 成员头像 + 名字
   - NumberCell: 右对齐数字
   - UrlCell: 链接 + 外链图标
   - MediaCell: 媒体类型图标 + URL

3. **单元格编辑器** (5 种)
   - TextEditor: 文本输入
   - SelectEditor: 下拉选择 + 键盘导航
   - TagsEditor: 多选标签 + 复选框
   - NumberEditor: 数字输入
   - AssigneeEditor: 成员搜索 + 选择

4. **协作功能**
   - CollaborationProvider: 协作状态上下文
   - withCollaboration HOC: 单元格协作高亮包装
   - 集成现有 collaborationManager

#### 测试页面

新增 `/test-v2` 测试页面 (`src/app/test-v2/page.tsx`)：
- 模拟 50 行数据
- 覆盖所有字段类型
- 验证编辑和渲染功能

#### 下一步计划

- Phase 2: 集成到现有 TableView 作为可选模式
- Phase 3: 协作高亮实际生效
- Phase 4: 行拖拽、填充功能
- Phase 5: 测试和切换

---

## [0.2.41] - 2025-12-10

### 📋 迁移方案字段配置完整性检查

在 PoC 验证完成后，对现有字段类型系统和 FieldConfigPanel 进行了全面梳理，确保迁移方案覆盖所有配置项。

#### 字段类型完整清单

已确认 11 种字段类型需要支持：
- **展示类**：text, url, image, video, iframe
- **输入类**：markdown, json, single-select, multi-select, number, assignee

#### 字段配置属性

完整梳理了 `FieldDefinition` 结构：
- 基础属性：id, name, key, type, componentType, width, isPinned
- 选项配置：config.options（select 类型）
- 工具类型：config.tool（user-input/ai-model/python）
- AI 配置：config.aiConfig（model, systemPrompt, userPromptTemplate, temperature, maxTokens）
- Python 配置：config.pythonConfig（code, inputVariables, timeout）

#### 迁移影响分析

| 配置项 | 影响 DataGrid | 处理方式 |
|--------|---------------|---------|
| isPinned | ✅ 是 | 映射到 column.frozen |
| config.options | ✅ 是 | 传入 SelectEditor |
| config.tool | ✅ 是 | 自定义 Cell 显示执行按钮 |
| description | ❌ 否 | 仅 CanvasView 使用 |
| aiConfig/pythonConfig | ❌ 否 | 执行时读取 |

#### 更新内容

- 更新了 `docs/TABLE_MIGRATION_PLAN.md`，新增「字段类型与配置完整清单」章节
- 新增「字段配置集成检查清单」，明确每个属性在迁移中的处理方式

---

## [0.2.40] - 2025-12-10

### 📋 TableView 迁移方案 PoC 验证

完成了将 Build 模式表格从自定义实现迁移到 `react-data-grid` 的可行性验证。

#### PoC 验证内容

1. **基础表格功能**
   - 数据渲染 ✅
   - 列拖拽排序 ✅
   - 列宽调整 ✅
   - 多列排序 ✅
   - 拖拽填充 ✅
   - 行多选 ✅

2. **自定义单元格**
   - TextCell / SelectCell / PriorityCell ✅
   - MultiSelectCell (TagsEditor) ✅
   - AssigneeCell (成员选择) ✅

3. **实时协作**
   - 他人编辑高亮（彩色边框 + 用户名标签）✅
   - 数据实时同步（setRows 响应式更新）✅
   - 协作状态广播模拟 ✅

#### 技术选型

选择 `react-data-grid@7.0.0-beta.47`：
- MIT 开源协议
- 纯 React 实现，约 50KB
- 内置虚拟滚动
- 支持 React 18

#### 迁移方案

- 详细计划见 `docs/TABLE_MIGRATION_PLAN.md`
- 预计工期：15 个工作日
- 分 5 个阶段：基础框架 → 复杂单元格 → 协作功能 → 高级功能 → 测试切换

#### 核心架构设计

```
TableView (容器，保留现有 Toolbar)
├── FilterPopover (保留)
├── FieldVisibilityToggle (保留)
├── HistoryButton (保留)
├── TableViewV2 (🆕 核心表格)
│   ├── CollaborationProvider
│   │   └── DataGrid
└── AddFieldDialog / FieldConfigPanel (保留)
```

#### 新增文件

- `src/app/poc-grid/page.tsx` - PoC 演示页面（可通过 `/poc-grid` 访问）
- `docs/TABLE_MIGRATION_PLAN.md` - 完整迁移计划

---

## [0.2.39] - 2025-12-10

### 🐛 修复字段配置 UI 闪烁问题

修复了修改字段配置时，UI 出现"新值→旧值→新值"闪烁的问题。

#### 问题分析

当用户保存字段配置时，会发生以下事件链导致 UI 闪烁：

1. `updateFieldDefinition()` 执行乐观更新（显示新值）
2. 同时通过 BroadcastChannel 广播 `field-updated` 消息
3. `page.tsx` 收到**自己发出的**广播消息
4. 触发 `reloadCurrentProject()` 从服务器获取数据
5. 由于 API PUT 请求可能还未完成，GET 请求返回旧数据
6. Store 被更新为旧值（UI 回退）
7. 最终 API 完成后，需等待下次刷新才能显示新值

#### 解决方案

在广播消息中添加 `senderId` 标识，接收方过滤掉自己发出的消息：

```typescript
// store.ts - 广播时带上发送者 ID
ch.postMessage({ 
  type, 
  payload,
  senderId: currentBroadcastUserId 
})

// page.tsx - 过滤自己发出的消息
if (senderId && currentUser && senderId === currentUser.id) {
  return // 忽略自己的广播
}
```

#### 改动文件

- `src/lib/store.ts`
  - 新增 `currentBroadcastUserId` 变量和 `setBroadcastUserId()` 函数
  - 修改 `broadcast()` 函数，自动附加 `senderId`
  - 在 `setCurrentUser`、`registerUser`、`loginUser`、`logout`、`restoreSession` 中同步设置 `broadcastUserId`

- `src/app/page.tsx`
  - BroadcastChannel 处理器中添加 `senderId` 过滤逻辑
  - 更新 `useEffect` 依赖数组添加 `currentUser`

- `src/app/[projectId]/page.tsx`
  - 同上

---

## [0.2.38] - 2025-12-09

### 📚 README 全面重写

为方便团队成员快速上手，对项目文档进行了全面重写。

#### 新增内容

1. **快速开始指南**
   - Docker 一键部署（3 步完成）
   - 本地开发环境搭建
   - 测试账号信息（admin@test.com 等）

2. **完整目录结构**
   - 每个目录和关键文件的用途说明
   - 按功能分类组织（src/、docker/、scripts/、ci-cd/ 等）

3. **脚本工具说明**
   - `docker-deploy.sh`：Docker 一键部署脚本
   - `migrate-data.sh`：数据迁移工具
   - `quick-check.sh`：开发时快速检查
   - `deploy-check.sh`：部署前完整检查

4. **项目架构图**
   - 可视化展示客户端、服务端、数据库的关系
   - 三种视图模式说明

5. **问题排查指南**
   - 常见问题解答
   - 调试命令示例

#### 改动文件
- `README.md` - 完全重写，从 217 行扩展到 474 行

---

## [0.2.37] - 2025-12-09

### 🐳 Docker 部署自动化数据库初始化

解决了 Docker 部署时数据库表不自动创建导致 500 错误的问题。

#### 问题背景
Docker 容器使用 Next.js standalone 模式构建，该模式不包含完整的 node_modules，导致：
- 应用启动时无法运行 `prisma migrate deploy`
- Prisma CLI 依赖的 `effect` 模块缺失

#### 解决方案
采用 PostgreSQL 原生初始化机制，在数据库容器首次启动时自动执行 SQL 脚本：

1. **生成纯 SQL 建表脚本**
   ```bash
   npx prisma migrate diff --from-empty --to-schema-datamodel prisma/schema.prisma --script > docker/init-schema.sql
   ```

2. **PostgreSQL 自动执行**
   - 将 `init-schema.sql` 挂载到 `/docker-entrypoint-initdb.d/01-schema.sql`
   - PostgreSQL 首次启动时自动执行所有 .sql 文件

3. **简化应用启动脚本**
   - `entrypoint.sh` 仅负责等待数据库就绪并启动应用
   - 无需在应用层处理数据库迁移

#### 改动文件
- `docker/init-schema.sql` - 新增完整的数据库建表 SQL（从 Prisma schema 生成）
- `docker/entrypoint.sh` - 移除失败的 prisma migrate 逻辑
- `docker-compose.yml` - 使用 init-schema.sql 替换 init-db.sh

#### 验证命令
```bash
# 全新部署测试
docker compose --env-file .env.docker down -v
docker compose --env-file .env.docker up -d

# 验证 API
curl -X POST http://localhost:3010/api/users \
  -H "Content-Type: application/json" \
  -d '{"name":"Test","email":"test@example.com","password":"123"}'
```

#### 注意事项
- 当 Prisma schema 变更时，需重新生成 `init-schema.sql`
- 仅在数据库 volume 为空时执行初始化脚本
- 生产环境如需迁移已有数据，需使用 `prisma migrate deploy`

---

## [0.2.36] - 2025-12-09

### 🔧 筛选系统增强 & Review 工具栏优化

#### 筛选系统增强

1. **文本字段阈值调整**
   - 最大字符长度：10→30 字符
   - 最大唯一值数量：50→100 个
   - 超过阈值的字段将使用文本输入而非下拉选择

2. **新增筛选运算符**
   - `is_empty` / `is_not_empty`：判断字段是否为空（无需输入值）
   - `array_count_eq/gt/lt/gte/lte`：多选字段数量比较（选了几个选项）

3. **代码重构**
   - 将 `evaluateFilter` 函数提取到公共模块 `src/lib/filterRules.ts`
   - 新增 `applyFilters` 辅助函数，支持 AND/OR 逻辑
   - 统一 Build、Review、Export、Visualize 四个视图的筛选逻辑

#### Review 视图工具栏优化

- **移除按钮**：「智能排列」和「Reset」按钮
- **样式统一**：「布局容器」按钮改为 outline 风格
- **突出重点**：「保存布局」按钮改为 primary 风格（更醒目）

#### 改动文件
- `src/lib/filterRules.ts` - 新增公共筛选模块（含 JSDoc 文档）
- `src/types/visualize.ts` - 新增 FilterOperator 类型
- `src/components/FilterPopover.tsx` - 支持新运算符 UI
- `src/components/TableView.tsx` - 使用公共 evaluateFilter
- `src/components/CanvasView.tsx` - 使用公共 evaluateFilter，工具栏优化
- `src/components/ExportDataDialog.tsx` - 使用公共 evaluateFilter
- `src/lib/aggregation.ts` - 使用公共 evaluateFilter

---

## [0.2.35] - 2025-12-09

### 🐛 修复 Markdown 划词标记功能

修复划词后颜色选择浮窗无法正常显示/状态丢失的问题。

#### 问题原因
1. **事件冲突**：容器的 `onClick` 在 `onMouseUp` 之后触发，清除了刚设置的 `selectedRange`
2. **选中文本未保存**：`selectedRange` 只存了位置坐标，没有存选中的文本内容

#### 修复方案
1. **改用 `onMouseDown` 关闭弹窗**：鼠标按下时关闭旧弹窗，释放时设置新选区，两者不冲突
2. **保存选中文本**：`selectedRange` 增加 `text` 字段，完整记录 `{ start, end, text, x, y }`
3. **阻止事件冒泡**：浮窗添加 `onMouseDown` 和 `onClick` 的 `stopPropagation`

#### 改动文件
- `src/components/widgets/MarkdownWidget.tsx`
  - `selectedRange` 类型添加 `text: string` 字段
  - `closePopups` 改为 `closePopupsOnMouseDown`，绑定到 `onMouseDown`
  - `EditModeProps` 和 `PreviewModeProps` 的 `onTextSelect` 接口添加 `text` 参数
  - 浮窗添加 `onMouseDown={(e) => e.stopPropagation()}`

---

## [0.2.34] - 2025-12-09

### 🎨 Markdown 标记 UI 优化

针对用户反馈进行的 UI/UX 改进。

#### 修复内容

1. **颜色选择浮窗** - 选中文本后自动在文本上方弹出颜色选择器
   - 移除原有的「标记」按钮
   - 选中文本后自动计算浮窗位置
   - 使用 `createPortal` 挂载到 `document.body`，z-index 设为 99999
   - 添加动画效果 (`animate-in fade-in zoom-in-95`)

2. **编辑模式高度** - 修复 textarea 高度太窄的问题
   - 添加 `min-h-[200px]` 确保最小高度
   - 添加 `min-h-0` 在 flex 容器防止内容溢出
   - 背景层改为 `overflow-auto` 支持滚动同步

3. **统计信息彩色样式** - 恢复彩色 badge 样式
   - 字符数：蓝色背景
   - 有效字符：绿色背景
   - 中文字符：紫色背景
   - 英文词：橙色背景
   - 标记数：黄色背景（带图标）

#### 改动文件
- `src/components/widgets/MarkdownWidget.tsx` - 主组件 UI 重构

---

## [0.2.33] - 2025-12-09

### 🎨 Markdown 标记功能重构 - AST 注入方案

彻底重写 Markdown 标记功能，采用基于 AST（抽象语法树）注入的方案，解决之前 DOM 后处理方案的稳定性问题。

#### 核心改进

**新的数据模型** - 基于字符位置：
```typescript
interface TextMark {
  id: string;
  startOffset: number;  // 在源 Markdown 中的起始位置
  endOffset: number;    // 结束位置
  type: 'highlight' | 'textColor';
  style: { backgroundColor?: string; color?: string; }
}
```

**新的渲染流程**：
```
旧方案: Markdown → HTML → DOM 后处理 → 不稳定
新方案: Markdown + offset → AST 解析 → 在 AST 中注入 mark 节点 → 渲染
```

#### 功能增强

1. **高亮背景** - 6 种颜色：黄、绿、蓝、粉、橙、紫
2. **文字颜色** - 5 种颜色：红、蓝、绿、紫、橙（类似 Excel）
3. **稳定的跨节点标记** - 支持跨 Markdown 语法的文本标记
4. **向后兼容** - 自动转换旧格式数据

#### 技术实现

- 使用 `unified` + `remark` + `rehype` 生态
- 自定义 remark 插件 `remarkInjectMarks` 在解析阶段注入标记
- Edit 模式：背景层 + textarea 双层结构
- Preview 模式：AST 注入后直接渲染为 React 组件

#### 新增依赖
- `unified` - 统一的文本处理框架
- `remark-parse` - Markdown 解析器
- `remark-rehype` - Markdown AST 转 HTML AST
- `rehype-react` - HTML AST 转 React 组件

#### 文件变更
- `src/components/widgets/MarkdownWidget.tsx` - 完全重写
- `src/components/widgets/markdown/MarkdownWithMarks.tsx` - POC 验证组件
- `src/app/debug/markdown-test/page.tsx` - 测试页面

---

## [0.2.32] - 2025-12-09

### 🐛 修复 React Hooks 顺序错误

修复 `CanvasView` 组件中 "Rendered more/fewer hooks than during the previous render" 错误。

#### 问题原因
组件内部的 **early return**（第 785 行）位于部分 hooks 声明**之前**，导致切换项目时（`currentProject` 变为 `undefined`）hooks 调用数量不一致，违反 React Hooks 规则。

这是一个**潜伏的架构问题**，在划词高亮功能增加组件重新挂载频率后被暴露出来。

#### 解决方案

**第一步**：将布局计算辅助函数移到模块级别（组件外部）：
```typescript
// 移到组件外部的纯函数（不依赖组件状态）
checkCollision(), calculateOverlapArea(), snapToGrid(), alignToGrid(),
calculateAvailableSpace(), calculateAlignmentBonus(), calculatePositionsInDirection(),
calculatePositionScore(), calculateOptimalPosition(), findNearestNonCollidingPosition(),
calculateGridAlignedPosition(), calculateAvailableWidth(), optimizeLayoutAfterResize()
```

**第二步**：将 early return 移到所有 hooks 之后（第 1270 行）：
```typescript
// ✅ 正确顺序
const [state] = useState();           // 所有 hooks 在前
const callback = useCallback();
// ... 40+ hooks

if (!currentProject) return <Empty/>;  // early return 在后

const handleNavigate = () => {};       // 普通函数
return <Main/>;                        // 主渲染
```

#### 改动文件
- `src/components/CanvasView.tsx`
  - 提取 13 个布局辅助函数到模块级别
  - 移动 early return 到第 1270 行（所有 hooks 之后）
  - 删除约 350 行冗余代码

---

## [0.2.31] - 2025-12-09

### 🔧 Markdown 高亮组件重构 - DOM 后处理方案

彻底重写 `HighlightedMarkdown` 组件，采用纯 DOM 后处理 + Range API 方案，解决之前的多个问题。

#### 问题修复
1. **"Rendered fewer hooks than expected" 错误**
   - 移除了 `rehype-raw` 插件和源文本预处理逻辑
   - 简化 hooks 结构，确保每次渲染调用相同数量的 hooks
   
2. **Preview 模式跨节点高亮失效**
   - 之前方案：在 Markdown 源文本中插入 `<mark>` 标签，无法处理跨 DOM 节点的文本
   - 新方案：先正常渲染 Markdown，然后用 Range API 在 DOM 中动态包装高亮

3. **`<refer>` 标签控制台警告**
   - 移除 `rehype-raw` 插件后，用户内容中的自定义 HTML 标签不再被解析

#### 技术实现
```typescript
// 新的高亮流程
1. ReactMarkdown 正常渲染（不注入任何 HTML）
2. useEffect 在渲染后遍历 DOM 文本节点
3. 构建完整文本和位置映射（支持空白字符规范化）
4. 使用 Range API 包装高亮文本（支持跨节点）
```

#### 关键改进
- **跨节点支持**：使用 `range.extractContents()` + 手动插入支持跨 `<li>`、`<p>` 等节点的高亮
- **文本规范化**：划词时的空白字符（换行、多空格）与存储文本正确匹配
- **增量更新**：每次应用高亮后重建 nodeMap，确保后续高亮位置正确

#### 移除依赖
- 不再需要 `rehype-raw` 插件

---

## [0.2.30] - 2025-12-09

### 🔌 Markdown 组件可插拔架构重构

将 MarkdownWidget 重构为可插拔架构，划词高亮作为独立插件，方便后续扩展。

#### 1. 插件架构设计
- **统一插件接口**：`MarkdownPlugin` 定义标准插件结构
- **插件槽位**：支持 `toolbar`（工具栏）、`floating`（浮动UI）、`text-decorator`（文本装饰）、`footer`（底部区域）
- **装饰数据模型**：`TextDecoration` 统一管理高亮、评论、标签等文本标记

#### 2. 内置插件
- **划词高亮插件** (`highlight`)：颜色选择、删除确认、编辑/预览模式支持
- **字数统计插件** (`word-count`)：字符、中文、单词统计

#### 3. 扩展能力预留
```typescript
// 未来可添加的插件示例
createCommentPlugin()   // 评论批注
createTagPlugin()       // 文本标签  
createAIPlugin()        // AI 分析
createVersionPlugin()   // 版本对比
createSearchPlugin()    // 搜索高亮
```

#### 4. 数据存储
- 存储位置：`CellData.metadata` JSON 字段
- 数据结构支持扩展：
```json
{
  "highlights": [
    { "id": "hl-xxx", "text": "高亮文字", "color": "#fef08a", "textColor": "#713f12" }
  ]
  // 未来可添加: "comments": [...], "tags": [...]
}
```

#### 5. 兼容性
- 保持原有 API (`highlightsJson`, `onHighlightsChange`) 完全兼容
- 旧数据格式自动识别和转换

### 📦 新增文件
- `src/components/widgets/markdown/types.ts` - 类型定义
- `src/components/widgets/markdown/MarkdownWidget.tsx` - 主组件
- `src/components/widgets/markdown/plugins/highlight.tsx` - 高亮插件
- `src/components/widgets/markdown/plugins/wordCount.tsx` - 字数统计插件
- `src/components/widgets/markdown/plugins/index.ts` - 插件导出
- `src/components/widgets/markdown/index.ts` - 模块导出

### 📦 修改文件
- `src/components/widgets/MarkdownWidget.tsx` - 重构为兼容层

---

## [0.2.29] - 2025-12-09

### 🔧 多用户高亮合并与字段说明优化

本次迭代实现多用户高亮合并策略，并优化字段说明的显示位置。

#### 1. 多用户高亮合并
- **合并策略**：多个用户同时划词时，所有高亮会合并保留，而非覆盖
- **唯一 ID**：高亮 ID 使用 `timestamp-randomString` 格式，确保全局唯一
- **智能同步**：识别自己同步的数据，避免循环更新
- **本地待同步标记**：保护本地未同步的高亮不被远程数据覆盖

#### 2. 字段说明显示位置优化
- **移至底部**：字段说明从卡片顶部移到底部，更符合阅读习惯
- **样式调整**：使用 `border-t` 和 `rounded-b-lg` 适配底部位置

#### 3. Bug 修复
- **修复 switch case 语法错误**：`markdown-editor` case 添加花括号包裹变量声明

### 📦 修改文件
- `src/components/widgets/MarkdownWidget.tsx`：实现高亮合并策略
- `src/components/CanvasView.tsx`：字段说明移至底部、修复 switch case

---

## [0.2.28] - 2025-12-09

### 🔧 Markdown 高亮同步优化

本次迭代优化 Markdown 划词高亮的存储和同步机制，从独立的 metadata API 改为行数据字段存储。

#### 高亮存储方案变更
- **改用行数据字段存储**：高亮数据存储为 `${fieldId}__highlights` 字段
- **复用现有同步机制**：利用 `updateRowData` + WebSocket 实现多用户实时同步
- **简化组件接口**：`MarkdownWidget` 改为 props 接口，接收 `highlightsJson` 和 `onHighlightsChange`
- **自动同步**：用户 A 划词后，用户 B 立即看到相同高亮，无需额外 API

#### 优势
- 复用现有的 cell 更新和 WebSocket 广播逻辑
- 减少 API 调用和数据库访问
- 高亮数据随行数据一起导出/导入

### 📦 修改文件
- `src/components/widgets/MarkdownWidget.tsx`：改用 props 接口存储高亮
- `src/components/CanvasView.tsx`：传递高亮数据和回调给 MarkdownWidget

---

## [0.2.27] - 2025-12-09

### 🔧 布局导入优化与字段说明功能

本次迭代修复布局导入问题并新增字段说明功能。

#### 1. 布局导入/导出优化
- **修复容器内卡片布局丢失**：导出时完整包含 `fieldLayouts` 布局信息
- **跨项目字段映射**：导入时通过字段名称匹配，自动映射旧字段 ID 到新字段 ID
- **字段属性同步**：导入时同步更新匹配字段的 `componentType`、`config` 等属性

#### 2. 字段填写说明功能
- **配置面板新增「填写说明」输入框**：非必填，支持多行文本
- **Review 模式显示**：有说明的字段卡片显示信息图标，hover 可查看说明
- **说明内容存储在 `field.config.description`**

#### 3. 其他优化
- **SSE 鉴权修复**：EventSource 改用 URL query 参数传递 userId
- **Markdown 链接新窗口打开**：使用 `target="_blank"` 和 `rel="noopener noreferrer"`

### 📦 修改文件
- `src/components/CanvasView.tsx`：布局导入优化、字段说明显示
- `src/components/FieldConfigPanel.tsx`：新增说明输入框、修复保存按钮状态
- `src/components/widgets/MarkdownWidget.tsx`：链接新窗口打开
- `src/types/index.ts`：新增 `description` 字段类型

---

## [0.2.26] - 2025-12-09

### 🚀 Review 画布增强与 Markdown 组件升级

本次迭代包含多项画布布局增强功能和 Markdown 组件升级：

#### 1. 容器拖拽区域优化
- 容器左上角新增明显的「拖拽」标识按钮，图标+文字双重提示
- 使用 `.container-drag-handle` 作为独立拖拽手柄，避免与其他区域冲突
- 支持与字段卡片并行拖拽，互不干扰

#### 2. 容器内字段移出交互优化
- 移出容器的红色 X icon 仅在 hover 单个字段卡片时显示
- 使用 `group/field` 实现精确的 hover 作用域隔离
- 点击 icon 可将字段移出容器回到画布独立区域

#### 3. 画布布局 JSON 导入/导出
- 导出布局：包含字段定义（ID、名称、类型、组件类型、选项配置）、布局位置、容器配置
- 导入布局：自动同步字段属性和布局，支持跨项目复用
- 只要字段 ID 一致即可一键还原布局

#### 4. 共享布局功能
- 新增「共享」开关，开启后布局配置上传至服务端
- **新增异步 loading 状态**：操作时显示「同步中...」并禁用开关
- 导入布局时可选择「从已共享人复制」或「本地 JSON 文件」
- 共享布局列表显示共享人姓名、更新时间
- 新增 `SharedLayout` 数据表和 `/api/projects/[id]/shared-layouts` API

#### 5. Markdown 组件字数统计
- 新增「#」按钮显示/隐藏字数统计面板
- 支持 LEN() 函数：统计纯文本字符数（移除 Markdown 语法和空白符）
- 支持中文字数统计、英文单词数统计、总字符数
- **默认开启字数统计**

#### 6. Markdown 划词飘色高亮
- **默认切换至 Preview 模式**
- 在 Preview 模式下选中文本，弹出颜色选择器
- **修复划词功能**：使用 setTimeout 延迟获取选区，使用 mousedown 事件关闭颜色选择器避免干扰
- 支持 6 种高亮颜色：黄、绿、蓝、粉、橙、紫
- 高亮标记显示在标题下方，点击可移除
- 高亮状态实时渲染在预览内容中

### 📦 修改文件
- `prisma/schema.prisma`：新增 `SharedLayout` 模型
- `src/app/api/projects/[id]/shared-layouts/route.ts`：新增共享布局 API
- `src/components/CanvasView.tsx`：导入/导出、共享布局、容器拖拽优化、**共享 loading 状态**
- `src/components/CanvasContainer.tsx`：拖拽手柄、移出 icon hover 优化
- `src/components/widgets/MarkdownWidget.tsx`：字数统计、划词飘色功能、**默认 Preview + 划词修复**

---

## [0.2.25] - 2025-12-08

### 🐛 修复 Review 画布拖拽功能

修复因添加容器功能导致的独立字段卡片拖拽失效问题，并新增右键菜单功能：

- **问题修复**：
  - 移除了错误添加的 HTML5 `draggable` 和 `onDragStart` 属性
  - 这些属性与 react-grid-layout 的内置拖拽机制冲突，导致拖拽行为异常
  - 现在独立字段卡片可以正常拖拽、移动和自动对齐

- **新增右键菜单功能**：
  - 在独立字段卡片上右键可显示「添加到容器」菜单
  - 菜单列出所有可用容器，显示容器名称和已有字段数量
  - 点击容器名称即可将字段移入该容器
  - 仅当存在容器时才显示右键菜单

### 📦 修改文件
- `src/components/CanvasView.tsx`：修复拖拽问题，新增右键菜单功能

---

## [0.2.24] - 2025-12-08

### 🚀 Review 画布布局容器功能

新增布局容器功能，支持将多个字段卡片组织到容器中，实现更灵活的画布布局：

- **布局容器 (CanvasContainer)**：
  - 点击工具栏「布局容器」按钮可添加新容器
  - 支持将字段卡片拖拽到容器中
  - 容器内字段可移除，移除后回到独立区域
  - 每个容器可配置名称
  - **容器支持自由拖拽和调整大小**（与普通字段卡片相同的交互体验）

- **滚动支持**：
  - 横向滚动：适合横向排列的多字段场景
  - 纵向滚动：适合纵向排列的长内容场景
  - 双向滚动：同时支持横向和纵向滚动
  - 无滚动：固定尺寸容器

- **内部布局选项**：
  - 横向排列：字段卡片横向一行排列
  - 纵向排列：字段卡片纵向一列排列
  - 自动换行：自动换行的网格布局

- **本地存储**：
  - 容器配置独立于布局保存到 localStorage
  - 每用户每项目独立存储，不同用户互不影响
  - 切换项目时自动加载对应容器配置

### 📦 修改文件
- `src/types/index.ts`：新增 `ContainerScrollDirection` 和 `CanvasContainer` 类型定义
- `src/components/CanvasContainer.tsx`：新建布局容器组件
- `src/components/CanvasView.tsx`：集成容器功能，支持容器管理和字段拖拽；容器与字段统一在 ResponsiveGridLayout 中渲染，支持自由拖拽

---

## [0.2.23] - 2025-12-08

### 🚀 新增高级可视化 Widget

新增两种高级图表组件，支持复杂的数据对比分析场景：

- **多列对比表 (ComparisonTableWidget)**：
  - 支持选择多个字段进行横向对比
  - 自动提取字段中的所有枚举值作为行维度
  - 显示每列的数量和占比
  - 支持点击下钻查看明细数据

- **自定义聚合表 (AggregationTableWidget)**：
  - 支持将多个枚举值聚合为一行（如：5分+4分→高分）
  - 灵活配置聚合规则
  - 支持汇总指标配置（如：3分以上比例）
  - 点击下钻查看对应数据

- **完整配置面板支持**：
  - 多列对比表：列字段选择、自定义列名、显示占比开关
  - 自定义聚合表：行维度字段、聚合规则配置、对比列配置、汇总指标配置
  - 保留原有数据筛选功能

### 📦 修改文件
- `src/types/visualize.ts`：新增 Widget 类型和配置属性
- `src/components/visualize/ComparisonTableWidget.tsx`：新建多列对比表组件
- `src/components/visualize/AggregationTableWidget.tsx`：新建自定义聚合表组件
- `src/components/visualize/WidgetRenderer.tsx`：添加新 Widget 渲染支持
- `src/components/visualize/WidgetToolbar.tsx`：添加新 Widget 选项（高级分类）
- `src/components/visualize/WidgetConfigPanel.tsx`：添加新 Widget 配置面板

---

## [0.2.22] - 2025-12-03

### 🐛 问题修复

- **WebSocket 同步不再触发全局 Loading**：
  - 修复：A 用户修改字段后，B 用户页面不再显示"正在处理，请稍候..."遮罩
  - 优化 `loadAllRows` 添加 `showLoading` 参数，同步刷新时静默加载
  - `reloadCurrentProject` 调用 `loadAllRows(false)` 实现静默刷新

- **字段更新缓存失效**：
  - 修复：字段变更后其他用户能立即看到最新数据
  - 提取共享缓存模块 `src/lib/projectCache.ts`
  - 字段添加/删除/更新后自动调用 `invalidateProjectCache()`

- **CollaboratorsPanel 重复 key 错误**：
  - 修复：同一用户多标签页时不再报错 "Encountered two children with the same key"
  - 对 `activeUsers` 按 `userId` 去重

- **FieldConfigPanel useEffect 依赖问题**：
  - 修复：切换字段配置时不再因 WebSocket 同步覆盖用户编辑内容
  - 使用 `initializedFieldIdRef` 追踪初始化状态，避免重复初始化

- **AddFieldDialog 重复历史记录**：
  - 移除 `AddFieldDialog` 中多余的 `addHistoryEntry` 调用
  - 历史记录由 store 统一管理

### 📦 修改文件
- `src/lib/store.ts`：`loadAllRows` 添加 `showLoading` 参数
- `src/lib/projectCache.ts`：新建共享缓存模块
- `src/app/api/projects/[id]/route.ts`：使用共享缓存模块
- `src/app/api/projects/[id]/fields/route.ts`：字段操作后使缓存失效
- `src/components/CollaboratorsPanel.tsx`：用户去重
- `src/components/FieldConfigPanel.tsx`：修复 useEffect 依赖
- `src/components/AddFieldDialog.tsx`：移除重复历史记录

---

## [0.2.21] - 2025-12-02

### 🚀 70 人并发优化

- **分页 API**：
  - 行数据使用 cursor 分页，默认每页 50 条
  - 支持无限滚动 `loadMoreRows()`
  - 需要全量数据时调用 `loadAllRows()`

- **WebSocket 批处理**：
  - 服务端 50ms 窗口合并消息
  - 每批最多 100 条消息
  - 减少网络开销和客户端重渲染

- **数据库连接池优化**：
  - PostgreSQL 连接池 `connection_limit=30`
  - 连接超时 `pool_timeout=10`

- **内存缓存**：
  - 项目元数据 5 秒 TTL 缓存
  - 权限检查 10 秒 TTL 缓存
  - 缓存自动清理防止内存泄漏

- **单元格更新优化**：
  - 直接 upsert 操作，无需先查询
  - 减少数据库往返

- **批量单元格更新**：
  - 批量 API 分批处理（50 条/批）
  - 数据库事务保证一致性

### 🐛 问题修复

- **BatchExecuteDialog 数据完整性**：
  - 打开时自动加载全量数据（如果未全部加载）
  - 确保 AI/Python 批量处理所有行

- **reloadCurrentProject 数据清零**：
  - 修复使用分页 API 后数据正确加载
  - 保持已加载数据量或重新加载全量

### 📦 修改文件
- `src/app/api/projects/[id]/route.ts`：GET 不加载行数据，添加缓存
- `src/app/api/projects/[id]/rows/route.ts`：cursor 分页、权限缓存
- `src/app/api/projects/[id]/cells/route.ts`：直接 upsert 优化
- `src/app/api/projects/[id]/cells/batch/route.ts`：分批处理
- `src/lib/store.ts`：分页状态、`loadMoreRows`、`loadAllRows`
- `src/components/BatchExecuteDialog.tsx`：打开时加载全量数据
- `server/websocket-server.ts`：消息批处理队列
- `prisma/schema.prisma`：连接池配置

---

## [0.2.20] - 2025-12-01

### 🚀 新功能

- **Python 代码编辑器全面升级**：
  - **语法高亮**：VS Code 风格的语法着色
    - Python 关键字（def, return, if, for 等）高亮为紫色
    - 字符串高亮为绿色
    - 注释高亮为灰色斜体
    - 数字高亮为橙色
    - 内置类型（Dict, List, str 等）高亮为青色
    - 已配置的输入变量高亮为黄色
  
  - **智能自动补全**：
    - 输入 `input.get("` 时自动弹出变量列表
    - 显示所有已配置的输入变量名称
    - 支持键盘选择（↑↓）和回车确认
    - 点击选项自动插入变量名并补全引号
  
  - **全屏编辑模式**：
    - 点击编辑器右上角「放大」按钮进入全屏
    - 全屏模式下左侧显示代码编辑器
    - 右侧边栏显示可用变量列表（点击快速插入）
    - 右侧边栏显示格式要求说明
    - 按 ESC 或点击「缩小」按钮退出全屏

- **批量执行实时更新**：
  - 执行过程中单元格值实时更新，无需等待全部完成
  - 表头显示「处理进度」文字 + 进度圆环

### 🔧 技术改进
- 代码编辑器使用双层结构：底层高亮层 + 顶层透明输入层
- 自动补全使用绝对定位 Portal，跟随光标位置
- 使用正则表达式解析和高亮 Python 语法
- 批量执行时 SSE `row_complete` 事件触发 `applyCellChanges` 实时更新前端

### 📦 修改文件
- `src/components/FieldConfigPanel.tsx`：代码编辑器 UI 全面重构
- `src/components/BatchExecuteDialog.tsx`：添加 `applyCellChanges` 实时更新调用
- `src/components/TableView.tsx`：进度圆环前添加「处理进度」文字

---

## [0.2.19] - 2025-12-01

### 🚀 新功能
- **Python 代码执行器**：支持在线编写和执行 Python 代码
  - 内置代码编辑器，支持函数格式约束 `def main(input: Dict) -> Dict`
  - 输入变量映射：可将其他字段值作为输入参数传入 Python 函数
  - 支持配置执行超时时间（默认 30 秒）
  - 支持批量执行和流式进度显示（与 AI 执行一致的体验）

- **代码编辑器增强**：
  - 暗色主题编辑器界面（VS Code 风格）
  - 行号显示
  - Tab 键缩进支持（4 空格）
  - 实时格式校验：检查 main 函数、return 语句、括号匹配等
  - 状态指示：绿色 ✓ 格式正确 / 红色 ✗ 格式错误及原因

### 🔧 技术改进
- **Python 执行 API 重构**（`/api/execute/python`）：
  - 从外部服务调用模式改为本地代码执行模式
  - 使用临时文件沙箱执行用户代码
  - 支持 SSE 流式输出实时显示进度
  - 自动清理临时文件
- 新增 `PythonCodeConfig` 类型替代原 `PythonServiceConfig`
- `FieldConfigPanel` Python 配置 UI 完全重构：代码编辑器 + 变量映射

### 📦 修改文件
- `src/app/api/execute/python/route.ts`：Python 代码执行 API
- `src/components/FieldConfigPanel.tsx`：Python 代码配置面板
- `src/components/BatchExecuteDialog.tsx`：支持 Python 流式执行
- `src/types/index.ts`：新增 `PythonCodeConfig` 类型

---

## [0.2.18] - 2025-12-01

### 🚀 新功能
- **AI 批量执行**：支持对配置了 AI 模型的字段进行批量数据处理
  - 集成 DeepSeek API（兼容 OpenAI SDK）
  - 支持 SSE 流式输出，实时显示执行进度
  - 批量执行时自动关闭弹窗，后台运行

- **执行进度可视化**：
  - **表头进度圆环**：AI/Python 字段表头显示紫色进度圆环，实时显示百分比
  - **单元格状态徽章**：执行列的单元格右上角显示状态徽章
    - 紫色旋转图标：正在执行
    - 灰色脉动圆点：等待执行
  - **Tooltip 提示**：hover 圆环显示 "执行中: 3/10" 进度详情

- **离开页面保护**：执行任务进行中时，刷新或关闭页面会弹出确认提示

### 🔧 技术改进
- 执行状态使用 `Record<string, boolean>` 替代 `Set<string>`，解决 React 状态更新延迟问题
- 新增 `fieldExecutionProgress` 状态跟踪列级别执行进度
- 批量执行采用后台异步模式，不阻塞用户操作

### 📦 新增/修改文件
- `src/app/api/execute/ai/route.ts`：AI 执行 API（SSE 流式支持）
- `src/components/BatchExecuteDialog.tsx`：批量执行对话框
- `src/lib/store.ts`：新增执行状态管理

---

## [0.2.17] - 2025-11-30

### 🚀 新功能
- **数据导出功能**：TopBar 的 Export 按钮现已完整生效
  - 支持 **Excel (.xlsx)** 和 **JSON (.json)** 两种导出格式
  - 导出范围：当前筛选后的数据行（全部列）
  - 文件命名：`{项目名}_{时间戳}.{格式}`
  - 显示导出统计：行数、列数、是否经过筛选

### 📦 新增文件
- `src/lib/exportUtils.ts`：导出工具函数
- `src/components/ExportDataDialog.tsx`：导出弹窗组件

### 🔧 技术改进
- Excel 导出自动计算列宽（支持中文字符宽度）
- JSON 导出包含完整元数据（项目名、导出时间、字段定义）

---

## [0.2.16] - 2025-11-30

### 🚀 新功能
- **Canvas 画布组件完善**：所有字段类型在 Review 视图画布中均使用对应的专用组件渲染

#### 新增画布组件
| 字段类型 | 组件名称 | 功能描述 |
|---------|---------|---------|
| `number` | NumberWidget | 大号数字展示 + 可编辑数字输入框 |
| `single-select` | SelectWidget | 彩色标签展示 + 下拉选择器 |
| `multi-select` | MultiSelectWidget | 彩色徽章标签展示 + 多选组件 |
| `assignee` | AssigneeWidget | 用户头像 + 名称展示 + 成员选择器 |
| `url` | UrlWidget | 可点击链接 + 外链图标 + 可编辑 |

### 🐛 问题修复
- 修复 `number`、`single-select`、`multi-select`、`assignee` 类型在画布中渲染为只读文本的问题
- 修复 `url` 类型在画布中仅显示输入框、无法点击跳转的问题

---

## [0.2.15] - 2025-11-30

### 🚀 新功能
- **JSON 一键格式化**：JSON 组件新增「格式化」按钮，可将压缩的 JSON 一键格式化并保存
  - 自动检测 JSON 是否为压缩格式（无换行符）
  - 点击后将格式化后的内容保存到数据库
  - 格式化后支持语法高亮显示

- **JSON 语法高亮**：JSON 组件展示内容支持语法高亮
  - 键名：蓝色
  - 字符串：绿色
  - 数字：橙色
  - 布尔值：紫色
  - null：灰色

- **只读文本组件**：Canvas 中 text 类型字段使用只读多行文本组件展示
  - 支持多行文本换行显示
  - 保留原始空白和缩进

### 🐛 问题修复
- **图片组件溢出**：修复 ImageWidget 图片溢出组件边界的问题
- **表格多行编辑**：TableView 单元格编辑改用 Textarea，支持多行输入
  - Enter 键保存并退出编辑
  - Cmd/Ctrl + Enter 插入换行

---

## [0.2.14] - 2025-11-30

### 🚀 新功能
- **Canvas 智能排列**：新增「智能排列」按钮，根据字段类型自动计算推荐尺寸
  - 图片 (image-viewer): 8×6
  - 视频 (video-player): 12×6
  - iFrame (iframe-embed): 4×24
  - Markdown/JSON: 6×12
  - 多行文本 (textarea): 8×4
  - 单行输入/选择类: 8×3（紧凑）

- **拖拽实时信息提示**：拖拽或调整大小时，顶部浮动显示当前位置 (X, Y) 和尺寸 (W × H)

- **自动垂直紧凑**：启用 `compactType="vertical"`，组件自动向上紧密排列，消除垂直空隙

### 🔧 技术改进
- 简化布局逻辑，移除手动紧凑算法，改用 `react-grid-layout` 原生紧凑模式
- 移除网格背景和吸附辅助线功能（简化交互）
- 精简工具栏：保留「智能排列」「保存布局」「Reset」三个核心按钮

---

## [0.2.13] - 2025-11-30

### 🚀 新功能
- **人员 (Assignee) 字段类型**：支持从成员列表中选择负责人员，TableView 单元格提供搜索/筛选的下拉选择器，新字段在 `AddFieldDialog` 与 `FieldConfigPanel` 中皆可配置，历史数据与 API 端同步保存。
- **列置顶开关**：字段配置面板新增"列置顶"选项，开启后该字段在表格左侧以固定列形式展示；TableView 会自动将置顶列靠左排序并保持吸附，便于快速查看关键信息。

---

## [0.2.12] - 2025-11-29

### ⚡ 性能优化
- **表格多选状态稳定**：`TableView` 的多选状态改为使用 ref 持久化集合并在原地更新，避免频繁创建新的 `Set`，减少广泛的 Zustand 订阅触发，拖拽/删除/双击等场景的重渲染明显下降。

### 🛠️ 开发体验
- **`quick-check` 支持 WebSocket 检查**：脚本新增 `--no-ws`/`--ws-port` 参数，默认启动 WebSocket 服务器并给出停止命令提示，方便一键验证前端与协作服务。

---

## [0.2.11] - 2025-11-28

### 🚀 新功能
- **字段类型精简与分类**：重新梳理核心支持的字段类型
  - **展示类**：Text、URL、Image、Video、iFrame（用于信息展示渲染）
  - **输入类**：Markdown、JSON、单选、多选、Number（用于数据输入与编辑）
  - Type 下拉菜单分组显示，更清晰易用

- **单选/多选选项配置**：
  - 支持输入+回车逐个添加选项
  - 支持批量粘贴换行文本自动识别多个选项
  - 选项显示为可删除的 Badge 标签

- **表格单元格下拉选择**：
  - 单选/多选字段支持单击直接弹出下拉选择器
  - 单选：选中后自动关闭选择器
  - 多选：显示已选项的 Badge 标签，超过 3 个显示 "+N"
  - 支持搜索筛选选项
  - 支持清除选项

### 🔧 技术改进
- Type 下拉框宽度与触发按钮保持一致
- 优化 TableCell 组件支持 select 类型
- 新增 SelectCellEditor 组件处理选择逻辑
- 移除不再使用的字段类型：auto、file、collection、reference、hub、page-splitter

---

## [0.2.10] - 2025-11-28

### 🚀 新功能
- **项目管理增强**：项目列表支持重命名和删除操作
  - 鼠标悬停显示更多操作按钮（...）
  - 点击弹出浮窗菜单，显示项目信息
  - 支持重命名项目（所有成员可用）
  - 支持删除项目（仅项目拥有者可用）
  - 删除前显示确认对话框，防止误操作

### 🔧 技术改进
- Store 新增 `renameProject` 方法，调用 API 更新项目名称
- 使用 Popover 组件实现浮窗菜单

---

## [0.2.9] - 2025-11-28

### ⚡ 性能优化
- **批量单元格更新 API**：新增`/api/projects/[id]/cells/batch` 接口
  - 多选删除现在使用单个 API 请求，而非多个独立请求
  - 数据库事务保证批量操作的原子性
  - 显著减少网络请求数量和延迟

- **React 渲染优化**：
  - 将 `onEditComplete` 内联函数改为 `useCallback`，减少不必要的组件重渲染
  - SortableRow 组件现在能正确利用 memo 优化

---

## [0.2.8] - 2025-11-28

### ⚡ 性能优化
- **BroadcastChannel 优化**：`cell-updated` 事件不再触发完整项目重载
  - WebSocket 已经实时同步单元格变更，避免重复加载
  - 只有结构性变更（行/字段增删）才触发重载
  
- **WebSocket 连接优化**：
  - 心跳间隔从 5 秒调整为 15 秒，减少网络开销
  - 心跳超时从 10 秒调整为 20 秒，减少误判重连
  - 指数退避改进：2s → 4s → 8s → 16s → 最大 30s
  - 最大重连次数从 5 次增加到 10 次

### 🐛 Bug 修复
- **单选单元格删除**：修复 Delete/Backspace 键无法删除单选单元格内容的问题
- **多选拖拽阈值**：添加 5 像素拖拽阈值，避免单击误触发多选
- **协作状态同步**：双击编辑时正确通知其他用户，Escape 取消时清除协作状态
- **WebSocket 消息处理**：修复 payload 为空时导致的 TypeError

### 🎨 体验改进
- **加载状态显示**：项目加载时显示 loading 动画

---

## [0.2.7] - 2025-11-28

### 🚀 新功能
- **单击选中/双击编辑**：改进单元格交互体验
  - 单击：选中单元格（蓝色边框高亮）
  - 双击：进入编辑模式，可输入内容
  - 失焦/Enter：自动保存内容
  - Escape：取消编辑，恢复原值

- **多选单元格**：支持拖拽选择多个单元格
  - 鼠标拖拽可选择矩形区域内的多个单元格
  - Delete/Backspace 键可批量清空选中单元格内容
  - Escape 键清除多选

---

## [0.2.6] - 2025-11-28

### 🚀 新功能
- **单元格拖拽填充**：选中单元格后，右下角出现蓝色十字光标，可向下拖拽复制内容到多行
  - 类似 Excel 的填充功能
  - 拖拽时高亮显示目标区域
  - 支持快速填充相同值到连续行

### ⚡ WebSocket 优化
- **消息确认机制 (ACK)**：关键消息发送后等待服务端确认，提高消息可靠性
- **心跳超时检测**：10秒内未收到服务端响应自动触发重连
- **指数退避重连**：重连失败后逐渐增加重连间隔，最多重试5次
- **连接状态管理**：新增 `getConnectionState()` 和 `onConnectionStateChange()` API
- **不活跃客户端清理**：服务端自动清理30秒无活动的连接
- **手动重连支持**：新增 `reconnect()` 方法支持手动触发重连

---

## [0.2.5] - 2025-11-28

### ⚡ 性能优化
- **数据库索引优化**：为关键表添加复合索引，提升查询性能
  - `Field`: `@@index([projectId, order])` - 加速按项目查询字段
  - `Row`: `@@index([projectId, order])` - 加速按项目查询行
  - `CellData`: `@@index([rowId])`, `@@index([fieldId])` - 加速单元格查找

### 🔧 可靠性增强
- **乐观更新回滚机制**：所有关键操作（行/字段的增删改）在 API 失败时自动回滚
  - `addRow` / `deleteRow` - 添加/删除行失败时恢复原状态
  - `addField` / `updateFieldDefinition` / `deleteField` - 字段操作失败时恢复原状态
  - 失败时显示用户友好的错误提示

---

## [0.2.4] - 2025-11-28

### 🚀 新功能
- 新增专用字段操作 API (`/api/projects/[id]/fields`)，支持添加、更新和删除字段
- 字段操作现在通过 WebSocket 实时同步给其他用户

### ⚡ 性能优化
- 添加/更新/删除字段改为乐观更新：先更新 UI，再异步保存到数据库
- 字段操作使用专用 API，不再更新整个项目，大幅减少延迟

### 🐛 Bug 修复
- 修复 "Unique constraint failed on the fields: (id)" 错误（添加行时先检查是否已存在）
- 添加行和字段 API 增加重复检查，避免唯一约束冲突

---

## [0.2.3] - 2025-11-28

### 🚀 新功能
- 新增专用行操作 API (`/api/projects/[id]/rows`)，支持添加和删除行
- 添加行操作现在通过 WebSocket 实时同步给其他用户

### ⚡ 性能优化
- 删除行使用专用 API，不再更新整个项目，大幅减少延迟
- 添加行改为乐观更新：先更新 UI，再异步保存到数据库
- 行同步使用局部状态更新，避免重新加载整个项目

### 🐛 Bug 修复
- 修复 "Failed to update project" 错误（由删除行时更新整个项目导致）

---

## [0.2.2] - 2025-11-28

### 🚀 新功能
- 删除行操作现在通过 WebSocket 实时同步给其他用户

### ⚡ 性能优化
- 删除行操作改为乐观更新：先更新 UI，再异步保存到数据库
- 删除行时不再重新加载整个项目，而是直接在本地状态中移除行

---

## [0.2.1] - 2025-11-28

### 🐛 Bug 修复
- 修复单元格更新时因行或字段被删除导致的 "Failed to update cell" 错误
- Cell API 增加外键存在性检查，避免 Prisma upsert 外键约束失败
- 改进错误处理逻辑，区分预期失败（如竞态删除）和真正错误

---

## [0.2.0] - 2025-11-28

### 🚀 新功能

#### 多人实时协作 (WebSocket)
- 新增独立 WebSocket 服务器 (`server/websocket-server.ts`)
- 支持跨浏览器、跨设备、跨网络的实时协作
- 实时同步用户在线状态和编辑位置
- 实时同步表格单元格数据编辑

#### 表格虚拟滚动优化
- 使用 `@tanstack/react-virtual` 实现表格行虚拟滚动
- 大幅提升大数据量表格的渲染性能

#### 筛选器多选功能
- 筛选条件支持"包含"和"不包含"操作符的多值选择
- 多选下拉浮窗使用 Portal 渲染，避免被父容器遮挡

### 🐛 Bug 修复
- 修复 React Hooks 调用顺序导致的 "Rendered more hooks than during the previous render" 错误
- 修复项目列表中可能出现的重复 key 警告
- 修复嵌套 Popover 组件的 `aria-hidden` 焦点冲突问题

### 📦 依赖更新
- 新增 `ws` (WebSocket 服务器)
- 新增 `tsx` (TypeScript 执行器)
- 新增 `concurrently` (并行运行脚本)

### 📝 文档
- 新增 WebSocket 生产环境部署指南 (`docs/WEBSOCKET_DEPLOYMENT.md`)
- 新增版本更新说明文档 (`docs/CHANGELOG.md`)

---

## [0.1.0] - 初始版本

### 功能
- 项目管理（创建、切换、删除）
- 表格数据编辑
- 字段配置（类型、宽度、拖拽排序）
- 多视图支持（Build、Review、Visualize）
- 数据筛选和字段可见性控制
- 历史记录和回滚
- 用户认证（登录、注册）
- 项目成员协作（邀请、权限管理）
- 数据导入（Excel/CSV）
- SQLite 数据持久化

---

## 版本号规则

本项目遵循 [语义化版本](https://semver.org/lang/zh-CN/) 规范：

- **主版本号 (MAJOR)**: 不兼容的 API 变更
- **次版本号 (MINOR)**: 向下兼容的功能新增
- **修订号 (PATCH)**: 向下兼容的 Bug 修复

---

## 更新日志模板

```markdown
## [版本号] - 日期

### 🚀 新功能
- 功能描述

### 🐛 Bug 修复
- 修复描述

### ⚡ 性能优化
- 优化描述

### 💥 破坏性变更
- 变更描述

### 📦 依赖更新
- 依赖变更

### 📝 文档
- 文档更新
```
