# Google 登录：与邮箱密码登录并存

> Status: draft，未批准
> Feature Key: `DC_AUTH_GOOGLE_SIGN_IN`
> 独立需求，不挂在二期总需求下，不依赖 01 至 07
> 来源：2026-09-21 用户提出“登录账号接入 Google 登录，不需要 BUC”，并确认两种登录并存、服务器与用户都能访问 Google

## Problem

1. **注册门槛依赖邮件验证码。** 现在只有邮箱密码一种登录方式，注册必须收一封验证码邮件。验证码存在单个进程的内存里，没有配置 SMTP 时只打印在服务端日志里，多实例部署时注册与重置密码会时好时坏。
2. **数据库里留着内部单点登录的残留。** 迁移 `20260201000000_fix_drift_add_buc` 给 User 表加了五个 BUC 字段、一个索引和 authProvider，但 schema.prisma 里从来没有它们，也没有代码使用。用户已确认不需要 BUC。任何新的 Prisma 迁移都会先撞上这处漂移。
3. **账号表不能表示没有密码的用户。** `User.password` 是非空字段，改密、密码校验等代码都默认每个用户有密码。

## Goal

用户可以用 Google 账号登录 Data Canvas，与现有的邮箱密码登录并存；已验证邮箱相同的账号自动关联，会话、WebSocket 与 API v1 的用法不变。同一次数据库迁移按 ADR-16 清理 BUC 遗留字段。

## Non-Goals

- 不取消邮箱密码登录，不改变它的注册流程。
- 不做 One Tap 自动弹出，不接入其他登录提供方，不按 Google Workspace 域名限制登录。
- 不改变会话的形态：令牌仍然保存在 localStorage，经 Authorization 头发送。把令牌移出 localStorage、增加 CSP 属于另外的安全加固。
- 不修复调研中发现的其他鉴权缺陷，它们已单独登记，见 ACCEPTANCE.md 的评审记录。唯一的例外是与可空密码直接相关的判断。
- 不修改 `.env.example`。项目约定不触碰任何 `.env*` 文件，新增的环境变量写在部署文档里。
- 不改 WebSocket 服务与 `server/` 下的任何代码。

## Deliverables

| # | 产出 | 位置 | 验收项 |
| --- | --- | --- | --- |
| 1 | Google 登录接口：发放 nonce，校验 ID token，创建或关联账号，签发会话 | `src/app/api/auth/google/route.ts`、`src/lib/googleIdToken.ts` | F1、F2、F3、F4、T1 |
| 2 | 登录对话框的 Google 按钮，客户端的登录动作 | `src/components/AuthDialog.tsx`、`src/lib/api.ts`、`src/lib/store.ts` | F1、T3、E1 |
| 3 | 没有密码的账号在密码登录、改密、重置三处的行为 | `src/lib/auth.ts` 与三个现有路由 | F5 |
| 4 | 邮箱比较不区分大小写 | 登录、注册查重、Google 关联 | F6 |
| 5 | 数据库迁移与 schema 对齐 | `prisma/schema.prisma`、`prisma/migrations/` | T2 |
| 6 | 黑盒检查脚本与验证登记 | `scripts/google-signin-check.mjs`、`.doveloop/verifications.json` | T4 |
| 7 | 部署说明：Google 控制台的配置与两个环境变量 | `docs/SAE_DEPLOYMENT.md`、`README.md`、`docs/CHANGELOG.md` | T3 |

## Readiness Checklist

- [x] FRS.json 的 scope.include 列出允许修改的文件，包含本包目录。
- [x] DESIGN.md 覆盖复用分析、方案取舍、数据模型、接口、风险与决策。
- [x] FLOW.md 覆盖用户流程、系统流程与失败路径。
- [x] STATE.md 覆盖需求状态与账号状态。
- [x] ACCEPTANCE.md 逐条列出验收场景，全部为 Pending。
- [x] PROTOTYPE.html 展示登录对话框的变化。
- [ ] 用户批准本需求。批准同时表示同意修改 `prisma/**` 与鉴权代码，这两项按项目宪法需要显式批准。
- [ ] 用户在 Google Cloud 控制台创建 OAuth 客户端，提供客户端 ID。实现与检查脚本不需要它，上线才需要。

## File Navigation

| File | Purpose |
| --- | --- |
| FRS.json | 机器可读的合同，与云端一致 |
| README.md | 问题、目标、非目标、产出清单、就绪检查 |
| DESIGN.md | 复用分析、两种接入方式的取舍、数据模型、接口、风险、决策 |
| FLOW.md | 用户流程、系统流程、失败路径 |
| STATE.md | 需求状态与账号状态 |
| ACCEPTANCE.md | 验收场景、检查脚本覆盖的用例、评审记录 |
| PROTOTYPE.html | 登录对话框的交互原型 |
