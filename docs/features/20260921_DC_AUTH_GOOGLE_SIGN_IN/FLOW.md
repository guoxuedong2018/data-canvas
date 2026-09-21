# Google 登录：与邮箱密码登录并存 - Flow

## Builder Flow

```mermaid
flowchart TD
  A[用户审阅本包与原型] --> B{批准?}
  B -- 否 --> A
  B -- 是 --> C[等鉴权缺口修复合并，从最新的 main 拉分支]
  C --> D[写迁移与 schema，隔离库上确认无漂移]
  D --> E[实现接口、令牌校验与账号关联]
  E --> F[实现对话框按钮与客户端动作]
  F --> G[写检查脚本并登记 google-signin-check]
  G --> H[typecheck 与检查脚本在交付 commit 上通过]
  H --> I[用户在 Google 控制台建客户端，本地用真实账号走一遍 F1 与 E1]
  I --> J[云端范围审查，用户人审，delivered]
```

用户要做的事有三件：批准需求，在 Google Cloud 控制台创建 OAuth 客户端并把站点地址加入“已获授权的 JavaScript 来源”，上线前用真实的 Google 账号验收一次。

## System Flow

```mermaid
sequenceDiagram
  participant U as 用户
  participant B as 浏览器
  participant A as Data Canvas 接口
  participant G as Google
  U->>B: 打开登录对话框
  B->>A: GET /api/auth/google
  A-->>B: clientId、nonce，并设置 HttpOnly 的 nonce cookie
  B->>G: 加载 Google 脚本，渲染按钮
  U->>G: 点击按钮，选择账号并授权
  G-->>B: credential，即带 nonce 的 ID token
  B->>A: POST /api/auth/google
  A->>G: 取公钥，有缓存时跳过
  A->>A: 校验签名、iss、aud、exp、email_verified、nonce
  A->>A: 事务：按 sub 查找，按邮箱关联，或创建账号
  A-->>B: 用户对象、accessToken、refreshToken
  B->>B: 保存令牌，进入应用，之后与密码登录完全相同
```

## Failure Paths

| Failure | Visible behavior | Recovery |
| --- | --- | --- |
| 没有配置 `GOOGLE_CLIENT_ID` | 对话框不显示 Google 按钮 | 配置后重启服务 |
| Google 的脚本加载失败 | 按钮的位置显示“无法连接 Google，请使用邮箱密码登录” | 重试，或用邮箱密码登录 |
| 用户关闭授权窗口 | 对话框保持原样，没有错误提示 | 再点一次按钮 |
| ID token 校验失败，含过期、aud 不符、nonce 不符 | “Google 登录校验失败，请重试” | 重新打开对话框会拿到新的 nonce |
| Google 账号的邮箱未验证 | 同上，服务端记录原因 | 用户先在 Google 验证邮箱 |
| 邮箱在注册黑名单里 | “该邮箱无法注册” | 联系管理员 |
| 同一邮箱对应多个只差大小写的历史账号 | “该邮箱对应多个账号，请联系管理员合并” | 管理员处理重复账号 |
| 服务端取不到 Google 的公钥 | “暂时无法连接 Google，请稍后重试或使用邮箱密码登录” | 自动重试一次；恢复后缓存公钥 |
| 触发限流 | 与密码登录相同的 429 提示 | 等待后重试 |
| 没有密码的账号用密码登录 | “邮箱或密码错误”，与其他失败相同 | 用 Google 登录，或经“忘记密码”设置密码 |
| 没有密码的账号修改密码 | “当前账号没有设置密码，请通过忘记密码来设置” | 走重置流程 |
