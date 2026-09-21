# 表格与画布审查体验缺口

> 归属：DC_P2_00_DESIGN_BASELINE 验收 E1。截图由 `.doveloop/scripts/capture-review-ux-screenshots.mjs` 在本地运行的应用中截取（2026-09-15T07:43:48Z，commit 012802a，隔离数据库 data_canvas_p2_baseline，视口 1440×900）。截图清单与每张图的说明见 `screenshots/index.json`。

## 1. 为什么以表格和画布为审查界面

二期里人只做两件事：定义规则、审查交付结果。审查不另建队列，直接在现有表格与画布里完成，所以本清单只列出现有界面距离“审查 agent 结果”还缺什么。每个缺口给出现状截图、目标行为、优先级与归属子需求。优先级含义：

- **P0**：没有它就无法审查 agent 结果，05 必须交付。
- **P1**：显著增加人工审查时间，05 应交付。
- **P2**：提升效率，05 可在主流程完成后交付。

截图使用的数据：`human-baseline-extraction` 是人工基线的抽取任务（30 行，图片字段为标签图），`phase2-baseline-300x60` 是工程基线的合成数据集。为展示“修改后没有署名”，截图脚本在抽取项目 EX-001 的品牌字段写入了“山川食品”。截图用 owner 账号截取。

## 2. 缺口清单

### G1 署名与旧值查看

- **现状截图**：`screenshots/03-edited-cell-hover.png`、`screenshots/04-history-drawer.png`、`screenshots/08-cell-context-menu.png`
- **现状**：单元格刚被修改，悬停时只有行高亮，没有写入人、运行、时间或旧值；单元格本身没有任何标记。历史抽屉只列出删除行、删除字段、导入、回滚与找回这类操作，这次单元格修改没有记录。右键菜单只有锁定行与锁定列，并且只对 owner 渲染，`src/components/CellContextMenu.tsx` 对其他角色直接返回子元素。代码层面，`CellData` 不记编辑人，单元格编辑走前端撤销栈，不写历史。
- **目标行为**：agent 写入的单元格显示署名标记；悬停可见 actor、运行 id、写入时间与旧值；人修改后署名更新为人。右键菜单对所有能读项目的角色提供“查看修改记录”。数据来源为 architecture.md 第 5 节的 `CellChange` 与 `CellData.lastActorKind`、`lastActorId`、`lastChangeSetId`。
- **优先级**：P0
- **归属子需求**：DC_P2_05_RULES_AND_REVIEW（F1）；数据模型与写入路径依赖 DC_P2_03_REALTIME_STREAM 的 actor 字段和 DC_P2_04_AGENT_RUNTIME 的 ChangeSet。

### G2 按运行筛选

- **现状截图**：`screenshots/05-filter-popover.png`
- **现状**：筛选面板只能添加按字段取值的条件，没有按写入人、按一次运行或“最近被 agent 修改”筛选的维度。
- **目标行为**：筛选面板增加 actor、运行（ChangeSet）与“最近被 agent 修改”三个维度，可与字段条件组合；筛选结果可一键带入整次撤销。运行列表来自 `dc_list_runs` 对应的 changesets 接口；界面用登录态调用这个接口的方式见 architecture.md 第 8 节。
- **优先级**：P0
- **归属子需求**：DC_P2_05_RULES_AND_REVIEW（F2）；接口依赖 DC_P2_04_AGENT_RUNTIME。

### G3 整次撤销

- **现状截图**：`screenshots/04-history-drawer.png`
- **现状**：历史抽屉对带完整快照的导入提供“回滚”，对删除行与删除字段提供“找回”。两者都把浏览器里的整份项目数据经整项目 PATCH 写回，服务端删除全部行再重建，会连带覆盖之后别人做的修改。工具栏的撤销与重做只作用于本人本页的前端撤销栈，最多 10 步。没有“撤销某一次运行的全部改动”。
- **目标行为**：在运行筛选结果和历史抽屉中提供“撤销这次运行”，按 architecture.md 第 5.2 节的语义逐格恢复单元格与行，之后被人改过或已不存在的单元格记为冲突并跳过，冲突清单可在表格中定位；运行中的字段、看板与锁变更不撤销，界面列出未撤销的变更；撤销结果经实时事件流同步给协作者。历史抽屉的回滚与找回继续保留，与整次撤销并存。
- **优先级**：P0
- **归属子需求**：DC_P2_05_RULES_AND_REVIEW（F2）；撤销接口 `dc_revert_run` 依赖 DC_P2_04_AGENT_RUNTIME，实时同步依赖 DC_P2_03_REALTIME_STREAM。

### G4 单元格内媒体预览

- **现状截图**：`screenshots/01-table-image-field.png`、`screenshots/02-table-markdown-field.png`、`screenshots/09-review-canvas.png`
- **现状**：image、video、iframe 字段在表格里显示为文件地址文本（`MediaCell` 的注释写明“在表格中只显示文本/URL，完整渲染在 CanvasView 中”）；markdown 字段显示原始标记文本；audio 字段同样只显示地址。attachment 字段已经有预览：`src/components/TableViewV2/cells/AttachmentCell.tsx` 的弹层里有图片缩略图和可展开的预览，用的是 `src/components/file-preview/` 下的图片、音频、视频与 PDF 预览组件。缺口在其余媒体类字段。画布里经 API v1 创建的图片字段也只显示地址，见 A2。
- **目标行为**：图片字段显示缩略图，点击放大；音视频字段可内联播放；Markdown 字段显示渲染后的预览。复用现有的 file-preview 组件，预览懒加载，不增加首包体积。审查者在表格里就能对照原图检查抽取值。
- **优先级**：P0
- **归属子需求**：DC_P2_05_RULES_AND_REVIEW（F3）。

### G5 行详情

- **现状截图**：`screenshots/07-row-index.png`、`screenshots/08-cell-context-menu.png`
- **现状**：悬停行号只出现“在此行下方插入新行”按钮；点击行号会切到审阅视图的该行，但表格内没有行详情侧栏，看一行的全部字段需要横向滚动或离开表格。右键菜单只对 owner 渲染，不能作为其他角色的入口。
- **目标行为**：行号或右键菜单打开行详情侧栏，纵向展示该行全部字段、媒体预览与每个字段的署名；侧栏内可直接修正并一键跳转到该行的画布视图。入口对所有能读项目的角色可用。
- **优先级**：P1
- **归属子需求**：DC_P2_05_RULES_AND_REVIEW（F3）。

### G6 列统计

- **现状截图**：`screenshots/06-field-config-panel.png`
- **现状**：列头只有“配置字段”入口，工具字段另有批量执行按钮。配置面板里是字段名称、类型、置顶、填写说明与自动化工具配置；没有分布、空值数、唯一值数等统计。审查者无法快速发现某列被批量写空或取值异常。
- **目标行为**：列头菜单提供列统计：取值分布、空值数、唯一值数，数值列给出最小、最大与分位数；点击分布中的某个取值可直接筛选。统计按需计算并懒加载，复用 `src/lib/aggregation.ts` 的 `computeAggregation` 与 `getUniqueFieldValues`。
- **优先级**：P1
- **归属子需求**：DC_P2_05_RULES_AND_REVIEW（F4）。

### G7 条件格式

- **现状截图**：`screenshots/06-field-config-panel.png`
- **现状**：字段配置中没有条件格式，代码中也不存在条件格式功能。
- **目标行为**：按字段设置条件格式规则，例如空值、不在选项内、与规则不符、由 agent 写入且未被人确认，用背景色或图标标出；规则随项目保存并对协作者一致。
- **优先级**：P2
- **归属子需求**：DC_P2_05_RULES_AND_REVIEW（F4）。

### G8 行拖拽排序

- **现状截图**：`screenshots/07-row-index.png`
- **现状**：行号列没有拖拽手柄；表格只有列头支持拖拽调整列顺序。`src/lib/store.ts` 里有一个没有任何调用方的 `reorderRows`，它经整项目 PATCH 落库，会删除并重建全部行，不能复用。
- **目标行为**：行号列提供拖拽手柄调整行顺序，顺序经 operations 核心的行级操作持久化并实时同步；有筛选时禁用拖拽并提示原因，A4 的排序落地后同样禁用。
- **优先级**：P2
- **归属子需求**：DC_P2_05_RULES_AND_REVIEW（F4）。

### G9 画布中的字段差异与逐字段回退

- **现状截图**：`screenshots/09-review-canvas.png`
- **现状**：审阅画布逐条展示记录，所有字段外观相同，不区分由谁写入，不显示与旧值的差异，也不能逐字段回退。
- **目标行为**：画布中 agent 写入的字段显示署名与差异（旧值与新值对照），每个字段可单独回退为旧值；回退写入一条人的 CellChange。
- **优先级**：P1
- **归属子需求**：DC_P2_05_RULES_AND_REVIEW（F3）。

## 3. 附加发现

以下问题不在 E1 的 8 类必需缺口内，但直接影响审查体验，一并记录。

### A1 同一标签页连续编辑后页面失去响应

- **证据**：`baseline/engineering.md` 的“同页连续编辑稳定性”：同一标签内第 3 次“单击、Enter、输入、Escape”循环后，页面主线程失去响应，CDP 求值与调试器启用都超时；诊断时监听了 JavaScript 对话框事件，没有任何对话框出现。
- **影响**：人工修正 agent 结果需要在一个页面里连续编辑大量单元格，这个缺陷会直接阻断审查主流程。
- **优先级**：P0，必须在 05 之前修复。
- **归属**：目前没有归属的子需求，需要作为独立缺陷立项修复；根因不在 00 范围内定位。修复后由 01 的 e2e-smoke 加入连续编辑用例防止回归。
- **未验证的线索**：`src/app/ClientBody.tsx` 里注册 popstate 与 wheel 监听的 effect 依赖 currentProject，每次单元格编辑都会换一个新的 currentProject 对象，effect 随之重跑，重新注册监听并再调用一次 `window.history.pushState`。它与卡死是否有关没有验证。

### A2 经 API v1 创建的图片字段没有图片组件

- **证据**：`screenshots/09-review-canvas.png`；界面新增字段时 `AddFieldDialog` 与 `FieldConfigPanel` 把 image 类型映射为 `image-viewer` 组件，而 API v1 创建项目时不设置组件类型，数据库默认值是 input，画布因此把图片字段当普通文本渲染。
- **影响**：经 API v1 创建的项目，审查画布默认看不到图片。人工基线的抽取项目就是由导入脚本经 API v1 建立的。二期不提供建项目工具，agent 不会建项目，但 agent 处理的抽取类项目多数经 API 建立并导入。
- **优先级**：P0（画布里看不到原图，就无法在画布审查抽取结果）
- **归属**：DC_P2_02_DATA_LAYER（T3 字段类型内核统一决定组件）；API v1 建项目与 `dc_add_field` 使用同一默认值，在 DC_P2_04_AGENT_RUNTIME 中与工具契约一起校验。

### A3 离开项目页面总是弹出确认

- **证据**：代码确认，未截图。`src/app/ClientBody.tsx` 在打开任何项目时注册 beforeunload 并总是设置 returnValue，不判断是否真有未保存修改；浏览器后退还会触发 `window.confirm`。
- **影响**：审查者在项目、视图之间频繁切换时反复被打断。
- **优先级**：P2
- **归属**：DC_P2_03_REALTIME_STREAM（离线队列与未同步状态由 realtime adapter 提供，确认框只在确有未同步修改时出现）。该文件现在不在 03 的 scope 里，见 architecture.md 第 8 节。

### A4 表格没有排序

- **证据**：代码确认，未截图。`src/components/TableViewV2/index.tsx` 的 defaultColumnOptions 设了 `sortable: false`；`View.sortBy` 列存在，API 原样存取，界面没有读写它。
- **影响**：审查者不能按某列排序来找出异常值或把空值排到一起，只能靠筛选。
- **优先级**：P1
- **归属**：DC_P2_05_RULES_AND_REVIEW。05 现有的验收项没有写到排序，需要在 05 的合同里补上或明确不做；排序状态按 architecture.md 第 3 节放在地址栏参数。

## 4. 与验收的对应

| 缺口 | 05 验收项 | 截图 |
| --- | --- | --- |
| G1 署名与旧值查看 | F1 | 03、04、08 |
| G2 按运行筛选 | F2 | 05 |
| G3 整次撤销 | F2 | 04 |
| G4 单元格内媒体预览 | F3 | 01、02、09 |
| G5 行详情 | F3 | 07、08 |
| G6 列统计 | F4 | 06 |
| G7 条件格式 | F4 | 06 |
| G8 行拖拽排序 | F4 | 07 |
| G9 画布字段差异与逐字段回退 | F3 | 09 |

## 5. 重新截图

```bash
BASE_URL=http://localhost:3100 node .doveloop/scripts/import-human-baseline-task.mjs extraction
BASE_URL=http://localhost:3100 node .doveloop/scripts/capture-review-ux-screenshots.mjs
```

应用须连接隔离数据库启动，并已由 `collect-engineering-baseline.mjs` 建好 300×60 数据集项目。截图脚本每张图使用新标签页，以避开 A1 的失去响应问题。
