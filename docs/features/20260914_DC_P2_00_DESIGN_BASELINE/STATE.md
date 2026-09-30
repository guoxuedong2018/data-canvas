# 设计与基线：目标架构、agent 运行时与验收口径 - State

## State Machine

需求本身的状态由云端记录，本地 FRS.json 里的 status 只是镜像，不手工修改。

```mermaid
stateDiagram-v2
  [*] --> Draft: 2026-09-14 建立
  Draft --> Executing: 2026-09-15 用户批准开工
  Executing --> Reviewing: 2026-09-15 云端范围审查通过
  Reviewing --> Reviewing: 2026-09-19 范围变更获批，按标准包重整
  Reviewing --> Executing: 审阅发现问题，需要返工
  Reviewing --> Delivered: 已提交，两项可信验证与全部验收证据绑定交付 commit，人审批准
  Delivered --> [*]
```

各项产出有自己的状态，和需求状态分开跟踪：

```mermaid
stateDiagram-v2
  state "工程基线" as Eng {
    [*] --> Measured: 2026-09-15 静态一致，性能各 12 个样本
  }
  state "人工基线" as Human {
    [*] --> Blocked: 口径、数据集、评分脚本就绪
    Blocked --> MeasuredHuman: 用户提供计时试验或运营记录
  }
  state "合部署 spike" as Spike {
    [*] --> Passed: 2026-09-15 C1 到 C5 连续两次通过
  }
  state "决策清单" as Adr {
    [*] --> Proposed: 16 条 ADR 已写出
    Proposed --> Decided: 2026-09-20 用户全部按推荐方案批准
  }
  state "云端文档包" as Cloud {
    [*] --> Missing: 云端只有合同
    Missing --> Synced: 整包推送文本文档
  }
```

## State Table

| State | Entry condition | Allowed action | Exit condition |
| --- | --- | --- | --- |
| Draft | 需求建立，合同未批准 | 修改合同与文档 | 用户明确批准 |
| Executing | 用户批准开工 | 只在 scope.include 内产出；记录 trace | 产出齐全，审计与范围审查通过 |
| Reviewing | 云端范围审查通过 | 修正审阅意见；不扩大范围，范围变更需用户批准 | 审阅发现问题则回到 Executing；证据齐全且人审批准则 Delivered |
| Delivered | 交付 commit 上两项验证通过，11 条验收都有绑定该 commit 的通过证据，人审批准 | 回收结果指标，登记后续事件 | 无 |

产出级状态：

| 产出 | 当前状态 | 进入下一状态需要什么 |
| --- | --- | --- |
| 工程基线 | Measured | 产品代码变化后需要在新 commit 上重采，审计会发现基线过期 |
| 人工基线 | Blocked | 用户安排不少于 2 人的计时试验，或提供运营记录 |
| 合部署 spike | Passed | 无；04 在 codeploy-isolation 里扩展检查项 |
| 决策清单 | Decided，2026-09-20 | 无；各子需求补文档包时按已批准的方案写合同 |
| 云端文档包 | 见 ACCEPTANCE.md 评审记录 | 整包推送；云端只收文本 |

## 中断与恢复

- **会话中断。** 2026-09-15 与 09-17 会话两次因用量上限中断。恢复时先清理 3100、3001、3190、9333 等端口上的遗留进程，再从摘要继续。采集与检查脚本都可以重复运行。
- **测量中断。** 采集脚本带看门狗，超时会终止子进程并以非零退出码结束，不写出半成品。
- **spike 中断。** 检查脚本在 finally 里拆除 compose 环境与卷；加 `--keep` 时保留现场供排查。
- **范围变更。** 处于 Reviewing 时不自行扩大范围。2026-09-19 的目录重整先取得了用户批准，再更新云端合同，然后才移动文件。
