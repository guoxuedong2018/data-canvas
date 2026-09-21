# Google 登录：与邮箱密码登录并存 - Design

现状的事实来自 2026-09-21 对鉴权代码的只读调研，文中给出文件与行号。

## Reuse Analysis

| Area | Existing asset | Reuse strategy |
| --- | --- | --- |
| Domain | `generateTokenPair` 与令牌校验，`src/lib/auth.ts:121,131`；登录响应的结构，`src/app/api/auth/login/route.ts:44-53` | Google 登录成功后调用同一个 `generateTokenPair`，返回同样结构的 JSON。WebSocket 与 API v1 只认 userId，所以不用改 |
| API / adapter | 内部路由的风格：成功返回平铺的 JSON，失败返回 `{ error }` 加状态码；限流 `checkRateLimit(request, 'login')`，`src/lib/rateLimit.ts:81` | 新接口沿用同样的风格与 login 限流桶 |
| 依赖 | `jsonwebtoken` 已是依赖；Node 自带的 `crypto.createPublicKey` 可以直接读取 JWK | 用它们校验 Google 的 RS256 签名，不新增任何 npm 包 |
| UI / CLI | `src/components/AuthDialog.tsx`；`tokenManager.setTokens`，`src/lib/api.ts:26-33`；store 里的 `loginUser`，`src/lib/store.ts:601` | 对话框加一个按钮，客户端新增的登录动作与 `loginUser` 同构 |
| Storage | User 表；`authProvider` 列已经在数据库里，默认值 `local`；注册时的黑名单检查与默认头像，`src/app/api/users/route.ts:53-55,86` | 复用这一列与这两段逻辑 |
| Tests / guard | 仓库还没有测试框架，01 才引入 | 写一个零依赖的黑盒检查脚本，做法与 00 的合部署检查相同：起本地服务，用隔离库，逐条断言 |

## Approach

接入 Google 有两种方式：

| | A：Google Identity Services 按钮 | B：服务端授权码流程 |
| --- | --- | --- |
| 过程 | 浏览器加载 Google 的脚本，用户授权后浏览器拿到 ID token，POST 给我们的接口校验 | 跳转到 Google，回调到我们的服务端，用客户端密钥换取令牌 |
| 与现有架构 | 现有登录就是“POST 得到 JSON，令牌存 localStorage”，A 完全同构 | 回调是一次页面跳转，要另外设计把令牌交回单页应用的一次性交接 |
| 需要保管的密钥 | 只有公开的客户端 ID | 客户端密钥 |
| 服务端状态 | 无 | state、PKCE、一次性交接码，多实例下要共享存储 |
| 代价 | Google 的脚本运行在我们的页面里，而令牌就在同一个来源的 localStorage 里 | 路由与状态更多 |

采用 A。Google 的脚本只在打开登录对话框时加载。以后增加 CSP 时，把 `accounts.google.com` 列入白名单。如果不能接受第三方脚本，替代方案是 B。

**nonce 不落库。** `GET /api/auth/google` 生成随机串与过期时间，写入一个 5 分钟有效的 HttpOnly、SameSite=Strict 的 cookie，把它的 HMAC 作为 nonce 返回。Google 会把 nonce 写进 ID token。POST 时服务端用 cookie 重新计算 HMAC 并比对，然后清除 cookie。这样多实例下也成立，而且 ID token 只能由发起请求的那个浏览器使用。

**账号的识别与关联**，在一个事务里完成：

1. 按 `googleSub` 找到账号：直接登录。
2. 找不到时按邮箱找，不区分大小写，并且要求 Google 声明该邮箱已验证：
   - 没有匹配：检查黑名单，创建新账号。
   - 恰好一个：把 `googleSub` 写到这个账号上，登录。本地账号注册时必须通过邮箱验证码，所以按已验证邮箱关联不会被抢注利用。
   - 多于一个，即历史上存在只差大小写的重复账号：拒绝，返回 409。
3. 新账号的邮箱存小写，昵称取 Google 的 name，没有时取邮箱前缀；头像取 picture，没有时用现有的默认头像；没有密码；`authProvider` 为 `google`。

**没有密码的账号。** `verifyPassword` 遇到空密码返回 false，密码登录得到与“邮箱或密码错误”相同的 401，不泄露账号的登录方式。修改密码返回 400 并提示用“忘记密码”设置。重置密码走邮箱验证码，本来就不需要旧密码，设置之后两种方式都可用。

**邮箱不区分大小写。** 密码登录、注册查重与 Google 关联三处都改用不区分大小写的查询。新账号存小写，历史账号不改写。

## Scope

允许修改的文件见 FRS.json，共 18 项。要点：

- 新增 `src/app/api/auth/google/route.ts`、`src/lib/googleIdToken.ts`、`scripts/google-signin-check.mjs` 与一个迁移目录。
- 修改三个现有的鉴权路由、注册路由、`src/lib/auth.ts`、`AuthDialog.tsx`、`api.ts`、`store.ts`。`store.ts` 是 02 要拆分的巨型文件，这里只增加一个与 `loginUser` 同构的动作。
- 不修改 `server/**`、`package.json`、`.env*`、`.github/**`。

`prisma/**` 与鉴权代码按项目宪法需要显式批准，批准本需求即视为批准这两项。

## Data Model Impact

一个手写的迁移，逐句审阅，全部语句可以重复执行：

```sql
ALTER TABLE "User" ALTER COLUMN "password" DROP NOT NULL;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "authProvider" TEXT NOT NULL DEFAULT 'local';
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "googleSub" TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS "User_googleSub_key" ON "User"("googleSub");
DROP INDEX IF EXISTS "User_bucEmpId_key";
ALTER TABLE "User" DROP COLUMN IF EXISTS "bucEmpId", DROP COLUMN IF EXISTS "bucAccountId",
  DROP COLUMN IF EXISTS "bucAccount", DROP COLUMN IF EXISTS "bucNickname", DROP COLUMN IF EXISTS "bucUserType";
```

`schema.prisma` 同步修改：`password String?`，`authProvider String @default("local")`，`googleSub String? @unique`；SharedLayout 增加指向 Project 与 User 的两个关系，带 `onDelete: Cascade`，与数据库里已有的外键一致，所以这部分不产生 SQL。

删除 BUC 字段不可逆。用户已确认不需要，代码里没有任何引用。上线前按常规备份数据库。

迁移之后在隔离库上用 `prisma migrate diff` 确认没有漂移，并确认手写的部分索引 `unique_active_job` 还在。Prisma 看不到部分索引，这一点由检查脚本直接查询 `pg_indexes` 来保证。

没有为 `lower(email)` 建唯一索引。Prisma 无法表示表达式索引，它会成为又一处看不见的漂移；只差大小写的重复账号由运行时的 409 处理。

## API / MCP / CLI Contract

| 接口 | 请求 | 响应 |
| --- | --- | --- |
| `GET /api/auth/google` | 无 | 已配置：`{ enabled: true, clientId, nonce }` 并设置 nonce cookie。未配置 `GOOGLE_CLIENT_ID`：`{ enabled: false }`，前端不显示按钮 |
| `POST /api/auth/google` | `{ credential }`，即 Google 返回的 ID token | 200：与密码登录相同的字段，另加 `isNewUser`。400 缺少 credential；401 校验失败，所有令牌问题同一个提示；403 邮箱在黑名单；409 同一邮箱对应多个账号；429 限流；503 取不到 Google 的公钥 |

ID token 的校验项：RS256 签名，公钥来自 Google 的 JWKS 并按响应头缓存，遇到未知的 kid 重新拉取一次；iss 为 `accounts.google.com` 或 `https://accounts.google.com`；aud 等于 `GOOGLE_CLIENT_ID`；exp 未过期；`email_verified` 为 true；nonce 匹配。

环境变量：

| 变量 | 说明 |
| --- | --- |
| `GOOGLE_CLIENT_ID` | Google Cloud 控制台的 OAuth 客户端 ID。不设置时 Google 登录整体关闭。客户端 ID 由接口下发，所以不需要 `NEXT_PUBLIC_` 变量，也不需要重新构建 |
| `GOOGLE_JWKS_URL` | 只给检查脚本用，只在 `NODE_ENV` 不是 production 时生效 |

验证：

| 验证 ID | 命令 | 映射 |
| --- | --- | --- |
| typecheck | `./node_modules/.bin/tsc --noEmit`，已登记 | T4 |
| google-signin-check | `node scripts/google-signin-check.mjs`，交付前登记 | F2、F3、F4、F5、F6、T1、T2 |

检查脚本在本地生成一对 RSA 密钥，起一个假的 JWKS 服务，以开发模式启动应用并连接隔离库，自己签发各种 ID token 去调用真实的接口。它不访问 Google，不需要真实的客户端 ID。用例清单见 ACCEPTANCE.md。

## Execution Logic

```text
GET  /api/auth/google
  未配置 GOOGLE_CLIENT_ID 则返回 enabled=false
  生成随机串与过期时间，写入 HttpOnly cookie，返回 clientId 与 nonce
浏览器加载 Google 脚本，用 clientId 与 nonce 渲染按钮，用户授权，得到 credential
POST /api/auth/google { credential }
  限流
  校验签名、iss、aud、exp、email_verified、nonce，失败一律 401
  清除 nonce cookie
  事务：按 googleSub 查找，否则按邮箱查找并关联，否则查黑名单后创建
  generateTokenPair，返回与密码登录相同的结构
客户端保存令牌与用户对象，与密码登录之后的路径相同
```

## Risks

| Risk | Level | Mitigation | Verification |
| --- | --- | --- | --- |
| 按邮箱关联导致账号被接管 | 高 | 只接受 Google 声明已验证的邮箱；本地注册必须通过邮箱验证码；关联之后以 sub 识别，不再依赖邮箱 | 检查脚本：未验证邮箱的令牌被拒绝；换邮箱后仍是同一账号 |
| 伪造或重放 ID token | 高 | 校验签名、iss、aud、exp；nonce 绑定浏览器并限时 5 分钟 | 检查脚本逐项构造反例 |
| 删除 BUC 字段丢数据 | 中 | 用户已确认不需要；语句带 IF EXISTS；上线前备份 | 迁移后无漂移 |
| 迁移误伤已有的外键或部分索引 | 中 | 迁移手写并逐句审阅，不用自动生成的 SQL | 检查脚本查询外键与 `unique_active_job` |
| 第三方脚本运行在存放令牌的来源里 | 中 | 只在打开登录对话框时加载；以后的 CSP 把它列入白名单；不能接受时改用方案 B | 人工检查网络请求 |
| 与正在进行的鉴权缺口修复改到同一批文件 | 中 | 等那个修复合并之后再开工，从最新的 main 拉分支 | 云端范围审查 |
| Google 不可达 | 低 | 用户已确认可达；取公钥失败返回 503 并提示改用邮箱密码登录 | 检查脚本：JWKS 不可达时返回 503 |

## Decisions

| Question | Decision | Rationale |
| --- | --- | --- |
| 接入方式 | Google Identity Services 按钮 | 与现有的“POST 得到 JSON”同构，没有回调与交接，不保管客户端密钥 |
| 账号关联的依据 | 先 sub，后已验证邮箱 | sub 稳定；邮箱只用于第一次关联 |
| 身份信息放在哪 | User 表增加 `googleSub`，沿用已有的 `authProvider` | 只有一个提供方，单独建身份表是过度设计；以后接第二个提供方时再拆 |
| 密码字段 | 改为可空 | 写入假密码会留下永久的特例 |
| nonce 的存储 | 无状态，HMAC 加 HttpOnly cookie | 验证码那样的进程内存储在多实例下不成立 |
| 客户端 ID 怎么到前端 | 由接口下发 | 不需要构建期变量，不改 `.env*` |
| 怎么验证 | 黑盒检查脚本加假的 JWKS | 01 之前没有测试框架；HTTP 层的检查以后不需要迁移，01 的端到端测试可以再补界面部分 |
| 与二期的关系 | 独立需求，不挂在总需求下 | 与重构无关；总需求的合同写明由 8 个子需求交付 |
| 调研发现的其他鉴权缺陷 | 不在本需求里修 | 它们是独立的安全问题，已单独登记 |
