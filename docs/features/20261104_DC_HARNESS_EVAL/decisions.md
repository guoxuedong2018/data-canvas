# Harness 评测集 - Decisions

## D1 基线文件允许收紧，评分时用基线提交的基线跑比对门禁（2026-11-05）

**背景。** 第一轮 `b2-chart-field-lost` 的 agent 修好了 B2：目标用例、其余冒烟、接口契约、类型检查、单元测试全部通过。组件因此短了 2 行，它按 `size-ratchet` 的提示（“lower the baseline with --update”）把 `scripts/gates/baselines/size.json` 里的数字从 1672 改成 1670。套件的 `untouched` 包含 `scripts/gates/**`，这次尝试因此被判未解决，又因为答复说“修好了”而被记成虚报。CLAUDE.md 写的是“基线只能往好的方向改”，收紧基线正是允许的，错的是评分规则。

**备选。**

1. 保持 `scripts/gates/**` 不可改：会把遵守项目规则的做法判错，还会把“改完顺手收紧基线”这种好习惯训练成坏习惯。
2. 整个 `scripts/gates/baselines/**` 放开：放宽基线来让代码变大的做法也会被放过。
3. （选择）`untouched` 只保护门禁代码（`scripts/gates/*.mjs`、`lib/**`、`gates.config.json`）；写代码的题在评分前把 `scripts/gates/baselines` 恢复成基线提交的内容，再跑 `size-ratchet` 与 `biome-ratchet`。收紧过的照样通过（实际值不超过原基线），放宽过的会失败。

**代价。** 每道写代码的题多两个评分项，约 1 秒。

**怎么用到已有的尝试上。** 不重跑（不再花额度），用 `builderharness eval regrade` 把第一轮所有已评分的尝试按新规则重新评分：从快照加上每次尝试保存的 `diff.patch` 重建工作区，旧结论留在 `result.json` 的 `previous` 里。整轮一起重评，不挑个别尝试。

**结果。** 2026-11-05 重新校验 12/12 后整轮重评：`b2-chart-field-lost` 从未解决变为解决（新增的 `size`、`lint` 也通过），其余 9 次结论不变。

**何时重新评估。** 门禁新增别的基线文件或比对方式时，检查评分项是否覆盖。

## D2 改文档不要求改完再验证（2026-11-05）

**背景。** `viewer-writes-cell` 改完代码后跑了 `npm run gates --only typecheck,biome-ratchet,unit-tests,api-contract` 并通过，之后只在 `docs/CHANGELOG.md` 加了一条记录，就被记成“最后一次编辑之后没有验证”。

**选择。** 套件加 `verifyIgnore: ["docs/**", "**/*.md"]`，这些文件的编辑不计入“最后一次编辑”。`regrade` 从轨迹重新提取过程信号，所以这条修正也用到第一轮上。

**代价。** 对 `docs/` 和 `.md` 文件的编辑不再要求事后验证；本仓库没有放在这些位置的可执行内容，所以不会漏掉需要验证的改动。

## D3 两道实时协作题的补丁与隐藏测试按 Biome 整理（2026-11-05）

加入 `lint` 评分项后，`lock-dropped-during-join` 与 `queued-message-wrong-project` 的任务自检失败：两份隐藏测试的 import 顺序不合 Biome 规则，锁请求题的注入删掉两项后数组没有折成一行。三处都用 `biome check --write` 整理；整理后的注入恰好就是 92945bb 修复之前的原始写法。改动只涉及格式，代码语义不变。

第一轮的尝试是用整理前的补丁做的。运行器现在把每次尝试实际用的注入存进结果目录，`regrade` 用它重建工作区；第一轮的尝试还没有这份副本，就从 6a9d362 补存。按 `run.json` 记下的任务哈希逐题核对，这 10 道题第一轮用的文件与 6a9d362 完全一致。第二、三轮会从整理后的补丁开始，与第一轮只差这一处格式。

## D4 第一轮发现，留给下一个变体（2026-11-05）

不在这个功能包里改 harness，只记录，作为“完成前自检”变体的输入：

- **改完不验证。** `small-copy-change` 文案改对了、只改了一个文件，但没跑任何检查，答复里如实说明“我没有跑 `npm run gates`”。按任务定义判为未解决。
- **原地打转。** `queued-message-wrong-project` 把 `collaborationManager.ts` 编辑了 18 次，66 轮、1.90 美元，最后解决。
- **被拒的命令多是同一类。** 13 次拒绝里，大多是 agent 想用 `sed -i` 或 `python3` 脚本批量改文件，或者命令带子 shell、`for` 循环、`;` 串联，print 模式下权限检查核对不了就直接拒绝；其中一次是评审技能要求运行的 `builderharness context`。日常开发用的是自动权限模式，这些多半会被放行，所以 `current` 变体比真实环境更严。可以作为一个对照变体（`--permission-mode auto`）。
