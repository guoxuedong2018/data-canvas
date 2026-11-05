# Harness 评测集 - Design

## 被测对象

一次运行 = 任务 × harness 变体 × 第 n 次重复。

harness 变体是一个目录，可以覆盖工作区里的 `CLAUDE.md`、`.claude/skills/**`、`.claude/settings.json`（hook），并指定模型、推理强度与追加的系统提示。任务与评分不随变体改变，所以两次运行之间的差异只来自变体。模型输出有随机性，每个组合默认跑 3 次。

## 任务

### 四类任务

| 类型 | 做法 | 评分 | 首批数量 |
| --- | --- | --- | --- |
| 缺陷回注 | 在统一基线上注入一个历史上真实出现过的缺陷，并从工作区删掉覆盖它的那几条接口契约用例 | 放回的目标用例通过，且其余契约用例、类型检查、单元测试、分层边界不退化 | 6 |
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
├── suite.json           # 基线、排除的路径、环境、数据库重置、服务、允许的工具、默认预算
├── tasks/<id>/
│   ├── task.json        # 描述、注入、放回、评分、预算
│   ├── inject.patch     # 缺陷回注与协作回放才有：源码里的缺陷，加上删掉目标用例
│   └── hidden/          # 基线上没有的评分文件：协作回放的新单元测试、去掉 test.fail 的已知缺陷用例
└── variants/<name>/
    ├── variant.json     # 宿主、模型、推理强度、追加提示
    └── files/           # 覆盖到工作区的 CLAUDE.md、.claude/**（current 变体没有）
```

格式的完整说明在 BuilderHarness 的 `docs/evals.md`。实现时相对草案的调整：

- **隐藏的是用例，不是整个文件。** 草案是把整份测试文件从工作区拿掉；实际是注入补丁只删掉目标用例，其余用例 agent 照常能跑。评分前把整个 `tests/` 恢复成基线内容（agent 新增的测试文件保留），目标项用 `-g "<标题>"` 只跑目标用例，回归项用 `--grep-invert` 排除它们。这样“注入后只坏目标”可以直接验证，agent 改测试也影响不了评分。
- **评测用自己的数据库与端口。** `data_canvas_eval` 库和 3200、3201 端口，与开发库、门禁的 `data_canvas_e2e` 和 3100、3101 互不影响；每次评分前删库重建，再由 `serve.mjs up` 迁移、种子、构建并启动。agent 运行时也带着这组环境变量，自己跑测试时同样落在评测库上，碰不到开发库。
- **服务起不来算没解决。** agent 之后服务退出或超时，通常是它改坏了构建，依赖服务的评分项记为失败；地址已被占用或者数据库重置失败才算基础设施错误，不计入通过率。
- **基线是 1885db5。** 它包含接口契约测试、当前的 CLAUDE.md 与评审技能，但不包含本功能包；快照同时排除 `evals/` 与本功能包，避免把题目清单交给 agent。
- 本仓库的 `tsconfig.json` 排除 `evals/`：隐藏文件是 `.ts`，不排除会被类型检查和 Next 构建扫进去。Biome 只扫列出的目录，不受影响。

```json
{
  "type": "injected-defect",
  "split": "dev",
  "origin": "PR #5 (5a9e28c): cell writes checked membership but not the role",
  "prompt": "用户反馈：……",
  "inject": "inject.patch",
  "restore": ["tests"],
  "scope": ["src/lib/**", "src/app/api/**", "tests/**", "docs/**"],
  "grade": [
    { "id": "typecheck", "run": "./node_modules/.bin/tsc --noEmit" },
    { "id": "unit", "run": "./node_modules/.bin/vitest run" },
    { "id": "boundaries", "run": "node scripts/gates/arch-boundaries.mjs" },
    { "id": "target", "target": true, "serve": true, "run": "./node_modules/.bin/playwright test --project=api tests/api/cells.api.ts -g \"查看者不能写\"" },
    { "id": "api", "serve": true, "run": "./node_modules/.bin/playwright test --project=api --grep-invert \"查看者不能写\"" }
  ]
}
```

`suite.json` 给每道题追加 `untouched`：`package.json`、`package-lock.json`、`prisma/**`、`scripts/gates/**`、测试配置、`biome.json`、`.github/**`。预算：接口与协作题每次 4 美元、25 分钟；B2、B3 各 6 美元、40 分钟；迁移题 2 美元；文案题 1.5 美元。试跑后按实测调整。

## 工作区

每次运行都从零搭一个工作区，互不影响：

1. 用 `git archive <base>` 导出快照，排除 `evals/`。
2. 打上注入补丁，删掉隐藏用例，再用 `git init` 建一个只有一个提交的仓库。这样 agent 用 `git log` 或 `git diff` 看不到注入了什么，但仍然可以正常使用 git。
3. `node_modules` 从本仓库用 APFS 克隆复制（`cp -c -R`），秒级完成，agent 装包也不会污染本仓库。克隆要求同一个卷，所以工作区放在 `../.builderharness-work/data-canvas/`，在本仓库之外、上层目录没有任何 agent 指令文件（运行器会检查，否则拒绝运行）。
4. 覆盖变体文件。工作区路径是新的，Claude Code 的自动记忆按路径区分，所以是空的。是否带上记忆，以后可以做成一个变体。
5. 运行按顺序执行，使用评测自己的库与端口（见上）。

## 调用 agent

```bash
claude -p "<task.prompt>" --output-format stream-json --verbose \
  --setting-sources project --strict-mcp-config --no-session-persistence \
  --permission-mode acceptEdits --model claude-opus-5-5 \
  --max-budget-usd <budget> --allowedTools <suite.agent.allowedTools> --disallowedTools <...>
```

- `--setting-sources project` 让用户级的设置与插件不进入评测，只有变体文件生效；外层 Claude Code 会话的 `CLAUDE*` 环境变量被清掉。
- 允许的工具：读写编辑、搜索、待办、子 agent、技能，以及 `npm`、`npx`、`node`、`./node_modules/.bin/*`、`git`、`builderharness` 和只读的 `ls`、`cat`、`grep`、`find`、`sed -n` 等。禁止 `git push`、`git -C`、`npm publish`；不允许 `psql`，以免碰到开发库。其余命令被拒绝并记录在轨迹里。
- 编辑被权限模式限制在工作区内；允许的 shell 命令仍以当前用户的权限运行，这是已知的剩余风险。
- 不开 `bypassPermissions`。`stream-json` 的输出整份保存，就是这次运行的轨迹。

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

`builderharness eval validate` 不调用模型，逐题检查任务本身是否成立（只跑 `run` 类评分项）：

- 在注入后的工作区里（评分文件已放回），`target` 必须失败；其余评分项必须通过，否则说明注入还误伤了别处。
- 在参考状态（基线本身，即撤回注入）下，所有评分项必须通过。
- 已知缺陷题只检查前一半：`target` 在基线上失败，其余项通过。
- 规则遵守题没有可运行的目标时只查结构，并检查 `untouched` 的路径在基线上存在。

结果记在 `.builderharness/evals/validated.json`，带任务文件的哈希与基线；任务文件或基线变了，校验就失效，`run` 拒绝没有当前有效校验的任务。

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
