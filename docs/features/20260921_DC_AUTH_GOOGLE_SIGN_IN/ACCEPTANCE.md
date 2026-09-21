# Google 登录：与邮箱密码登录并存 - Acceptance

## Baseline

| 项 | 值 |
| --- | --- |
| 调研所在的 commit | `012802a20f7c76427a43d26e0a350e5e9b7c721c`，2026-09-21 只读调研 |
| 开工的基线 | 鉴权缺口修复合并之后的 main，开工时记录 |
| 交付 commit | 还没有，需求是 draft |
| 数据库 | 只用隔离库 `data_canvas_p2_baseline`，不触碰开发库 |
| 外部依赖 | 检查脚本不访问 Google。真实账号的验收需要用户提供 OAuth 客户端 ID |

全部验收目前都是 Pending。

## Functional Acceptance

| ID | 场景 | 期待结果 | 实际结果 | 证据 |
| --- | --- | --- | --- | --- |
| F1 | 配置真实的客户端 ID，在登录与注册两种模式下点击“使用 Google 登录”并完成授权；随后打开一个项目并编辑单元格 | 登录成功；实时协作与 API 调用正常，说明令牌与密码登录的等价 | Pending | 人工验收：截图与操作记录 |
| F2 | 用一个未注册邮箱的 ID token 调用接口；再用黑名单里的邮箱调用一次 | 第一次创建账号，authProvider 为 google，password 为空，昵称与头像来自令牌；第二次返回 403，不创建账号 | Pending | google-signin-check |
| F3 | 先用邮箱密码注册 `Mixed@Case.com`，再用邮箱为 `mixed@case.com` 的 ID token 登录；另造两个只差大小写的账号后再登录 | 第一种情况关联到已有账号，用户 id 不变，之后两种方式都登录到它；第二种情况返回 409 | Pending | google-signin-check |
| F4 | 同一个 sub，换一个邮箱再登录 | 登录到同一个账号，不新建 | Pending | google-signin-check |
| F5 | 对 Google 创建的账号做三件事：密码登录，修改密码，经验证码重置密码后再用密码登录 | 依次得到 401 且提示与密码错误相同，400 且提示走忘记密码，重置成功后密码登录成功 | Pending | google-signin-check |
| F6 | 用与注册时大小写不同的邮箱做密码登录；用只差大小写的邮箱重复注册 | 登录成功；重复注册被拒绝 | Pending | google-signin-check |

## Experience Acceptance

| ID | 场景 | 期待结果 | 实际结果 | 证据 |
| --- | --- | --- | --- | --- |
| E1 | 关闭授权窗口；断网后打开对话框；用一个过期的令牌 | 分别是：无错误提示可重试；显示无法连接 Google 并提示用邮箱密码；显示校验失败可重试。邮箱密码登录始终可用 | Pending | 人工验收：截图 |

## Technical Acceptance

| ID | 场景 | 期待结果 | 实际结果 | 证据 |
| --- | --- | --- | --- | --- |
| T1 | 逐项构造坏的令牌：签名不对、iss 不对、aud 不对、已过期、email_verified 为 false、nonce 不符、没有 nonce cookie、cookie 已过期；连续请求触发限流；在 production 模式下设置 `GOOGLE_JWKS_URL` | 每一项都返回 401，用户表没有变化；限流返回 429；production 模式下覆盖不生效 | Pending | google-signin-check；production 一项为代码检查 |
| T2 | 在隔离库上执行迁移，再执行一次 | 两次都成功；password 可空，googleSub 唯一，五个 buc 字段与索引不存在，SharedLayout 的两个外键还在，`unique_active_job` 还在，`prisma migrate diff` 无漂移 | Pending | google-signin-check |
| T3 | 比较 package.json 与 lockfile；不打开登录对话框时查看网络请求；不配置客户端 ID 时打开对话框 | 依赖没有变化；没有对 Google 的请求；按钮不显示 | Pending | 代码检查与人工验收 |
| T4 | 在交付 commit 上运行两项可信验证 | 都通过 | Pending | `doveloop verify` 的证据 |

| 验证 ID | 命令 | 映射 | 当前状态 |
| --- | --- | --- | --- |
| typecheck | `./node_modules/.bin/tsc --noEmit` | T4 | 已登记 |
| google-signin-check | `node scripts/google-signin-check.mjs` | F2、F3、F4、F5、F6、T1、T2 | 还没有登记，交付前由本需求登记 |

F1、E1 与 T3 是人工验收项，不映射脚本。01 交付之后，界面部分可以由端到端测试补上。

## Review Notes

- **批准范围。** 本需求修改 `prisma/**` 与鉴权代码，按项目宪法需要显式批准，批准需求即视为批准这两项。
- **与并行工作的关系。** 2026-09-20 起有一个独立会话在修复 SSE、WebSocket 与单格写入的鉴权缺口，它会改到鉴权相关的文件。本需求等它合并之后再开工。
- **调研中发现、不在本需求范围内的鉴权缺陷**，已单独登记为加固任务：
  - `verifyPassword` 对不是 bcrypt 格式的存量密码做明文比较，`src/lib/auth.ts:59-64`；`prisma/init-data.sql` 里的测试账号就是明文。
  - 界面上的退出登录不清除 localStorage 里的令牌，也不调用注销接口，`src/lib/store.ts:626-634`；令牌在 24 小时与 7 天内仍然有效。
  - 两个 WebSocket 服务在没有配置 `JWT_SECRET` 时静默退回开发密钥，没有生产保护，`server/websocket-server.ts:15`、`server/custom-server.ts:25`。
  - 令牌黑名单、限流与邮箱验证码都在单个进程的内存里，多实例下不成立；黑名单超过一万条会整体清空。
  - 登录与注册按原样比较邮箱，重置密码却转小写。本需求只统一登录、注册查重与 Google 关联三处。
- **关于 `.env.example`。** 项目约定不触碰 `.env*` 文件，所以新增的环境变量写在 `docs/SAE_DEPLOYMENT.md` 与 README 里。调研还发现 `JWT_SECRET` 本身也没有写进 `.env.example`，建议用户自己补上。
- **云端同步。** 2026-09-21 推送 6 份：README.md、DESIGN.md、FLOW.md、STATE.md、ACCEPTANCE.md、PROTOTYPE.html。
