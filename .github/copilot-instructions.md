# Data Canvas - AI Coding Instructions

## 项目定位
多人实时协作数据管理平台。三视图：**TableView**（表格编辑）、**CanvasView**（详情页）、**VisualizeView**（数据看板）。

## 技术栈

| 层级 | 技术 | 核心文件 |
|------|------|----------|
| 前端框架 | Next.js 15 (App Router) | `src/app/**` |
| 状态管理 | Zustand | `src/lib/store.ts` |
| 数据层 | Prisma + PostgreSQL | `prisma/schema.prisma` |
| 实时协作 | WebSocket (3001) | `server/websocket-server.ts` |
| API 层 | Next.js API Routes | `src/app/api/**` |
| 协作逻辑 | CollaborationManager | `src/lib/collaborationManager.ts` |

## 架构快照
- 基于 `src/app` 目录的 **Next.js 15 App Router** 项目；`src/app/api/**` 路径下的 API 路由，通过 `src/lib/prisma.ts` 中的工具函数调用 `prisma/schema.prisma` 定义的 Prisma 数据模型。
- 客户端状态存储在 `src/lib/store.ts`（基于 Zustand 实现），并由 `src/lib/api.ts` 中的请求工具函数进行数据注水；协作相关的副作用逻辑（如在线状态、单元格锁定）集中管理在 `src/lib/collaborationManager.ts`。
- 界面包含三大核心视图：`TableView.tsx`（构建模式下的表格网格 + 字段编辑器）、`CanvasView.tsx`（记录详情页）和 `VisualizeView.tsx`（仪表盘组件，具体实现位于 `components/visualize/**`）。
- 实时更新通过 `server/websocket-server.ts` 实现；浏览器端通过 `src/lib/serverEvents.ts`/`uiBus.ts` 建立 WebSocket 连接。新增事件时需同步更新服务端与客户端的事件定义，避免出现无感知的运行错误。

## 领域设计模式
- 字段由 `src/types/index.ts` 中的 `FieldDefinition`/`FieldType` 接口描述；新增字段通常需要修改以下模块：字段添加弹窗（AddFieldDialog）、字段配置面板（FieldConfigPanel）、表格视图渲染器，以及过滤逻辑（`FilterPopover.tsx`、`lib/filterRules.ts`）。
- 表格数据行采用通用字典类型（`DataRow`），许多组件都会通过 `String(...)` 方法对值进行强制类型转换——请遵循此设计模式，确保筛选、导出和小组件功能的一致性。
- 筛选功能依赖 `src/types/visualize.ts` 中定义的 `WidgetFilter` 协议；需保证筛选运算符与 `src/lib/filterRules.ts` 中 `getFilterInputType` 方法的逻辑保持一致。
- 优先复用 `src/components/ui/**` 目录下的设计系统组件（基于 shadcn + Radix 构建）。使用下拉选择器（Select）时，禁止输出空字符串值——可参考 `FilterPopover.tsx` 中已实现的**标记值兜底方案**。
- 可视化小组件通过 `components/visualize/WidgetRenderer.tsx` 进行组合封装；每个小组件需独立实现对应的配置面板（`WidgetConfigPanel`）和渲染组件。

## 后端与数据访问
- 使用 `src/lib/prisma.ts` 中封装的 Prisma 客户端；API 路由通常会导入强类型的关联查询/返回参数（可参考 `src/app/api/projects/route.ts` 的实现），以保证服务端与客户端的类型一致。
- 修改数据库模型后，必须执行 `npx prisma migrate dev` 生成迁移文件，并执行 `npx prisma generate` 更新 Prisma 客户端代码。迁移文件需统一存放于 `prisma/migrations/**` 目录。
- WebSocket 消息体结构需与 `src/lib/serverEvents.ts` 中定义的 `ServerEvent` 类型保持一致；扩展事件时需同步更新服务端和客户端的枚举定义。

## 关键命令

```bash
npm run dev:all    # 启动完整服务（Next.js + WebSocket）
npm run check      # 必须：TypeScript + Lint + 服务检查
npx prisma db push # 数据库 Schema 同步
```

## 必须遵守

### 代码约束
- ✅ 使用 `@/` 路径别名（`src` 外绝对路径会运行异常）
- ✅ API 调用通过 `src/lib/api.ts` 封装（禁止直接 `fetch`）
- ✅ 状态修改通过 `useAppStore()` actions
- ✅ 修改前必读文件内容，多处修改一次完成
- ✅ 数据类型转换统一用 `String(value)`

### 数据库操作
- ✅ Prisma 变更后执行：`npx prisma migrate dev` + `npx prisma generate`
- ✅ 复杂查询用 `include` 预加载关联数据
- ✅ 迁移文件存放 `prisma/migrations/**`

### 协作同步
- ✅ WebSocket 事件定义必须同步 `server/websocket-server.ts` + `src/lib/serverEvents.ts`
- ✅ 数据变更需同时更新 store 并广播事件
- ✅ 使用 `collaborationManager` 管理在线状态

### 组件规范
- ✅ 复用 `src/components/ui/**` 设计系统组件（shadcn + Radix）
- ✅ Select 组件禁止输出空字符串（参考 `FilterPopover.tsx` 标记值兜底）
- ✅ TableView 遵循 `useMemo`/`useVirtualizer` 避免重渲染
- ✅ 新增字段需同步：`AddFieldDialog` + `FieldConfigPanel` + `FilterPopover.tsx` + `lib/filterRules.ts`

## 禁止行为

- ❌ 破坏三视图任一现有功能
- ❌ 使用 `any` 类型（除非明确无法避免）
- ❌ 重复搜索/读取已有上下文
- ❌ 从 `src` 目录外导入（会运行异常）
- ❌ 修改 Schema 不生成迁移文件

## 开发流程

### 迭代习惯
1. **理解需求** → 明确修改点、影响范围、潜在风险，必要时可以反驳用户提出更优的解决方案。（注意，这是完全经过用户允许的做法！）
2. **设计方案** → 复杂任务用 `todo_write` 管理。判断用户所提出需求的复杂度，较复杂实现或涉及多个模块修改，必须要先设计技术方案再动手编码。技术方案在实现过程中，一定要遵循极致的用户体验和代码简洁优雅的原则。如无必要，勿增实体或冗余代码。
3. **实现代码** → 持续自检：类型安全、协作兼容、三视图完整
4. **验证质量** → 运行 `npm run check`，确保无编译/类型/Lint 错误
5. **更新文档** → 重要迭代写入 `docs/CHANGELOG.md`

### 质量检查（完成前必做）
- [ ] 通过 `npm run check`（TypeScript + Lint + 服务连通）
- [ ] 无新增 `any` 类型
- [ ] 协作功能多窗口验证
- [ ] 数据库变更有迁移文件

## 特殊场景

### 字段扩展流程
新增字段类型需同步修改：
1. `src/types/index.ts` - 类型定义
2. `AddFieldDialog.tsx` - 添加入口
3. `FieldConfigPanel.tsx` - 配置面板
4. `TableView.tsx` - 表格渲染
5. `FilterPopover.tsx` + `lib/filterRules.ts` - 过滤逻辑

### 可视化 Widget 开发
1. 在 `src/types/visualize.ts` 定义类型
2. 实现 `components/visualize/Widget{Type}.tsx` 渲染组件
3. 实现 `WidgetConfigPanel` 配置面板
4. 在 `WidgetRenderer.tsx` 注册组件

### 调试快速定位
- 数据库异常 → `npx prisma studio` 查看数据
- WebSocket 异常 → 检查 3001 端口，查看 `npm run dev:ws` 日志
- 状态异常 → React DevTools 查看 Zustand store

## 输出要求
- 默认使用中文沟通
- 改动说明：修改文件 + 原因 + 验证命令
- 复杂任务先设计方案，征得确认再实施