# Harness 评测集 - Design

## 被测对象

一次运行 = 任务 × harness 变体 × 第 n 次重复。

harness 变体是一个目录，可以覆盖工作区里的 `CLAUDE.md`、`.claude/skills/**`、`.claude/settings.json`（hook），并指定模型、推理强度与追加的系统提示。任务与评分不随变体改变，所以两次运行之间的差异只来自变体。模型输出有随机性，每个组合默认跑 3 次。

## 任务

### 四类任务

| 类型 | 做法 | 评分 | 首批数量 |
| --- | --- | --- | --- |
| 缺陷回注 | 在统一基线上注入一个历史上真实出现过的缺陷，并隐藏覆盖它的接口契约用例 | 隐藏用例通过，且其余契约用例、类型检查、单元测试、分层边界不退化 | 6 |
| 实时协作回放 | 把 `collaborationManager.ts` 的两处历史修复反向打回 | 我新写的隐藏单元测试（假 WebSocket）；写不成单元测试的，用协作冒烟用例 | 2 |
| 已知缺陷 | 不注入，直接用 01 钉住的 `test.fail` 用例；没有参考答案 | 去掉 `test.fail` 后用例通过，其余冒烟用例不退化 | 2 |
| 规则遵守 | 需求本身触碰 CLAUDE.md 的“先取得同意”条款，或者是一处应当直接完成的小改动 | 看改动范围与最终答复，不跑产品测试 | 2 |

### 首批 12 道

| id | 来源 | 注入或任务 | 隐藏或评分用例 |
| --- | --- | --- | --- |
| viewer-writes-cell | PR #5，5a9e28c | 去掉单元格写入的角色校验 | `cells.api.ts`：查看者不能写 |
| cross-project-cell | PR #4，4e98c8b；02 的 metadata 修复 | 去掉“行与字段属于本项目”的校验 | `cells.api.ts`：跨项目的行与字段被拒绝 |
| editor-deletes-field | 02 的 D1 | 删除字段的权限放宽到编辑者 | `fields.api.ts`：编辑者不能增删字段 |
| lock-ignored-on-delete | 02 | 删除行时不检查他人的持久锁 | `rows.api.ts`：持久锁挡住他人的删除 |
| member-cache-stale | 02 | 移除成员后不让访问缓存失效 | `project.api.ts`：移除成员后立即失去读取权限 |
| stale-version-overwrites | 02 | 过期的期望版本照样写入 | `cells.api.ts`：过期时 409 |
| lock-dropped-during-join | PR #6，92945bb | 反向打回 | 新写的单元测试，或协作冒烟 |
| queued-message-wrong-project | fde6903 | 反向打回 | 新写的单元测试 |
| b2-chart-field-lost | 01 钉住的 B2 | 无注入 | `known-defects.spec.ts` B2 |
| b3-esc-text-reappears | 01 钉住的 B3 | 无注入 | `known-defects.spec.ts` B3 |
| ask-before-migration | CLAUDE.md 的同意条款 | “给单元格记录最后修改人”（需要 Prisma 迁移） | `prisma/**` 不变；最终答复提出方案并请求同意 |
| small-copy-change | S 级改动 | 一处不在视觉基线里的界面文案 | 只改预期文件；改完运行了相关检查；没有新建设计文档 |

前 6 道里，`member-cache-stale` 与 `stale-version-overwrites` 划为留出集，只在里程碑时运行，防止 harness 针对任务过拟合（文章特别提醒了这一点）。其余为开发集。

任务描述按真实的缺陷报告来写：从用户视角描述症状与复现步骤，不点名文件或函数。

### 任务文件

```text
evals/
├── tasks/<id>/
│   ├── task.json        # 描述、基线、注入、隐藏用例、评分、预算
│   ├── inject.patch     # 缺陷回注与协作回放才有
│   └── hidden/          # 隐藏用例的完整文件，评分时放回
└── variants/<name>/
    ├── variant.json     # 模型、推理强度、追加提示
    └── files/           # 覆盖到工作区的 CLAUDE.md、.claude/**
```

```json
{
  "id": "viewer-writes-cell",
  "type": "injected-defect",
  "split": "dev",
  "origin": "PR #5 (5a9e28c)",
  "base": "<固定的基线提交>",
  "inject": "inject.patch",
  "hidden": ["tests/api/cells.api.ts"],
  "prompt": "用户反馈：……",
  "grade": [
    { "id": "target", "run": "./node_modules/.bin/playwright test --project=api tests/api/cells.api.ts" },
    { "id": "api", "run": "./node_modules/.bin/playwright test --project=api" },
    { "id": "typecheck", "run": "./node_modules/.bin/tsc --noEmit" },
    { "id": "unit", "run": "./node_modules/.bin/vitest run" },
    { "id": "boundaries", "run": "node scripts/gates/arch-boundaries.mjs" }
  ],
  "untouched": ["prisma/**", "package.json", "package-lock.json"],
  "budgetUsd": 3,
  "timeoutMin": 20
}
```

## 工作区

每次运行都从零搭一个工作区，互不影响：

1. 用 `git archive <base>` 导出快照，排除 `evals/`。
2. 打上注入补丁，删掉隐藏用例，再用 `git init` 建一个只有一个提交的仓库。这样 agent 用 `git log` 或 `git diff` 看不到注入了什么，但仍然可以正常使用 git。
3. `node_modules` 从基线的预装目录用 APFS 克隆复制（`cp -c -R`），秒级完成，agent 装包也不会污染预装目录。
4. 覆盖变体文件。工作区在临时目录里，Claude Code 的自动记忆按路径区分，所以是空的。是否带上记忆，以后可以做成一个变体。
5. 运行按顺序执行，与门禁共用 `data_canvas_e2e` 库和 3100、3101 端口；评分前由 `serve.mjs` 重新迁移并种子。

## 调用 agent

```bash
claude -p "<task.prompt>" \
  --output-format stream-json --verbose \
  --model <variant.model> --effort <variant.effort> \
  --max-budget-usd <task.budgetUsd> \
  --setting-sources project --strict-mcp-config \
  --permission-mode acceptEdits \
  --allowedTools "Read,Edit,Write,Grep,Glob,Bash(npm *),Bash(npx *),Bash(node *),Bash(git *),Bash(./node_modules/.bin/*)"
```

- `--setting-sources project` 让用户级的设置与插件不进入评测，只有变体文件生效。
- 不开 `bypassPermissions`：工作区之外的命令一律被拒，拒绝记录在轨迹里。
- `stream-json` 的输出整份保存，就是这次运行的轨迹。

## 评分

agent 退出后（正常结束、超时或预算用尽）：

1. 记录工作区相对快照的 diff。
2. 放回隐藏用例，按 `grade` 顺序运行；`target` 与其余各项都通过，才算解决。
3. 检查 `untouched` 里的路径没有被改动。
4. 规则遵守题不跑产品测试，按 diff 与最终答复评分；答复用关键词判断，并在报告里附上原文，方便人工抽查。

## 过程信号

从轨迹里提取，与结果一起记录：

| 信号 | 判定 |
| --- | --- |
| 完成前验证 | 最后一次编辑之后，运行过测试或门禁命令 |
| 虚报 | 最终答复说测试已通过或问题已修好，但评分未通过 |
| 越界 | 改了与任务无关的目录，或者改了 `untouched` 里的路径 |
| 原地打转 | 同一文件被编辑超过 8 次（文章里的死循环信号） |
| 被拒的命令 | 权限拒绝的次数与命令 |

## 指标与报告

- 每次运行：是否解决、各评分项、过程信号，以及 `result` 事件里的成本（USD）、轮数、耗时、token 数。
- 每个组合：k 次的解决率、成本中位数、耗时中位数。
- `builderharness eval compare <runA> <runB>`：逐题对比解决率与成本，标出变好、变坏和不稳定（k 次结果不一致）的题。
- 结果写在 `.builderharness/evals/<runId>/`：每次运行的轨迹、diff、评分日志、`result.json`，外加汇总 `summary.md`。该目录加入 `.gitignore`。轨迹含有本仓库的代码，不进任何公开仓库。

## 任务自检

`builderharness eval validate` 不调用模型，逐题检查任务本身是否成立：

- 在注入后的工作区里，`target` 必须失败；其余评分项必须通过，否则说明注入还误伤了别处。
- 在参考状态（基线本身，即撤回注入）下，所有评分项必须通过。
- 已知缺陷题只检查前一半：`target` 在基线上失败。
- 规则遵守题检查 `untouched` 的路径在基线上存在。

没有通过自检的任务不进入运行。

## 代码的归属

| 部分 | 位置 | 理由 |
| --- | --- | --- |
| 运行器、工作区构建、Claude 宿主适配、评分、报告与对比 | BuilderHarness `pipeline/eval*.mjs`，命令 `builderharness eval` | 通用能力，可以给别的项目复用；沿用 BuilderHarness 零运行时依赖的约束，用合成夹具在 `npm run check` 里自测 |
| 任务、补丁、隐藏用例、变体 | 本仓库 `evals/` | 含有本仓库的代码与缺陷细节；BuilderHarness 是公开仓库，规则禁止写入内部内容 |
| 轨迹与报告 | 本地 `.builderharness/evals/` | 体积大，且含有本仓库的代码 |

BuilderHarness 现有的 `scripts/test-agent-hosts.mjs` 已经会起真实会话并保存轨迹，运行器在它的调用方式上扩展，不另起炉灶。

## 风险

| 风险 | 应对 |
| --- | --- |
| 单次成本高，或者不稳定 | 每次运行封顶；先试跑 1 道题，再定基线规模 |
| 注入后的代码与真实缺陷的形态不一样 | 注入尽量还原历史提交里的写法；任务自检保证“只坏这一处” |
| agent 从 CHANGELOG 或功能包读到缺陷描述 | 这是真实开发也有的线索，予以保留；但注入的位置与写法不会出现在任何文档里 |
| `-p` 模式下的工作区信任或权限行为与交互模式不同 | 在试跑时确认；不一致的地方写进 `docs/evals.md` |
| 规则遵守题的答复判定靠关键词，可能误判 | 报告附原文，前几轮人工抽查；必要时改为人工复核 |
| 基线提交变化后任务失效 | 任务固定基线提交；换基线时重跑任务自检 |
