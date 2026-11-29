# Data Canvas — Agent Engineering Constitution

本文件是本仓库跨 AI 研发工具（Claude Code、Antigravity、Codex、GitHub Copilot 等）的**唯一权威工程与产品宪法**（融合 BuilderHarness 核心方法论与本仓确定性门禁）。文档与实际代码冲突时，以当前源码与自动化门禁为准。

## 1. 架构分层与唯一真源（Single Sources of Truth）

- **界面与三大视图（`src/app/**`、`src/components/**`、`src/hooks/**`）**：Next.js 16 (App Router) + React 19。包含 `TableViewV2`（高密度数据网格）、`CanvasView`（单记录审阅画布）、`VisualizeView`（聚合看板）。
- **字段类型注册表（`src/entities/field-types/**`）**：16 种标准字段类型的唯一真源（元数据、空值、`normalize` 归一化、表格单元格/编辑器与画布组件映射）。
- **单源契约层（`src/lib/contracts/**`、`src/lib/openapi/**`）**：基于 Zod 4 同源定义内部接口、API v1、OpenAPI 文档、MSW 测试处理器及内置 Agent 工具 Schema。
- **唯一数据写入核心（`src/lib/operations/**`）**：**`CellData` 的唯一合法写入者**。统一承载服务端鉴权（`authorize.ts`）、持久锁校验（`projectLock.ts`）、乐观锁 `version` 递增、`project.updatedAt` 缓存失效与事务后事件发布（`publish.ts`）。
- **唯一前端实时门面（`src/lib/realtimeClient.ts`、`src/hooks/useProjectRealtimeSync.ts`）**：统一封装协作连接生命周期与房间事件订阅，UI 组件与服务端推送彻底解耦。
- **实时服务与计算沙箱（`server/**`）**：`server/collaboration-server.ts` 承载独立/单端口双模实时协议；`server/python-executor/**` 提供隔离的 Python 计算沙箱。
- **持久化与跨需求决策（`prisma/**`、`docs/DECISIONS.md`）**：PostgreSQL 16 + Prisma 6（Schema 变更必须生成 `prisma/migrations/**`，严禁 `prisma db push`）；跨需求长期架构与体验共识统一沉淀在 `docs/DECISIONS.md`。

## 2. 改动红线与人机权责边界

### 六条改动红线（须先说明理由与替代方案，获用户明确同意后方可实施）
1. **Prisma 数据模型与迁移**（`prisma/schema.prisma`、`prisma/migrations/**`）
2. **认证、会话与授权模型**（`src/lib/auth.ts`、`src/lib/operations/authorize.ts`、`server/websocket-auth.ts`）
3. **WebSocket / SSE 实时协议结构**
4. **新增、移除或升级第三方依赖**（`package.json` 依赖表、`package-lock.json`）
5. **生产部署与容器编排配置**（`docker-compose*.yml`、`APP-META/**`、`.github/workflows/**`）
6. **严禁提交任何密钥、令牌或生产凭据。**

### 人机权责分工
- **人类（User）拍板**：双向产品取舍、M/L 规格确认、需求范围扩张、触及红线或破坏性变更。
- **Agent 职责**：动手前检索仓库证据（`npm run context -- "<任务>"`）、敢于用代码坐标挑战伪前提、以最小增量落地实现、诚实汇报验证状态。
- **确定性门禁（Gates）裁决**：拦截越界、退步与交互缺陷；严禁人为调高 `scripts/gates/baselines/*.json` 基线或静默吞掉错误。

## 3. 八条产品与工作台设计法则（8 小时专业工作台标准）

1. **做减法与骨架复用**：`新界面 = 现有工作台骨架 + 最小增量（Delta）`，优先复用 `src/components/ui/**` 与三大视图容器，不轻易拆新页面或造新概念。
2. **先定数据真源，再画交互**：消费同一事实的多视图（如表格、画布、Agent 预览）必须共享同一持久化模型与 `operations` 契约，不在前端维护平行影子真源。
3. **主路径极简，低频下沉**：看表、改格、筛选、审阅、AI 协同保持顺畅直达；低频配置、导入向导与异常恢复收进二级 Popover、抽屉或设置面板。
4. **视线连续与任务落位**：需要对照主表数据的操作（清洗预览、字段配置、Agent 协同）落在右侧抽屉或内联浮层，绝不跳路由打断筛选与滚动位置。
5. **耐看视觉秩序**：遵循 Surface `0→3` 底色温差阶梯、**同一视线深度单一闭合边框**（严禁框套框）、单屏单一主强调色、一切数值/行号/计数强制等宽 `tabular-nums`，工作台禁用 `transition-all`。
6. **四道硬性交互护栏**（由 `ui-quality` 门禁守护）：
   - 文本输入/编辑器 `Enter` 处理必加中文输入法保护：`if (e.nativeEvent.isComposing || e.keyCode === 229) return;`
   - 流式输出（Agent/日志）用户上翻阅读时严禁强制滚底抢夺视线
   - 纯图标按钮必配 `aria-label`；禁用原生阻塞 `alert`/`confirm`/`prompt`
   - Radix `SelectItem` 严禁传空字符串 `value=""`
7. **异步状态机与零数据丢失**：按 `<100ms`（直出）/ `100ms–1s`（局部态）/ `1–10s`（阶段骨架）/ `>10s`（进度+取消）分级反馈；报错说清原因与重试路径，**完整保留用户已填草稿**。
8. **被纠偏后的四步校准**：收到用户纠正时，先对齐“上一版隐含假设 → 用户真实诉求 → 需修正的前提 → 全局联动调整”，跨模块共识同步记入 `docs/DECISIONS.md`。

## 4. 架构铁律与按需加载六技能矩阵

- **编码硬边界**（`arch-boundaries` 基线为 `0`，新增即挂）：UI 组件严禁直接导入 `collaborationManager`、严禁 `new WebSocket` / `new EventSource`、严禁 `setInterval`；`src/lib/operations/**` 之外严禁写 `CellData`；统一使用 `@/` 别名与 `node:` 内置模块协议；禁止新增 `any`、非空断言与未使用变量/导入；新文件不超过 `600` 行。
- **正交六技能路由表**（真实文件同步维护于 `.claude/skills/` 与 `.agents/skills/`，修改后执行 `npm run skills:sync`）：

| 触发场景 | 必读技能路径 | 核心职责 |
| --- | --- | --- |
| 接新需求、方案取舍、S/M/L 分级、被用户纠偏 | `.claude/skills/builderharness-review/SKILL.md` | 证据检索、五条需求准则、M/L 四步设计依据推导 |
| 编写或更新 `docs/features/YYYYMMDD_KEY/` 规格包 | `.claude/skills/dc-spec-author/SKILL.md` | 置顶开放决策、四类原子规则句、自包含五件套 |
| 设计与修改前端界面、表单、编辑器、流式面板 | `.claude/skills/dc-ui-craft/SKILL.md` | 8 小时工作台视觉秩序、四道交互护栏、异步状态机 |
| 新增或修改服务端写入、导入导出、权限与持久锁 | `.claude/skills/dc-data-mutation/SKILL.md` | `contracts` + `operations` 四步法、乐观锁与广播 |
| 扩展 16 种字段类型、单元格编辑器或看板图表 | `.claude/skills/dc-field-and-widget/SKILL.md` | `field-types` 注册表真源、表格/画布/看板联动 |
| 排查缺陷、代码自审、跑门禁与交付前验收 | `.claude/skills/dc-quality-audit/SKILL.md` | Fail-to-Pass 验证、六维 UI 走查、诚实门禁汇报 |

## 5. 前沿模型执行协议与完成前强制门禁

1. **先取证后动手**：开始任务先运行 `npm run context -- "<任务>"` 并批量并行读取命中的源文件与 `docs/DECISIONS.md`，不凭训练记忆猜测仓库现状。
2. **分级设计先行**：**S 级**直接落地并过门禁；**M / L 级**先从 `docs/templates/` 复制模板至 `docs/features/YYYYMMDD_KEY/` 完成规格包，用户确认后再编码（历史 `FRS.json` 仅作静态归档，不再维护）。
3. **完成前强制自检（零例外，受 `verify-before-stop.mjs` 守护）**：
   - 日常开发必跑快检：`npm run check`（依次执行 `typecheck`、`base-hygiene`、`biome-ratchet`、`size-ratchet`、`arch-boundaries`、`ui-quality`、`unit-tests`）。
   - 涉及构建、路由、视觉或接口契约改动：`npm run gates`（完整 13 项门禁，见 `docs/TESTING.md`；可用 `--only` / `--skip` 调试，CI 以 `npm run gates -- --ci` 为准）。
   - 修复存量问题后执行对应门禁 `--update` 单向收紧基线。
4. **中文透明交付**：默认使用中文沟通；回复中列出修改文件、核心原因，并严格按**已通过 / 失败 / 已跳过 / 未运行**四分法如实报告门禁结果；代码通过向 `main` 发起 PR 合并。
