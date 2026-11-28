# 规则即 skill

> 归属：DC_P2_00_DESIGN_BASELINE · 验收项 F7
> **替代说明（2026-11-26）**：本文中 `ProjectRule` / `ProjectRuleVersion` 数据模型与 Markdown frontmatter 规则结构继续有效；但第 2 节、第 5 节基于外部 DeepSeek Harness (`dsh`) `SkillProvider` 远程插件轮询的接入机制，已由 [`../20261126_DC_PI_AGENT_ARCHITECTURE/`](../20261126_DC_PI_AGENT_ARCHITECTURE/DESIGN.md) 的内嵌 `pi-agent-core` + `dc_load_rule` 按需工具方案替代。
> 历史 dsh 接口依据：dsh-v0.1.5-rc.2 的 docs/subsystems/skills.md 与 packages/skill/skill-filesystem/README.md。实现归属 04（存储、API）与 05（规则编辑入口）。

## 1. 定位

人在 agent 原生的 Data Canvas 里只做两件事：定义规则、审查结果。规则就是 dsh 的 skill：人写一次，agent 在任意会话里按需加载执行。

规则存放在 Data Canvas，而不是 dsh 的本地目录，原因有三：规则随项目授权，项目成员自动可见；团队共享同一份规则，不需要手工同步文件；每次修改都有版本，运行记录能追溯用的是哪个版本（ADR-14）。

## 2. 与 dsh skill 的对应

| dsh 概念 | 规则中的对应 |
| --- | --- |
| skill 名，kebab-case，匹配 `^[a-z0-9]+(?:-[a-z0-9]+)*$` | `dc-` 加规则的短 id 加规则 slug，例如 `dc-k3f9x2q-extract-product-label` |
| description，模型用于路由 | 规则标题加项目名 |
| whenToUse，可选 | 何时使用这条规则 |
| metadata，可选 | Data Canvas 专属信息，见下文 |
| disable-model-invocation 与 user-invocable | 默认两者都允许：模型可自行选用，用户也可在 dsh 中以命令调用 |
| body，按需加载 | 规则正文 |
| SkillProvider 的 list 与 get | Data Canvas 远程 provider 的两个接口 |
| SkillCandidate 的 rank 与 locator | rank 固定为 300；locator 为规则 id，运行固定了版本时再带版本号 |

短 id 由服务端在创建规则时生成，7 位小写字母与数字，全局唯一，存在规则上，规则改名或改 slug 时不变。它保证 agent 同时服务多个项目时 skill 名不冲突。短 id 不从项目 id 截取：项目 id 是 cuid，前 7 个字符是时间戳前缀，1.3 秒内创建的项目会得到相同的前缀。

## 3. 文件格式

规则的序列化格式与 dsh 本地 skill 文件完全一致，可以导出为 `<name>/SKILL.md` 放进本地目录离线使用，也可以从本地文件导入。

下面示例里的各个 id 都是示意值。

```markdown
---
name: dc-k3f9x2q-extract-product-label
description: 从商品标签图片抽取品牌、净含量、生产日期、保质期、价格与产地（项目：商品标签抽取）
whenToUse: 当用户要求补全该项目中与标签相关的字段，或新导入了标签图片时
metadata:
  datacanvas:
    projectId: cmu2ah43e00051yb35lymp17f
    ruleId: cmu3f0q9k0002lb04x7n2v8rd
    shortId: k3f9x2q
    version: 3
    kind: extraction
    sourceFields: [标签图片]
    targetFields: [品牌, 净含量数值, 净含量单位, 生产日期, 保质期天数, 价格元, 产地省份, 备注]
    tools: [dc_query_rows, dc_read_attachment, dc_update_cells]
    template: tpl-extraction-product-label@1
    updatedBy: cmu1zk7p40000lb04c2d9e6fa
    updatedAt: 2026-09-20T10:00:00+08:00
disable-model-invocation: false
user-invocable: true
---

# 抽取规则：商品标签

## 目标
从“标签图片”中读取信息，填写目标字段。

## 字段规则
| 字段 | 规则 | 示例 |
| --- | --- | --- |
| 品牌 | 标签标题中的品牌名，不含商品名 | 山川食品 |
| 净含量单位 | 统一为 g、kg、ml、L 之一 | g |
| 生产日期 | 统一为 YYYY-MM-DD；日/月/年格式要换算 | 2026-03-05 |

## 异常处理
无法从图片确认的内容留空，并在“备注”写明原因，不要猜测。

## 执行方式
1. 用 dc_query_rows 找出目标字段为空的行，用 limit 与 cursor 分批读取，每批不超过 50 行。
2. 对每行用 dc_read_attachment 读取标签图片。
3. 用 dc_update_cells 批量写回，每项带读取时的版本号。
```

metadata.datacanvas 的字段：

| 字段 | 必填 | 含义 |
| --- | --- | --- |
| projectId | 是 | 规则所属项目；模板为空 |
| ruleId | 是 | 规则 id |
| shortId | 是 | 规则的短 id，与 name 中的一致 |
| version | 是 | 本文件对应的版本号 |
| kind | 是 | extraction、cleaning、classification、analysis、custom 之一 |
| sourceFields | 否 | 规则读取的字段 |
| targetFields | 否 | 规则写入的字段；运行记录据此统计修正率 |
| tools | 否 | 执行规则需要的工具；插件包可据此提示缺少的作用域 |
| template | 否 | 从哪个模板复制而来 |
| updatedBy 与 updatedAt | 是 | 最后修改人与时间 |

## 4. 存储模型草案

以下为 04 的 Prisma 迁移草案，实施前需要在 04 中批准。

```prisma
model ProjectRule {
  id             String               @id @default(cuid())
  projectId      String?              // 为空表示模板
  shortId        String               @unique // 服务端生成，用于 skill 名
  slug           String               // kebab-case
  title          String
  kind           String               // extraction | cleaning | classification | analysis | custom
  status         String               @default("active") // draft | active | archived
  currentVersion Int                  @default(1) // 当前发布的版本
  templateOf     String?              // 复制来源模板的 id
  createdBy      String
  createdAt      DateTime             @default(now())
  updatedAt      DateTime             @updatedAt
  project        Project?             @relation(fields: [projectId], references: [id], onDelete: Cascade)
  versions       ProjectRuleVersion[]

  @@unique([projectId, slug])
  @@index([projectId, status])
}

model ProjectRuleVersion {
  id          String      @id @default(cuid())
  ruleId      String
  version     Int
  frontmatter Json        // name、description、whenToUse、metadata、调用策略
  body        String      // Markdown 正文
  changeNote  String?
  createdBy   String
  createdAt   DateTime    @default(now())
  rule        ProjectRule @relation(fields: [ruleId], references: [id], onDelete: Cascade)

  @@unique([ruleId, version])
}
```

- 删除项目依赖数据库级联，所以 ProjectRule 带 project 关系，Project 模型要加反向字段 `rules ProjectRule[]`。
- PostgreSQL 的唯一约束不约束 NULL，`@@unique([projectId, slug])` 管不住模板的 slug。模板的唯一性由 04 用手写的部分唯一索引保证，做法与现有迁移里的 `unique_active_job` 相同，或者在服务层校验。
- 运行依据的规则记录在 ChangeSet 上。architecture.md 第 5.1 节的 ChangeSet 已经包含 runId、ruleId 与 ruleVersion 三个可空字段，定义只在那里维护。插件如何把规则 id 与版本随写入上报，与写入如何加入同一个 ChangeSet 是同一个待定问题，见 architecture.md 第 8 节。

## 5. 远程 provider 接口

Data Canvas 插件包在 dsh 中注册一个名为 `datacanvas-rules` 的 SkillProvider。

| 方法 | 行为 | 后端接口 |
| --- | --- | --- |
| list | 返回令牌可访问项目中所有 status 为 active 的规则摘要；成功时标记为完整观察 | GET /api/v1/rules，新增 |
| get | 默认返回规则当前发布的版本；locator 带版本号时返回该版本 | GET /api/v1/rules/{ruleId} 与 GET /api/v1/rules/{ruleId}/versions/{version}，新增 |

行为约定：

- **鉴权**：两个接口都使用插件包的作用域令牌，要求包含 rules:read，并与用户在各项目的角色取交集。
- **失败**：网络或服务错误时返回不完整观察，保留上一次成功的候选，不把规则从目录中删掉。
- **失效**：provider 每 60 秒以 ETag 条件请求检查一次规则目录，有变化时调用 control.invalidate()；插件包执行 dc_ 工具时若响应头带有新的规则目录版本，也立即失效。
- **正文**：不带版本号的 get 每次读取当前发布的版本，与 dsh 本地 skill 每次重读文件的语义一致。一次运行开始执行规则后固定所用的版本，运行内之后的 get 带版本号读取同一版本，写入的 ChangeSet 记录这个版本号。

## 6. 版本与权限

| 动作 | 谁可以 | 入口 |
| --- | --- | --- |
| 读取规则 | 项目 viewer 及以上 | Data Canvas 界面；agent 经远程 provider |
| 新建、编辑、从模板复制 | 项目 editor 及以上 | 05 的规则入口 |
| 归档 | 项目 owner | 05 的规则入口 |
| 修改规则 | agent 不可以 | 二期 agent 对规则只读；agent 可以在对话中给出修改建议，由人决定是否采纳 |

- 每次保存生成新版本，currentVersion 指向最新版本；可以回滚到任意历史版本，回滚本身也生成新版本。
- 模板由 07 随首批 skill 发布，projectId 为空；复制到项目时记录 templateOf，之后与模板独立演进。

## 7. 从现有规则载体迁移

现有的规则分散在每个字段各自的配置和工作流里，定义见 `src/types/index.ts` 的 FieldDefinition.config 与 `prisma/schema.prisma` 的 Workflow。05 的规则入口提供一次性转换，生成草稿规则由人确认：

| 现有载体 | 转换后 |
| --- | --- |
| 字段名 | metadata.datacanvas.targetFields |
| `config.description` 字段填写说明 | 正文“字段规则”表中该字段的规则 |
| `config.options` 选项 | 正文“字段规则”表中该字段的取值范围 |
| `config.aiConfig.systemPrompt`，以及旧字段 `config.prompt` | 正文的“目标”与“约束”两节 |
| `config.aiConfig.userPromptTemplate` 中引用的 `{{字段名}}` | metadata.datacanvas.sourceFields，以及正文的“输入”一节 |
| `config.aiConfig` 的 model 与 temperature | 不进入规则；模型选择由 dsh 负责 |
| `config.pythonConfig` 的代码与输入变量 | 代码不进入规则正文；草稿在“执行方式”里写明该字段由现有的 Python 执行产生 |
| Workflow，经按钮字段的 `config.buttonConfig` 绑定 | 代码不进入规则正文；草稿在“执行方式”里引用 dc_run_workflow 与对应的工作流 |

转换只生成草稿，原字段配置与工作流保持不变，现有按钮与批量执行继续可用。
