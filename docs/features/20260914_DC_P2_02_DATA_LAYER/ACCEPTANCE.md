# 数据层与领域内核 - Acceptance

## Baseline

| 项 | 值 |
| --- | --- |
| 现状调研 | 2026-09-24，commit `1949886`，PR #5 未合并 |
| 开工的基线 | 01 delivered 之后的 main，开工时记录 |
| 交付 commit | 还没有。2026-09-24 批准后为 ready，等 01 delivered |
| 数据库 | 门禁用 `data_canvas_e2e`；不触碰开发库 `data_canvas` |

2026-09-24 调研的数字，交付时对照：

| 项 | 现状 |
| --- | --- |
| `src/lib/store.ts` | 2978 行 |
| 使用 store 的文件 | 61 个，其中 28 处不带 selector |
| 服务端直接写 CellData 的位置 | 24 处，15 个文件 |
| 行数据副本 | 3 份：store、TableViewV2 本地行、乐观更新表 |
| 内部路由里使用 Zod 的 | 0 条 |
| `CellData.version` 被递增或比较的位置 | 0 处 |
| 字段类型分支 | 表格列 25 个、画布 28 个、分享页 12 个，另有十余个组件各自解析 |

全部验收目前都是 Pending。

## Functional Acceptance

| ID | 场景 | 期待结果 | 实际结果 | 证据 |
| --- | --- | --- | --- | --- |
| F1 | 在交付 commit 上跑 01 的冒烟与视觉回归 | 全部通过；行为变化只有 DESIGN.md“修正的缺陷”表与 D1 的权限变化，并写进 CHANGELOG | Pending | e2e-smoke、visual-regression |
| F2 | 单测：连续编辑 10 次再撤销 10 次、重做 10 次；让写入失败；对每种角色与锁状态判断能否编辑 | 值序列与旧实现一致；失败时缓存回到原值；权限判断与 D1 矩阵一致 | Pending | unit-tests |
| F3 | 用 MSW 返回不符合契约的响应，分别打开 Build、Review、Visualize 与历史抽屉 | 只有出错的 feature 显示错误与重试按钮，其他部分可用，页面不白屏 | Pending | unit-tests |
| F4 | 两个用户基于同一版本改同一格；再用不带期望版本的方式写入 | 第二个写入收到 409、当前值与最后写入者，界面按 D3 提示；不带期望版本的写入成功且 version 加一 | Pending | api-contract、e2e-smoke |
| F5 | 给一行加 metadata、为一行排一个工作流任务，然后做一次替换式导入与一次历史回滚，其中这两行内容不变 | 这两行的 id、metadata、工作流任务都在，未变化的单元格 version 不变，变化的加一；`PATCH /api/projects/[id]` 带行或字段时返回 400 | Pending | api-contract |

## Technical Acceptance

| ID | 场景 | 期待结果 | 实际结果 | 证据 |
| --- | --- | --- | --- | --- |
| T1 | 查看仓库与门禁 | `store.ts` 与 `optimisticUpdateManager.ts` 不存在；每个切片不超过 400 行；兼容层与旧导出为 0；行数与边界基线已下调 | Pending | typecheck、size-ratchet、arch-boundaries、biome-ratchet |
| T2 | 在组件里整库订阅、直接 fetch、引用核心 | 分层边界门禁分别报错；TableViewV2 没有本地行副本 | Pending | arch-boundaries |
| T3 | 注册表单测；在代码里搜索字段类型的 switch | 16 种类型每种能力都有用例；表格、画布、分享页、筛选、聚合、导出里没有自己的类型分支 | Pending | unit-tests |
| T4 | api-contract：对 D1 矩阵的每一格、持久锁、行插入与事件载荷分别发请求 | 允许的成功、不允许的 403 或 423；行序始终是整数；事件带 actorId、opId、version；作者不因自己的事件重载 | Pending | api-contract |
| T5 | api-contract：用非成员账号与其他项目的行 id 写 metadata；向每条内部写入路由发非法输入 | 403 或 404，数据不变；非法输入返回 400 与字段路径 | Pending | api-contract |

| 验证 ID | 命令 | 映射 | 当前状态 |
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

## Experience Acceptance

| ID | 场景 | 期待结果 | 实际结果 | 证据 |
| --- | --- | --- | --- | --- |
| E1 | 在 300×60 项目里编辑一格，用 React Profiler 统计提交的组件；跑性能项目 | 提交只涉及所在行与列；三项 p95 不超过 01 基线的 1.25 倍 | Pending | perf-baseline 与 Profiler 记录 |

## Review Notes

- **合同相对 2026-09-14 草稿的变化。** goal 改写为两句：ADR-2 已定为 TanStack Query；按 00 架构评审，operations 核心与整项目 PATCH 的替换归 02。验收从 7 条变为 11 条：新增 F4 版本冲突、F5 导入与回滚不再删除重建、T4 核心与事件、T5 内部路由契约与 metadata 越权；T3 的字段类型从“20 种”更正为 16 种（另外 4 个是别名，只在规范化时映射）。验证新增 api-contract，biome-ratchet 映射到 T1（CLI 拒绝没有映射的验证）。scope 加入服务端路由、核心、契约、切片、API v1 服务与本包目录。
- **与 PR #5 的关系。** PR #5 改了 `cells/route.ts`、`events/route.ts`、`api.ts`、`auth.ts`、`collaborationManager.ts` 与两个页面；02 在 01 之后开工，届时 PR #5 已经合并。
- **已知但不在 02 修的问题。** B1、B2 见 01；离线回放不带期望版本，03 处理；ChangeSet 落库，04 处理。
- **metadata 越权写入。** 这是一个现在就存在的安全缺陷，02 的核心会从结构上消除它。PR #5 的会话已把它列为单独的后续任务；如果想更早修，可以先按那个任务做一个只加校验的小改动。
- **批准。** 2026-09-24 用户回复“全部按建议”：批准本需求、D1 权限矩阵、D2 导出改由服务端生成、D3 冲突界面与新增依赖 `@tanstack/react-query`。D1 带来一处用户可见变化：editor 在界面上可以增删行，交付时写进 CHANGELOG。
- **云端同步。** 合同在 2026-09-24 重写并转为 ready；文档与 01 一样在交付时推送最终版本。
- **阶段 A 完成（2026-09-30）。** 提交 1b3fcc2 至 f2cc7f8：契约、核心、路由变薄、AI 与 Python 与 API v1 改调核心、服务端导出。13 项门禁在最后一个提交上全部通过，其中 api-contract 39 条（已登记为门禁，排在 e2e-smoke 之后）。实施时的设计调整都写在 DESIGN 的 Decisions 里，标注“2026-09-30 实施时”：行重排不提供、字段配置修改为 editor、删除行与字段受持久锁约束、冲突响应不含写入者、导出改为 POST、API v1 替换按 D1 只给 owner、工作流与项目复制的单元格写入暂留在核心之外（arch-boundaries 新规则记入基线）。留给阶段 C：客户端按契约解析响应（查询层）、界面按 D1 开放 editor 的增删行入口、opId 回声抑制后单元格事件不再区分是否带值。
