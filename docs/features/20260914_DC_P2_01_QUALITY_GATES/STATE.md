# 底座与门禁：测试安全网、CI、棘轮、React 19 与代码切分 - State

## State Machine

需求的状态由云端记录，本地 FRS.json 里的 status 只是镜像。

```mermaid
stateDiagram-v2
  [*] --> Draft: 2026-09-14 起草，2026-09-21 按评审结论与现状调研重写
  Draft --> Ready: 2026-09-23 用户批准需求与 README 里列出的事项
  Ready --> Executing: 00 已 delivered，PR #5 已合并，从最新的 main 拉分支
  Executing --> Reviewing: 12 项验证在交付 commit 上通过，CI 连续 5 次通过，云端范围审查通过
  Reviewing --> Executing: 人审发现问题
  Reviewing --> Delivered: 证据绑定交付 commit，用户人审批准
  Delivered --> [*]
```

Ready 到 Executing 之间有一道依赖门：DoveLoop 不允许依赖未交付的需求进入 executing，所以 00 的人审要先完成。

基线文件的状态：

```mermaid
stateDiagram-v2
  [*] --> Absent: 门禁脚本还没有首次运行
  Absent --> Recorded: 首次实测并写入，随 01 的交付提交
  Recorded --> Lowered: 实测值变好，运行 --update 下调
  Lowered --> Lowered: 继续变好
  Recorded --> Recorded: 持平
  Lowered --> Rebased: 口径变化，需要整体重采
  Recorded --> Rebased: 口径变化，需要整体重采
  Rebased --> Recorded: 用户批准后写入新口径的基线，旧值保留在文件的历史字段里
```

## State Table

| State | Entry condition | Allowed action | Exit condition |
| --- | --- | --- | --- |
| Draft | 需求起草 | 修改合同与文档 | 用户明确批准，2026-09-23 完成 |
| Ready | 用户批准 | 等依赖门与 PR #5 | 00 delivered 且 PR #5 合并 |
| Executing | 在 scope 内实现 | 按 DESIGN.md 的 12 步执行；`src/**` 只做允许的四类改动 | 验证与 CI 通过，范围审查通过 |
| Reviewing | 实现完成 | 修正审阅意见 | 发现问题回到 Executing；证据齐全且人审批准则 Delivered |
| Delivered | 交付 commit 上 12 项验证通过，13 条验收都有证据 | 后续需求开始使用这些门禁 | 无 |

基线文件：

| 文件 | 内容 | 谁可以改 | 往坏的方向改 |
| --- | --- | --- | --- |
| `.doveloop/baselines/biome.json` | 按规则的错误计数 | 任何需求，经 `--update` 下调 | 不允许 |
| `.doveloop/baselines/size.json` | 六个巨型文件的行数 | 任何需求，经 `--update` 下调 | 不允许 |
| `.doveloop/baselines/boundaries.json` | 现存分层违规的清单 | 02、03 清理时删除条目 | 不允许新增条目 |
| `.doveloop/baselines/bundle.json` | 首屏预算、按需加载 chunk 的上限、实测值 | 任何需求，经 `--update` 下调 | 需要用户批准，并在 PR 里写明理由 |
| `.doveloop/baselines/perf.json` | 各机器档案的 p95 基线、离散度、生效的判定方式 | 口径不变时不改 | 口径变化时整体重采，需要用户批准 |
| `tests/visual/__screenshots__/**` | 视觉基线图片 | 界面有意变化的需求 | 每次更新都要在 PR 里附前后对比，由用户确认 |

## 中断与恢复

- 12 步各自是一个或几个提交，任何一步中断都可以从上一个提交继续。
- 机械修复是单独的提交；如果中途发现配置要调整，丢弃该提交重新生成，不在上面叠加修正。
- `serve.mjs` 启动的服务在门禁结束或被中断时一律停止；下次运行前检查端口，发现残留进程就报出来而不是直接杀掉。
- 种子脚本每次先清空再写入，端到端用例不依赖上一次运行留下的数据。
- 01 执行期间如果有其他 PR 先合并进 main，先把 main 合进分支并重跑门禁，再继续。
