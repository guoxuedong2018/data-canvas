# DC 与 DSH 融合 - Acceptance

状态取值：Pending（未检查）、Passed、Failed、Blocked（缺少只有用户能提供的输入）。

| ID | 验收内容 | 检查方式 | 状态 |
| --- | --- | --- | --- |
| F1 | `decisions.md` 记录 D1 至 D8：背景、备选、选择、代价、何时重新评估、批准日期，以及与 ADR-7、ADR-13、旧顺序、00 文件的替代关系 | 审阅 | Pending |
| F2 | `dsh-rebaseline.md` 记录调研时的版本与 commit；每条事实都有锁定到 fcc0ad4 的来源；24 条事实与 11 个缺口逐条给出结论；未核实的事项单独列出，没有当成已核实 | 审阅；抽查 5 条来源 | Pending |
| F3 | DESIGN.md 给出 S0 至 S7 的内容、依赖、需要单独批准的事项与完成标志，以及旧 key 的去向；parent 的子需求表与依赖图按新路线更新；02 的 STATE 记下阶段 C 的暂停 | 审阅 | Pending |
| T1 | spike 检查：`node spikes/dsh-fusion/check.mjs` 连续两次通过；Q1 至 Q6 每一项都有答案与证据（请求头、mock-llm 记录的请求、SDK 回调参数），写进 `spike-report.md` | 运行脚本 | Pending |
| T2 | 隔离：<ul><li>根目录的 `package.json` 与 `package-lock.json` 没有变化</li><li>`src`、`server`、`prisma`、`scripts` 下没有变化</li><li>00 的包与 `spikes/dsh-codeploy` 没有变化</li><li>`npm run gates` 全部通过</li></ul> | `git diff --stat main...HEAD` 只出现本包、parent 的两个文件、02 的 STATE 与 `spikes/dsh-fusion`；运行门禁 | Pending |
| T3 | 版本锁定：<ul><li>spike 的 lockfile 里全部 `@deepseek-ai/*` 包是同一个精确版本</li><li>插件包原型的 `engines.dsh` 在一个 minor 之内</li><li>`dsh-rebaseline.md` 的版本表与 lockfile 一致</li></ul> | 检查脚本读取 lockfile 并断言 | Pending |
| E1 | Q7 同站与跨站嵌入的探测结果：能否加载、能否鉴权、frame 相关的响应头，附截图 | 手工，在浏览器里探测 | Pending |
| E2 | Q1 至 Q7 的答案对 S2 设计的影响已写回 DESIGN.md（ChangeSet 归组、审批、图片结果、预设、外发默认值、MCP 出口）。答案为“不支持”的项写明 S2 的备选做法 | 审阅 | Pending |

## 不在本包验收范围

- S1 至 S7 的验收在各自的包里。
- 人工基线的实测值：S5 验收，需要“待用户补充的事实”第 2 项。
- 合部署的隔离检查：S6。
