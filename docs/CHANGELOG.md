# 版本更新说明 (CHANGELOG)

本文档记录项目的所有重要更新和变更。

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
