# <功能名称> — 技术设计与规格（Design & Spec）

## 1. 现有资产复用分析（Reuse Analysis）

| 领域 | 现有模块 / 文件 | 复用与扩展方式（严禁重复造轮子） |
| :--- | :--- | :--- |
| 契约校验 | `src/lib/contracts/**` | |
| 唯一写入核心 | `src/lib/operations/**` | |
| 字段注册表 | `src/entities/field-types/**` | |
| 实时与状态 | `src/lib/realtimeClient.ts` / `server/collaboration-server.ts` | |
| UI 基础组件 | `src/components/ui/**` | |

## 2. 模块边界与架构红线

- 明确各层职责与依赖方向；列出严禁越界的调用（必要时同步增补 `scripts/gates/arch-boundaries.mjs` 规则）。
- 若触及红线（Prisma 迁移、认证授权、WS 协议、第三方依赖、部署配置），在此单独列出变更理由与回滚方案。

## 3. 业务规格（只写前端源码看不到的逻辑 · 规则体）

> **写法铁律（源自 BuilderHarness `prd-author`）**：
> - 判据：只看组件 JSX 源码就能知道的布局/文案细节不复述；只写数据范围、计算口径、状态流转、校验约束、版本与下游副作用、角色权限。
> - 句式：`对象 + 条件 + 结果（+ 作用范围）`，一条一句可独立验收；用 `【动作】` 标按钮、`「元素」` 标字段/状态、`==重点==` 仅标研发极易误改的唯一护栏（一屏不超过 2 处）。空的分类整段省略。

### 3.1 `<功能模块 / 页面区域>`（来源：`online-hardened` | `online-page-new` | `new`）

- **显示条件（`display`）**：
  - 
- **交互与写入（`interaction`）**：
  - 
- **取值与计算口径（`value`）**：
  - 
- **角色与锁权限（`permission`）**：
  - 

## 4. 接口契约与数据模型草案

```ts
// 贴入关键 Zod Schema、API 请求/响应体或待审批的 Prisma 模型草案
```

## 5. 关键设计取舍（Decisions）

| 编号 | 决策点 | 选择方案 | 备选方案与放弃原因 | 代价 | 重新评估条件 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| D1 | | | | | |
