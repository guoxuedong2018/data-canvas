# Google 登录：与邮箱密码登录并存 - State

## State Machine

需求的状态由云端记录，本地 FRS.json 里的 status 只是镜像。

```mermaid
stateDiagram-v2
  [*] --> Draft: 2026-09-21 起草
  Draft --> Ready: 用户批准，同时批准修改 prisma 与鉴权代码
  Ready --> Executing: 鉴权缺口修复已合并，从最新的 main 拉分支
  Executing --> Reviewing: typecheck 与 google-signin-check 通过，云端范围审查通过
  Reviewing --> Executing: 人审或真实账号验收发现问题
  Reviewing --> Delivered: 证据绑定交付 commit，用户人审批准
  Delivered --> [*]
```

账号的登录方式有三种状态：

```mermaid
stateDiagram-v2
  [*] --> LocalOnly: 邮箱密码注册
  [*] --> GoogleOnly: 首次用 Google 登录，邮箱未注册
  LocalOnly --> Linked: 用同一个已验证邮箱的 Google 账号登录
  GoogleOnly --> Linked: 经忘记密码流程设置密码
  Linked --> Linked: 两种方式登录的都是这个账号
```

## State Table

| State | Entry condition | Allowed action | Exit condition |
| --- | --- | --- | --- |
| Draft | 需求起草 | 修改合同与文档 | 用户明确批准 |
| Ready | 用户批准 | 等待前置的鉴权修复合并 | 开工 |
| Executing | 在 scope 内实现 | 迁移、接口、界面、检查脚本 | 两项验证通过，范围审查通过 |
| Reviewing | 实现完成 | 修正审阅意见，真实账号验收 | 发现问题回到 Executing；证据齐全且人审批准则 Delivered |
| Delivered | 交付 commit 上验证通过，11 条验收都有证据 | 上线配置由用户完成 | 无 |

账号状态：

| 状态 | password | googleSub | authProvider | 密码登录 | Google 登录 |
| --- | --- | --- | --- | --- | --- |
| LocalOnly | 有 | 空 | local | 可以 | 首次使用时关联，变为 Linked |
| GoogleOnly | 空 | 有 | google | 401，与密码错误相同 | 可以 |
| Linked | 有 | 有 | 保持创建时的值 | 可以 | 可以 |

`authProvider` 记录账号是怎么创建的，不随关联改变。判断能不能用某种方式登录，看的是 password 与 googleSub 是否有值。

## 中断与恢复

- 迁移的每条语句都可以重复执行，中途失败后重跑即可。
- nonce 没有服务端状态，服务重启不影响正在进行的登录，最多让用户重新点一次按钮。
- 公钥缓存在进程内存里，重启后重新拉取。
