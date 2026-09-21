# 领域工具目录

> 归属：DC_P2_00_DESIGN_BASELINE · 验收项 F7
> 结构化数据：tool-catalog.json。基于 main@012802a 的 68 个 API 路由静态盘点。

命名：dsh 插件内注册为 dc_ 前缀的 snake_case 名称；经 MCP 暴露时为 mcp__datacanvas__<name>。

## 总览

| 项 | 数量 |
| --- | --- |
| 工具 | 23 |
| 可直接复用现有接口 | 2 |
| 现有接口需扩展 | 5 |
| 需要带作用域令牌的接口变体 | 11 |
| 需要新增接口 | 5 |

可直接复用指路由与 schema 不改，只经 FC2 的统一令牌校验。需扩展指现有的 API v1 接口要增加参数、输出字段或改写实现。

## 工具清单

| 工具 | 说明 | 输入 schema | 输出 schema | 后端接口 | 作用域 | 审批 | 批量 | 幂等 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `dc_list_projects` | 列出令牌可访问的项目。 | 新增：limit 与 cursor 分页参数；可选 status 筛选沿用 API v1 列表查询 | 现有 `ProjectListItemSchema`（src/lib/openapi/schemas/project.ts） | GET /api/v1/projects，需扩展：现有接口不分页，增加 limit、cursor 与 nextCursor | project:read | 不询问 | 否 | n/a，只读 |
| `dc_get_project` | 读取项目元数据、字段定义（含选项、填写说明与按钮绑定的工作流）、工作流列表与统计；不含成员邮箱。 | 新增：projectId | 现有 `ProjectSchema`（src/lib/openapi/schemas/project.ts），需扩展，见补充约定 | GET /api/v1/projects/{id}，需扩展：现有输出的字段只有 id、name、type、order，成员含邮箱 | project:read | 不询问 | 否 | n/a，只读 |
| `dc_profile_project` | 返回每个字段的类型、基数、空值率、数值分布、取值分布与前缀模式，只含统计摘要。 | 新增：projectId、字段子集、采样上限 | 新增：字段画像数组 | GET /api/v1/projects/{id}/profile，新增 | project:read | 不询问 | 否 | n/a，只读 |
| `dc_query_rows` | 按筛选、排序、字段子集分页读取行。 | 现有 `DataQuerySchema`（src/lib/openapi/schemas/data.ts），需扩展：增加 limit 与 cursor，服务端按令牌的 maxRowsPerCall 截断 | 现有 `DataResponseSchema`（src/lib/openapi/schemas/data.ts），需扩展：增加 nextCursor | GET /api/v1/projects/{id}/data，需扩展：现有接口一次返回全部过滤结果，不分页 | project:read | 不询问 | 是 | n/a，只读 |
| `dc_export_rows` | 以 CSV、JSON、JSONL 或 XLSX 导出行。 | 现有 `ExportQuerySchema`（src/lib/openapi/schemas/data.ts） | 新增：文件句柄，大文件以后台任务返回 | GET /api/v1/projects/{id}/data/export，现有 | project:read | 总是询问：导出为文件需要审批 | 是 | n/a，只读 |
| `dc_read_attachment` | 读取某个单元格引用的、由 Data Canvas 存储的图片、文本、音频或视频；图片以 dsh 图片附件返回，音视频返回转写与关键帧。单元格里的外部 URL 只作为文本返回，服务端不发起请求。 | 新增：projectId、rowId、fieldId；可选序号，缺省读取该单元格的全部附件，单次最多 20 个，超出时用序号分次读取 | 新增：图片附件、文本、或转写加关键帧；外部 URL 原样作为文本 | GET /api/v1/projects/{id}/cells/{rowId}/{fieldId}/content，新增 | files:read | 不询问 | 否 | n/a，只读；派生物按文件哈希缓存 |
| `dc_list_runs` | 列出项目的运行记录与变更集，可按 actor 与时间筛选。 | 新增：projectId、actorKind、时间范围 | 新增：ChangeSet 列表，含 runId、ruleId、ruleVersion 与 status，见 architecture.md 第 5 节 | GET /api/v1/projects/{id}/changesets，新增 | project:read | 不询问 | 否 | n/a，只读 |
| `dc_update_cells` | 批量写入单元格，每项携带期望版本号，版本不符的项返回冲突而不覆盖。 | 新增：updates：rowId、fieldId、value、expectedVersion、opId | 新增：逐项结果：applied、conflict（版本不符）、rejected（角色、持久锁或他人的临时锁），以及 changeSetId | PATCH /api/projects/{id}/cells/batch，需带令牌的变体 | project:write | 条件询问：单次超过 500 个单元格，或覆盖超过 100 个非空单元格时询问 | 是 | 每项 opId；整次调用 Idempotency-Key |
| `dc_add_rows` | 追加行，可同时写入初始值。 | 新增：rows：单元格值映射；afterRowId | 新增：新行 id 与 changeSetId | POST /api/projects/{id}/rows，需带令牌的变体；现有接口一次只加一行 | project:write | 条件询问：单次超过 1000 行时询问 | 是 | Idempotency-Key |
| `dc_delete_rows` | 删除指定行，删除前保存整行快照以便撤销。 | 新增：rowIds | 新增：删除数量与 changeSetId | DELETE /api/projects/{id}/rows，需带令牌的变体；现有接口一次只删一行 | project:write | 总是询问 | 是 | 按 rowId 天然幂等 |
| `dc_import_data` | 以追加、按键更新或替换方式导入 CSV、XLSX 或 JSON。 | 新增：multipart：file、mode、keyFields、createFields；复用现有导入路由的表单约定，工具默认传 createFields=false | 现有 `ImportResponseSchema`（src/lib/openapi/schemas/data.ts），需扩展：增加 changeSetId | POST /api/v1/projects/{id}/data/import，需扩展：必须改为经 operations 核心写入与发布 | project:write；replace 与 createFields 还需要 schema:write | 条件询问：mode 为 replace 或 createFields 为 true 时总是询问；upsert 或超过 5000 行时询问 | 是 | Idempotency-Key 必填（现有行为） |
| `dc_add_field` | 增加字段。 | 新增：name、type（取值复用 FieldTypeSchema）、componentType（缺省时由字段类型推出）、config（options、description 等）；字段 id 由服务端生成 | 新增：新字段 id | POST /api/projects/{id}/fields，需带令牌的变体；现有接口要求客户端传 fieldId | schema:write | 不询问 | 否 | Idempotency-Key |
| `dc_update_field` | 修改字段名称、类型或配置。 | 新增：fieldId 与变更；类型取值复用 FieldTypeSchema | 新增：更新后的字段 | PATCH /api/projects/{id}/fields，需带令牌的变体；现有 PUT 是字段重排序 | schema:write | 条件询问：修改字段类型时总是询问 | 否 | 按目标状态天然幂等 |
| `dc_delete_field` | 删除字段及其全部单元格。 | 新增：fieldId | 新增：删除结果 | DELETE /api/projects/{id}/fields，需带令牌的变体 | schema:write | 总是询问 | 否 | 按 fieldId 天然幂等 |
| `dc_revert_run` | 撤销一次运行的单元格与行变更；之后被改过或已不存在的单元格记为冲突并跳过。运行中的字段、看板与锁变更不撤销，结果标为部分撤销并列出未撤销的变更。 | 新增：changeSetId | 新增：恢复数量、冲突清单、未撤销的变更清单、新的 changeSetId | POST /api/v1/projects/{id}/changesets/{changeSetId}/revert，新增 | project:write | 总是询问 | 是 | 按 changeSetId 天然幂等 |
| `dc_run_workflow` | 对指定行运行工作流，作为 dsh 后台任务跟踪进度。 | 新增：workflowId、buttonFieldId、rowIds；单次最多 1000 行（现有上限） | 新增：batchId 与后台任务句柄 | POST /api/projects/{id}/workflows/{wfId}/batch-execute-row，需带令牌的变体 | workflow:run、project:write | 条件询问：单次超过 200 行时询问 | 是 | Idempotency-Key |
| `dc_get_workflow_batches` | 查询工作流批次状态。 | 新增：projectId、batchId | 新增：批次与作业状态 | GET /api/projects/{id}/workflow-batches，需带令牌的变体 | workflow:read | 不询问 | 否 | n/a，只读 |
| `dc_cancel_workflow_batch` | 取消工作流批次。 | 新增：workflowId、batchId | 新增：取消结果 | POST /api/projects/{id}/workflows/{wfId}/batch-cancel，需带令牌的变体 | workflow:run | 不询问 | 否 | 按 batchId 天然幂等 |
| `dc_set_locks` | 为一段行或字段设置或释放持久锁，用于圈定 agent 的作业范围。与现状一致，只有项目 owner 与管理员可用。 | 新增：lockType、targetIds、reason、release | 新增：锁记录 | POST /api/projects/{id}/locks/batch，需带令牌的变体；释放对应现有的 DELETE | project:write，另需 owner 或管理员角色 | 总是询问 | 是 | 按目标天然幂等 |
| `dc_get_visualize` | 读取看板配置。 | 新增：projectId | 现有 `VisualizeConfigSchema`（src/lib/openapi/schemas/visualize.ts），需扩展：增加版本令牌 | GET /api/v1/projects/{id}/visualize，需扩展 | visualize:read | 不询问 | 否 | n/a，只读 |
| `dc_get_widget_data` | 读取已保存 widget 的聚合数据；现有接口覆盖 8 种 widget 中的 5 种。 | 现有 `WidgetDataQuerySchema`（src/lib/openapi/schemas/visualize.ts） | 现有 `WidgetDataSchema`（src/lib/openapi/schemas/visualize.ts） | GET /api/v1/projects/{id}/visualize/data，现有；只支持 kpi、bar、line、pie、table，其余三种返回 UNSUPPORTED_WIDGET_TYPE | visualize:read | 不询问 | 否 | n/a，只读 |
| `dc_evaluate_widget` | 对未保存的 widget 配置做服务端试算，返回数据与信息量指标。 | 新增：WidgetConfig 或 Vega-Lite 规范加数据查询；配置结构复用 WidgetSchema | 新增：数据与分组数、方差、空值率 | POST /api/v1/projects/{id}/visualize/evaluate，新增 | visualize:read | 不询问 | 是 | n/a，无副作用 |
| `dc_save_dashboard` | 写入看板配置；默认新建 Tab，不覆盖已有 Tab。 | 新增：按 Tab 的写入结构：tabId 或新 Tab 名称、widgets、layout，以及 expectedVersion 版本令牌；不复用只读的 VisualizeConfigSchema | 新增：保存后的配置版本 | PUT /api/projects/{id}/visualize，需带令牌的变体；现有 PUT 整份覆盖，没有版本，也不发事件 | visualize:write | 条件询问：覆盖或删除已有 Tab 时询问 | 否 | Idempotency-Key |

### 补充约定

| 工具 | 约定 |
| --- | --- |
| `dc_get_project` | 字段增加 componentType 与 config 中的 options、description、buttonConfig（workflowId 与输入输出映射），并返回项目的工作流列表（id、名称、状态），agent 由此找到可运行的工作流、选项取值与填写说明。作用域令牌调用时成员只返回 userId、名称与角色。 |
| `dc_add_field` | componentType 的默认值来自 02 的字段类型内核，与界面现有的映射一致；API v1 建项目使用同一默认值，review-ux-gaps.md 的 A2 由此消除。 |
| `dc_import_data` | 现有实现直接用 Prisma 写行并自行发事件。扩展后一次导入是一个 ChangeSet。replace 会按表头删除字段，createFields 会新建字段，所以这两种情况要审批并要求 schema:write。 |
| `dc_get_visualize` 与 `dc_save_dashboard` | 读取返回版本令牌，写入带回 expectedVersion，令牌不符时拒绝。令牌的形式由 06 决定。写入发布看板自己的事件 visualize.changed，不使用表格视图的 view-updated。 |
| 全部写入工具 | 同一次 dsh 运行的写入归入同一个 ChangeSet，机制见 architecture.md 第 8 节。写入前由 operations 核心校验角色、持久锁与临时锁。发布的事件名见 tool-catalog.json 的 emits 与 architecture.md 第 4.1 节。 |

### 二期不提供的工具

- 建项目：按最小权限处理，项目由人在界面或经 API v1 建立。
- 提交任意 Python 代码：Python 执行器只经 `dc_run_workflow` 与现有的 Python 字段到达。

## 作用域与令牌

| 作用域 | 含义 |
| --- | --- |
| project:read | 读取项目元数据、字段、行与单元格、运行记录 |
| project:write | 写入单元格、增加与删除行、导入数据、撤销运行、设置协作锁；设置锁另需项目 owner 或管理员角色 |
| schema:write | 增加、修改、删除字段等结构变更 |
| files:read | 经服务端校验读取项目内由 Data Canvas 存储的附件与媒体的内容或派生物 |
| workflow:read | 查询工作流批次状态 |
| workflow:run | 触发与取消工作流批次；触发还需要 project:write，因为工作流会把结果写入单元格 |
| visualize:read | 读取看板配置、试算与取数 |
| visualize:write | 写入看板配置 |
| rules:read | 读取项目规则，供远程 skill provider 使用 |

令牌包含以下声明：

- userId：代表哪个用户操作
- projectIds：可访问的项目子集
- scopes：本目录的作用域列表
- maxRowsPerCall 与 maxCellsPerCall：单次调用上限，由服务端强制；读取超出时截断并返回 nextCursor，写入超出时拒绝
- expiresAt：过期时间

生效权限：令牌作用域与用户在该项目中的角色取交集；viewer 即使持有 project:write 也不能写入。现状下单个单元格的 PATCH 没有做到这一点，见 FC10。

现状：ApiKey 只有用户、是否启用、过期时间与单次导入行数上限，没有任何作用域或项目限制。

## 审批策略

dsh tools/pre-execute 策略，结果为 ask 时由 dsh 审批界面向用户确认；审批应答缺失时一律拒绝。阈值为提案值，在 04 实施时按人工基线与实测确认。

## 非结构化读取

| 类别 | 类型 | 处理 |
| --- | --- | --- |
| image | image/png、image/jpeg、image/webp、image/gif | 以 dsh 图片附件交给模型，受 dsh 图片像素预算约束 |
| image-convertible | image/bmp、image/tiff、image/heic | 服务端转换为 PNG 后按图片处理；是否支持由 04 决定 |
| text | text/plain、text/markdown、text/csv、application/json | 以文本返回，超过上限截断并标注 truncated |
| audio | audio/mpeg、audio/wav、audio/mp4 | 服务端转写，返回带时间戳的文本 |
| video | video/mp4、video/webm、video/quicktime | 服务端转写并抽取关键帧，关键帧以图片附件返回 |
| rejected | image/svg+xml、text/html、application/pdf、其他 | 二期返回明确的不支持错误；SVG 与 HTML 可能含脚本，不做渲染 |

限制：

| 项 | 上限 |
| --- | --- |
| 上传文件 | 200 MB，沿用现有上传接口 |
| 单张图片交给模型 | 10 MB |
| 文本 | 200000 字符 |
| 音视频时长 | 30 分钟 |
| 关键帧 | 每 10 秒一帧，最多 12 帧 |
| 单个单元格单次返回的附件数 | 20 |

上传上限沿用现有 200MB，其余为提案值，由 04 确认。

外部地址：只读取由 Data Canvas 存储的文件，即单元格值里的 `/api/files/<key>` 或附件条目的 key。外部 URL 作为文本返回，服务端从不发起请求。

令牌校验顺序：

1. 令牌有效且未过期
2. 令牌包含 files:read
3. 目标项目在令牌的 projectIds 中
4. 用户在该项目的角色不低于 viewer
5. 行与字段属于该项目，且该单元格的值引用的是由 Data Canvas 存储的文件；文件归属以单元格引用为准，不以存储 key 的前缀为准
6. 通过后才读取文件并生成派生物

不外泄原则：

- 不向 agent 返回可直接访问的文件地址
- 文件内容只发送给用户在 dsh 中配置的模型供应商
- 每次读取写入审计记录，包含 actor、运行 id 与文件 key 的哈希
- 派生物缓存按项目隔离，不跨项目复用
- 画像与试算等聚合工具只返回统计摘要；dc_query_rows 与 dc_read_attachment 这类行级工具按设计返回原始值，范围限于令牌的项目范围与单次行数上限；导出为文件需要审批

## 盘点发现

FC8 至 FC12 是移交的产品缺陷，00 不修复；其中 FC8 与 FC9 是 03 的前置条件，见 architecture.md 第 7 节。

| 编号 | 严重度 | 问题 | 说明 | 位置 |
| --- | --- | --- | --- | --- |
| FC1 | high | 文件读取无鉴权 | /api/files/{...key} 不校验身份与项目权限，响应允许公共缓存一年。key 由日期、毫秒时间戳与 6 位 Math.random 串组成，难以枚举，但 URL 会出现在单元格值、导出文件与分享中，被移出项目的成员仍可永久读取。已单独标记为修复任务；dc_read_attachment 不依赖这些 URL。 | src/app/api/files/[...key]/route.ts、src/lib/storage/localDiskDriver.ts |
| FC2 | high | API key 没有作用域 | ApiKey 按用户全权生效，没有项目或读写限制。04 扩展为作用域令牌。 | prisma/schema.prisma model ApiKey、src/lib/openapi/withOpenApiRoute.ts |
| FC3 | medium | 内部写接口只支持会话鉴权且无校验 | 单元格、行、字段、锁、看板的写接口只接受登录态，请求体没有 Zod 校验，单元格写入不带版本号与 opId，CellData.version 从不递增。agent 需要带作用域令牌、版本检查、幂等与署名的变体。 | src/app/api/projects/[id]/cells/batch/route.ts 等 |
| FC4 | medium | 幂等覆盖不足 | 68 个路由中只有 API v1 的建项目、加成员、导入 3 个写接口支持 Idempotency-Key。 | src/app/api/v1/** |
| FC5 | low | 建项目不自动加入调用者 | API v1 建项目要求 owners 为已注册邮箱数组，持有 key 的用户不会被自动加入。二期不提供建项目工具，这一行为只影响直接使用 API v1 的调用方。 | src/lib/openapi/schemas/project.ts、src/lib/openapi/services/project.service.ts |
| FC6 | medium | 历史接口没有 actor 类型，也不记录单元格编辑 | 历史接口只在登录态下可用，记录删除行、删除字段、导入、回滚与找回，以及经 API v1 的项目状态变更，每个项目只留最近 100 条，不记录单元格编辑。二期与 ChangeSet 并存：历史抽屉继续承载快照的回滚与找回，ChangeSet 负责署名与整次撤销，见 architecture.md 第 5.2 节。 | src/app/api/projects/[id]/history/route.ts、src/lib/store.ts |
| FC7 | low | 开源版残留内部表述 | 建项目服务注释仍写着“千机建档的 BUC 工号”，迁移历史里还有 BUC 字段，与 ADR-16 和开源就绪相关。 | src/lib/openapi/services/project.service.ts、prisma/migrations |
| FC8 | high | SSE 接口不校验身份与成员关系 | 事件流接口优先取查询参数里的 userId，不验证令牌，也不校验项目成员关系。知道项目 id 的人都能订阅该项目的事件，其中工作流发出的 cells-batch-updated 带单元格值。03 的前置条件。 | src/app/api/projects/[id]/events/route.ts |
| FC9 | high | WebSocket 的 join 不校验项目成员关系 | join 只校验令牌里的 userId 与载荷一致，不校验用户是否属于该项目；服务端原样转发客户端发来的 cell-update、row-update 与 project-update，不校验发送者的编辑权限。03 的前置条件。 | server/websocket-server.ts |
| FC10 | high | 单个单元格的 PATCH 不校验编辑角色与归属 | 该接口用 checkProjectAccess 而没有用 checkEditPermission，viewer 也能写入；rowId 与 fieldId 没有限定在当前项目内，批量接口有这两项校验。operations 核心接管单元格写入时消除。 | src/app/api/projects/[id]/cells/route.ts、src/app/api/projects/[id]/cells/batch/route.ts |
| FC11 | medium | 上传接口不校验 projectId 前缀的成员关系 | 任何已登录用户都可以用任意 projectId 作为存储前缀上传文件，存储 key 的前缀因此不能当作文件归属的依据。随 FC1 的修复任务处理。 | src/app/api/upload/route.ts、src/lib/storage/localDiskDriver.ts |
| FC12 | high | 锁不在服务端生效 | 持久锁只有 owner 与管理员能建，只由浏览器里的 canEditCell 判断，没有任何写接口读取 CellLock 表；临时锁存在 WebSocket 进程内存里，HTTP 写入看不到。经 HTTP 的写入，包括 agent、工作流与导入，现在不受任何锁约束。由 operations 核心解决，见 architecture.md 第 5.2 节。 | src/app/api/projects/[id]/locks/batch/route.ts、src/lib/store.ts、server/websocket-server.ts |
| FC13 | medium | API v1 的查询不分页 | 项目列表与数据查询一次返回全部结果，数据查询的接口说明写明 Phase 1 不分页。300 行 60 列的项目一次调用就把 18000 个单元格放进 agent 的上下文，maxRowsPerCall 也无从强制。 | src/lib/openapi/schemas/data.ts、src/app/api/v1/projects/[id]/data/route.ts、src/lib/openapi/services/project.service.ts |
