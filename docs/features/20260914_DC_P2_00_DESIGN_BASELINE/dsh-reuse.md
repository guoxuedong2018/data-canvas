# dsh 复用边界

> 归属：DC_P2_00_DESIGN_BASELINE · 验收项 F4
> 结构化数据：dsh-reuse.json，生成于 2026-09-15T06:14:28.515Z
> 2026-09-19 按安全评审修订：依赖说明，若干能力的用法与限制，claim n 至 x，缺口 G3、G6、G7 与新增的 G8 至 G11。

## 锁定版本

| 项 | 值 |
| --- | --- |
| npm 包 | @deepseek-ai/dsh@0.1.5-rc.2 |
| Git 标签 | dsh-v0.1.5-rc.2 |
| Commit | fb2c4b9e698e30edb738bca4cf0618587db7d203 |
| 备选 | 0.1.5-rc.1，npm latest 标签，commit 183f08e9c6dde7e36cd2318eaee70b0da08fb35e |

rc.2 为 next 标签上的最新候选版，全部所需子包均已按该版本发布；升级到新版本需重跑 04 的工具契约测试。

核对方式：Git 标签指向上述 commit；主包的 72 个依赖都是范围，没有精确版本：63 个 dsh 子包为 ^0.1.5-rc.2，另外 9 个第三方与 cordis 包各有自己的 ^ 范围，所以安装必须带 lockfile，spike 的 `dsh-runtime/package-lock.json` 把 231 个 dsh 包锁在 0.1.5-rc.2；下表每个包都在该 commit 上读取了 package.json，并确认 npm 已发布同一版本。

## 能力决策

| 能力 | 决策 | Data Canvas 如何使用 | 包 |
| --- | --- | --- | --- |
| 模型选择与供应商配置 | 复用 | 模型适配、模型发现与模型设置界面全部使用 dsh；Data Canvas 不再自建模型选择。 | `@deepseek-ai/dsh-llm`、`@deepseek-ai/dsh-llm-deepseek`、`@deepseek-ai/dsh-client-ui-model-selection`、`@deepseek-ai/dsh-client-ui-settings-models` |
| skill 管理 | 扩展 | 复用 skill 注册表、tool-skill 与 skill 界面；Data Canvas 实现一个远程 skill provider，把项目规则作为 skill 提供（ADR-14）。 | `@deepseek-ai/dsh-skill`、`@deepseek-ai/dsh-skill-filesystem`、`@deepseek-ai/dsh-tool-skill`、`@deepseek-ai/dsh-client-ui-skill` |
| 工具注册与 PTC 模式 | 扩展 | 复用工具注册表、参数校验、PTC 模式与工具卡片；Data Canvas 注册领域工具，见 tool-catalog.json。 | `@deepseek-ai/dsh-tools`、`@deepseek-ai/dsh-agent-tool-presentation` |
| MCP 客户端 | 复用 | 复用 MCP 客户端接入外部 MCP 服务；Data Canvas 自己对外提供的 MCP 服务属于自建的次要出口（ADR-7）。 | `@deepseek-ai/dsh-mcp-client` |
| 插件与扩展 | 复用 | Data Canvas 能力以插件包形式安装到 dsh，使用 dsh 的插件清单与插件管理界面。 | `@deepseek-ai/dsh-cordis-host-runner`、`@deepseek-ai/dsh-cordis-client-runner`、`@deepseek-ai/dsh-host-plugin-inventory`、`@deepseek-ai/dsh-client-ui-settings-plugins` |
| 审批与权限 | 扩展 | 复用 ask 与 never 审批策略、权限预设与审批界面；Data Canvas 为批量覆盖、删除行与字段等风险工具增加 tools/pre-execute 策略（ADR-8）。 | `@deepseek-ai/dsh-user-approval`、`@deepseek-ai/dsh-permission-presets`、`@deepseek-ai/dsh-client-ui-approval`、`@deepseek-ai/dsh-client-ui-permission-presets` |
| 后台任务与调度 | 扩展 | 长时间批量处理通过 ctx.jobs 注册为后台任务，复用任务控制工具；调度与工作流按需复用。 | `@deepseek-ai/dsh-jobs`、`@deepseek-ai/dsh-jobs-local`、`@deepseek-ai/dsh-tool-jobs`、`@deepseek-ai/dsh-schedule`、`@deepseek-ai/dsh-workflow` |
| 子 agent | 复用 | 按需复用子 agent，包括委派给 Claude Code 或 Codex；二期不依赖。 | `@deepseek-ai/dsh-subagent`、`@deepseek-ai/dsh-subagent-claude-code`、`@deepseek-ai/dsh-subagent-codex` |
| 附件 | 扩展 | 图片字段以 dsh 图片附件交给模型；音频与视频由 Data Canvas 服务端转写与抽帧后以文本与关键帧提供。 | `@deepseek-ai/dsh-attachment`、`@deepseek-ai/dsh-attachment-local`、`@deepseek-ai/dsh-client-ui-attachment` |
| hooks | 复用 | 可直接复用现有 Claude Code hooks；二期不依赖。 | `@deepseek-ai/dsh-hook-protocol`、`@deepseek-ai/dsh-hooks-claude-code` |
| UI slots 与界面扩展 | 扩展 | Data Canvas 插件包通过 slots 贡献领域工具的结果卡片与入口，不改 dsh 自身界面代码。 | `@deepseek-ai/dsh-client-ui-slots`、`@deepseek-ai/dsh-client-ui-renderer` |
| 人类命令 | 扩展 | Data Canvas 可注册不经模型的人类命令，例如切换目标项目。合部署 spike 没有使用人类命令，工具调用由离线模拟模型驱动。 | `@deepseek-ai/dsh-commands` |
| Web 服务器 | 复用 | 本地开发使用默认回环监听；合部署在容器内监听 0.0.0.0 并声明 trustedHosts。 | `@deepseek-ai/dsh-host-webserver` |
| 浏览器连接与鉴权 | 复用 | 由网关代为完成启动令牌交换并在 TLS 后提供访问；dsh 自身的浏览器鉴权保持不变。网关改写 Host 与 Origin 后，dsh 的来源校验不再起作用，由网关先行校验（topology.md 3.2）。 | `@deepseek-ai/dsh-client-connection` |
| 凭据 | 扩展 | 本地开发时模型密钥与 Data Canvas 访问令牌以凭据引用解析，不写入配置明文。合部署时平台付费的模型密钥不进入运行时，由出口代理注入；Data Canvas 作用域令牌以插件每次调用重读的文件交付（topology.md 3.4）。 | `@deepseek-ai/dsh-credentials`、`@deepseek-ai/dsh-credentials-local`、`@deepseek-ai/dsh-authorization` |
| 会话持久化 | 复用 | 会话日志使用 JSONL 持久化到每用户独立的 DSH_HOME 卷；需要集中存储时再实现 SessionPersistence。 | `@deepseek-ai/dsh-session-persistence`、`@deepseek-ai/dsh-session-persistence-jsonl` |
| 沙箱与远程执行 | 复用 | 本地开发沿用 dsh 自带的沙箱。合部署的 Data Canvas 预设不挂载 shell 与宿主文件工具，需要执行代码时走 Data Canvas 的隔离 Python 执行器；dsh 的本地沙箱与 e2b 二期不作为合部署路径（topology.md 3.5、3.6）。 | `@deepseek-ai/dsh-sandbox`、`@deepseek-ai/dsh-sandbox-local`、`@deepseek-ai/dsh-e2b` |
| agent 预设 | 扩展 | Data Canvas 提供一个 agent 预设，用来收窄工具面、控制成本与改善体验；安全边界不依赖预设（topology.md 3.5）。合部署把 includeShippedRoot 与 includeUserRoot 设为 false。 | `@deepseek-ai/dsh-agent-presets` |
| SDK 与 ACP | 复用 | 自动化测试与服务端触发可使用 SDK 或 ACP；二期主路径不依赖。 | `@deepseek-ai/dsh-sdk-client`、`@deepseek-ai/dsh-sdk-jsonrpc-server`、`@deepseek-ai/dsh-sdk-protocol`、`@deepseek-ai/dsh-acp` |
| 工作区注册表 | 复用 | 每个用户运行时有自己的工作区目录；Data Canvas 项目数据只经 API 读写，不映射为本地目录。 | `@deepseek-ai/dsh-workspace` |
| webhook 触发会话 | 复用 | 后续反应式 agent 可用 webhook 运行时由外部事件创建会话；二期不依赖。 | `@deepseek-ai/dsh-webhook` |

合计：复用 12 项，扩展 9 项，自建 0 项。Data Canvas 自建的部分都在 dsh 之外：插件包、远程 skill provider、音视频预处理和网关，归属 04。

## 已核对的关键事实

以下每条都在锁定 commit 的原文中逐字命中。a 至 m 于 2026-09-15 联网核对；n 至 x 于 2026-09-19 在离线保存的锁定版本副本上核对。

| 编号 | 事实 | 来源 |
| --- | --- | --- |
| a | webserver 配置 host 只接受 127.0.0.1 或 0.0.0.0 | [docs/config-catalog.md](https://github.com/deepseek-ai/deepseek-harness/blob/fb2c4b9e698e30edb738bca4cf0618587db7d203/docs/config-catalog.md) |
| b | connection 配置提供 trustedHosts 以声明非回环访问域名 | [docs/config-catalog.md](https://github.com/deepseek-ai/deepseek-harness/blob/fb2c4b9e698e30edb738bca4cf0618587db7d203/docs/config-catalog.md) |
| c | 浏览器鉴权为单进程启动令牌换签名 cookie，cookie 未标 Secure | [packages/client/connection/README.md](https://github.com/deepseek-ai/deepseek-harness/blob/fb2c4b9e698e30edb738bca4cf0618587db7d203/packages/client/connection/README.md) |
| d | 附件原生支持 PNG、JPEG、WebP、GIF，音视频无专门处理 | [packages/attachment/attachment/README.md](https://github.com/deepseek-ai/deepseek-harness/blob/fb2c4b9e698e30edb738bca4cf0618587db7d203/packages/attachment/attachment/README.md) |
| e | MCP 客户端只桥接工具，不支持 resources 与 prompts | [packages/mcp/mcp-client/README.md](https://github.com/deepseek-ai/deepseek-harness/blob/fb2c4b9e698e30edb738bca4cf0618587db7d203/packages/mcp/mcp-client/README.md) |
| f | skill 注册表可汇集远程服务来源 | [packages/skill/skill/README.md](https://github.com/deepseek-ai/deepseek-harness/blob/fb2c4b9e698e30edb738bca4cf0618587db7d203/packages/skill/skill/README.md) |
| g | 插件可在 ctx.commands 注册人类命令，无需模型轮次即可分发 | [docs/architecture.md](https://github.com/deepseek-ai/deepseek-harness/blob/fb2c4b9e698e30edb738bca4cf0618587db7d203/docs/architecture.md) |
| h | 一个 harness home 只有一个匿名标识，没有用户账户隔离 | [packages/identity/anonymous-user-id/README.md](https://github.com/deepseek-ai/deepseek-harness/blob/fb2c4b9e698e30edb738bca4cf0618587db7d203/packages/identity/anonymous-user-id/README.md) |
| i | CLI 不支持 dsh web --host 0.0.0.0 参数 | [packages/client/connection/README.md](https://github.com/deepseek-ai/deepseek-harness/blob/fb2c4b9e698e30edb738bca4cf0618587db7d203/packages/client/connection/README.md) |
| j | SDK 没有中途取消，服务端向客户端的请求尚未实现 | [packages/sdk/client/README.md](https://github.com/deepseek-ai/deepseek-harness/blob/fb2c4b9e698e30edb738bca4cf0618587db7d203/packages/sdk/client/README.md) |
| k | dsh 处于开发预览，会有破坏性变更 | [README.md](https://github.com/deepseek-ai/deepseek-harness/blob/fb2c4b9e698e30edb738bca4cf0618587db7d203/README.md) |
| l | dsh 未经过安全审计 | [SAFETY.md](https://github.com/deepseek-ai/deepseek-harness/blob/fb2c4b9e698e30edb738bca4cf0618587db7d203/SAFETY.md) |
| m | 人类命令只在交互式 CLI 与 Web 界面提供 | [packages/interaction/commands/README.md](https://github.com/deepseek-ai/deepseek-harness/blob/fb2c4b9e698e30edb738bca4cf0618587db7d203/packages/interaction/commands/README.md) |
| n | 默认遥测模式 FEEDBACK_ONLY 只在用户明确提交反馈后上传会话日志前缀，平常的使用不触发上传；导出带每个 harness home 的匿名标识 | [packages/bundle/base/cordis.patch.yml](https://github.com/deepseek-ai/deepseek-harness/blob/fb2c4b9e698e30edb738bca4cf0618587db7d203/packages/bundle/base/cordis.patch.yml) |
| o | 插件包清单 dsh_plugin_packages 默认随 DeepSeek 官方接口的请求发送，可用 enabled 关闭 | [docs/config-catalog.md](https://github.com/deepseek-ai/deepseek-harness/blob/fb2c4b9e698e30edb738bca4cf0618587db7d203/docs/config-catalog.md) |
| p | 本地凭据存储不能对 agent 隐藏密钥；启动环境变量优先于已存储的值，且是启动时的快照 | [packages/credentials/credentials-local/README.md](https://github.com/deepseek-ai/deepseek-harness/blob/fb2c4b9e698e30edb738bca4cf0618587db7d203/packages/credentials/credentials-local/README.md) |
| q | 审批请求不带工具参数；只有单次授权，会话策略只有 ask 与 never | [packages/interaction/user-approval/README.md](https://github.com/deepseek-ai/deepseek-harness/blob/fb2c4b9e698e30edb738bca4cf0618587db7d203/packages/interaction/user-approval/README.md) |
| r | dsh-jobs-local 的后台任务随 harness 进程结束，重启后不保留 | [packages/jobs/jobs-local/README.md](https://github.com/deepseek-ai/deepseek-harness/blob/fb2c4b9e698e30edb738bca4cf0618587db7d203/packages/jobs/jobs-local/README.md) |
| s | 自带预设根默认启用且重名时优先；只有空会话能切换预设；预设是受信配置 | [packages/preset/agent-presets/README.md](https://github.com/deepseek-ai/deepseek-harness/blob/fb2c4b9e698e30edb738bca4cf0618587db7d203/packages/preset/agent-presets/README.md) |
| t | 浏览器 cookie 默认有效 30 天，属性为 HttpOnly 与 SameSite=Strict；dsh 没有登出操作 | [packages/client/connection/README.md](https://github.com/deepseek-ai/deepseek-harness/blob/fb2c4b9e698e30edb738bca4cf0618587db7d203/packages/client/connection/README.md) |
| u | 用户预设根 $DSH_HOME/.agent-presets 与 shell 访问同等信任 | [packages/bundle/web-app/cordis.patch.yml](https://github.com/deepseek-ai/deepseek-harness/blob/fb2c4b9e698e30edb738bca4cf0618587db7d203/packages/bundle/web-app/cordis.patch.yml) |
| v | 创建会话的请求可以指定 agent 预设 | [packages/api/session-controller/src/types.ts](https://github.com/deepseek-ai/deepseek-harness/blob/fb2c4b9e698e30edb738bca4cf0618587db7d203/packages/api/session-controller/src/types.ts) |
| w | 定时提醒跨重启保留，但要有存活的根 agent 才投递 | [packages/schedule/schedule/README.md](https://github.com/deepseek-ai/deepseek-harness/blob/fb2c4b9e698e30edb738bca4cf0618587db7d203/packages/schedule/schedule/README.md) |
| x | 会话持久化的单写者保护只在进程内有效 | [packages/session/session-persistence/README.md](https://github.com/deepseek-ai/deepseek-harness/blob/fb2c4b9e698e30edb738bca4cf0618587db7d203/packages/session/session-persistence/README.md) |

## 各能力的限制

- **模型选择与供应商配置**：每次请求只绑定一个供应商尝试，重试由 dsh-llm-retry 负责。按 dsh 文档，发往 DeepSeek 官方接口的请求默认附带插件包清单 dsh_plugin_packages（claim o），并带每个 harness home 的匿名标识（claim h）。
- **skill 管理**：registry 本身不含 skill 内容，需要 provider 提供。
- **工具注册与 PTC 模式**：工具的规范输出必须是 JSON 值，界面卡片需通过 presentCall 与 presentResult 另行声明。
- **MCP 客户端**：只桥接工具，不支持 MCP resources 与 prompts（claim e）。
- **插件与扩展**：插件即受信代码，获得其所挂载能力的全部权限。合部署里用户能在 dsh 界面修改插件配置，agent 的文件工具能写 DSH_HOME，运行时因此按用户可控对待（topology.md 3.5）。dsh 依赖原生插件 node-addon-require-builtin。只读容器的临时目录为 noexec 时，运行时在加载 HMR 插件时报 --expose-internals is required 并退出，spike 把 /tmp 挂为可执行后恢复；以 --expose-internals 启动 Node 是未测试的替代做法（2026-09-15 spike 调试运行，日志未随交付物保存）。每个挂载的插件须有带名称与版本的 package.json，否则 plugin-package-inventory-deepseek 让所有 DeepSeek 请求以 REQUEST_EXTENSION 失败（2026-09-15 spike 调试运行，日志未随交付物保存）。按 dsh 文档，该插件默认把插件包名称与版本随请求发给 DeepSeek，可配置 enabled: false 关闭（claim o）；spike 没有观察到这个字段。
- **审批与权限**：只有单次授权，审批结果只对当次动作生效；会话策略只有 ask 与 never；缺失应答者时一律拒绝。审批请求不带工具参数，应答者只看到工具名、理由与可选的调用 id（claim q）；Data Canvas 的风险工具要把项目、行数与操作写进理由。
- **后台任务与调度**：后台任务的生命周期归任务控制器与会话所有者管理。dsh-jobs-local 在 harness 进程内运行任务，任务随进程结束，重启后不保留（claim r）；定时提醒跨重启保留，但要有存活的 agent 才投递（claim w）。合部署的空闲回收与崩溃重启会终止运行中的任务，空闲的定义见 topology.md 3.7。
- **子 agent**：委派运行只返回最终答复或失败诊断，不回传过程。
- **附件**：原生支持 PNG、JPEG、WebP、GIF；音视频没有专门处理（claim d）。
- **hooks**：只支持 Claude Code 中有对应含义的 hook。
- **UI slots 与界面扩展**：只能注册到已声明的 slot，注册到未声明的 slot 会在激活时失败。
- **人类命令**：命令只在交互式 CLI 与 Web 界面可用，无界面的演示与 ACP 自动化不提供命令入口。
- **Web 服务器**：host 只接受 127.0.0.1 或 0.0.0.0（claim a）；命令行不支持 --host 0.0.0.0（claim i）。
- **浏览器连接与鉴权**：单进程一个启动令牌换签名 cookie，cookie 未标 Secure（claim c）；需要在 trustedHosts 中声明对外域名（claim b）。启动令牌在进程存活期间可重复使用，dsh 会把带令牌的地址打印到标准输出（packages/client/connection/src/browser-auth.ts、packages/bundle/web-app/src/index.ts）。cookie 默认有效 30 天（cookieMaxAgeDays），签名密钥保存在 DSH_HOME 的凭据文件里，容器重启后已签发的 cookie 仍然有效；dsh 没有登出操作，吊销全部会话要删除该凭据记录并重启（claim t）。
- **凭据**：配置只保存引用，值由 provider 提供。本地凭据存储不能对 agent 隐藏密钥：agent 的工具进程与 dsh 以同一个系统用户运行（claim p）。启动环境变量优先于已存储的值，在产品内只读，并且是启动时的快照，运行中不能更换（claim p）。
- **会话持久化**：单写者约束，同一会话同时只能有一个写入者；这个保护只在进程内有效（claim x），两个进程挂同一个 DSH_HOME 时不起作用，合部署由运行时管理器保证每个 DSH_HOME 只有一个容器。默认遥测模式 FEEDBACK_ONLY 在用户提交反馈后把会话日志前缀上传到 dsh 的遥测端点（claim n），合部署必须关闭。
- **沙箱与远程执行**：文档声明沙箱不能作为不可信负载的唯一安全控制（2026-09-19 复核时没有该出处的离线副本，未再核对）。本地沙箱没有在去掉全部 capability 的容器里测试过；e2b 是外部服务，启用它需要额外放行出口，并把代码与数据交给第三方。npm 11 默认不执行 node-pty、koffi 与 dsh-subprocess-local 的安装脚本，终端与子进程工具需要显式放行这些脚本才可能可用（2026-09-15 spike 构建日志，日志未随交付物保存；工具本身未验证）。
- **agent 预设**：预设是受信配置，授予其所选插件的全部能力（claim s）。浏览器在创建会话时指定预设（claim v）；自带预设根默认启用，重名时优先（claim s）；用户预设根在 DSH_HOME 下，默认启用，dsh 的组合文件注明它与 shell 访问同等信任（claim u）。
- **SDK 与 ACP**：SDK 没有中途取消，服务端向客户端的请求尚未实现（已在锁定版本核对）。
- **工作区注册表**：工作区是文件系统目录，与 Data Canvas 的项目概念不同。
- **webhook 触发会话**：不排队、不去重、不重试，重复投递会产生重复会话。

## 缺口清单

| 编号 | 缺口 | 处理方式 | 归属 |
| --- | --- | --- | --- |
| G1 | 音视频处理 | dsh 附件不处理音频与视频。由 Data Canvas 服务端转写与抽帧（04）。 | DC_P2_04_AGENT_RUNTIME |
| G2 | 每用户隔离 | 一个 harness home 只有一个匿名标识和一个启动令牌，没有用户账户。合部署采用每用户一个运行时加网关（ADR-13）。 | DC_P2_04_AGENT_RUNTIME |
| G3 | dsh cookie 未标 Secure、默认有效 30 天、没有登出 | 网关终止 TLS 并只以 HTTPS 对外，dsh cookie 只由网关在服务端代持；cookieMaxAgeDays 设为 1，每次容器启动轮换签名记录（topology.md 3.4）；必要时向上游提交补丁。 | DC_P2_04_AGENT_RUNTIME |
| G4 | MCP 只有工具 | 对其他 agent 暴露的能力只能是工具，不能依赖 MCP resources 与 prompts。 | DC_P2_04_AGENT_RUNTIME |
| G5 | 工作区即目录 | dsh 工作区是文件系统目录，Data Canvas 项目不映射为目录，插件包只经 API 访问数据。 | DC_P2_04_AGENT_RUNTIME |
| G6 | 开发预览版与未审计 | dsh 声明会有破坏性变更且未经安全审计。锁定精确版本并提交 lockfile，插件包只做薄适配，升级前重跑契约测试。 | DC_P2_04_AGENT_RUNTIME |
| G7 | 命令入口仅限交互界面 | 无界面运行与 ACP 不提供命令入口。00 的 spike 没有使用人类命令；04 若注册人类命令，自动化检查需要通过 Web 界面触发。 | DC_P2_04_AGENT_RUNTIME |
| G8 | 反馈触发的遥测上传 | 默认遥测模式 FEEDBACK_ONLY 在用户提交反馈后把会话日志前缀上传到 harness-telemetry.deepseeksvc.com，内容可含对话与工具结果，导出带每个 harness home 的匿名标识（claim n）。合部署用 DSH_TELEMETRY_DISABLED 或 DSH_TELEMETRY_MODE=DISABLED 关闭，出口限制兜底。 | DC_P2_04_AGENT_RUNTIME |
| G9 | 凭据存储不能对 agent 保密 | agent 的工具进程能读到运行时里的任何密钥（claim p）。平台付费的模型密钥不进入运行时，由出口代理注入并按运行时计量；作用域令牌按 agent 可读设计（topology.md 3.4）。 | DC_P2_04_AGENT_RUNTIME |
| G10 | 后台任务不持久 | 进程内后台任务随 harness 进程结束（claim r），定时提醒要有存活的 agent 才投递（claim w）。空闲回收不得终止运行中的任务，空闲的定义见 topology.md 3.7。 | DC_P2_04_AGENT_RUNTIME |
| G11 | 预设不构成安全边界 | 浏览器在创建会话时指定预设，自带与用户预设根默认启用（claim s、u、v）。合部署关闭这两个预设根，网关拦截预设、插件与设置类 RPC；安全边界是容器加固与网络限制（topology.md 3.5）。 | DC_P2_04_AGENT_RUNTIME |

## 文档链接

- 模型选择与供应商配置：[@deepseek-ai/dsh-llm](https://github.com/deepseek-ai/deepseek-harness/blob/fb2c4b9e698e30edb738bca4cf0618587db7d203/packages/llm/llm/README.md)、[@deepseek-ai/dsh-llm-deepseek](https://github.com/deepseek-ai/deepseek-harness/blob/fb2c4b9e698e30edb738bca4cf0618587db7d203/packages/llm/llm-deepseek/README.md)、[@deepseek-ai/dsh-client-ui-model-selection](https://github.com/deepseek-ai/deepseek-harness/blob/fb2c4b9e698e30edb738bca4cf0618587db7d203/packages/client/ui-model-selection/README.md)、[@deepseek-ai/dsh-client-ui-settings-models](https://github.com/deepseek-ai/deepseek-harness/blob/fb2c4b9e698e30edb738bca4cf0618587db7d203/packages/client/ui-settings-models/README.md)、[子系统文档](https://github.com/deepseek-ai/deepseek-harness/blob/fb2c4b9e698e30edb738bca4cf0618587db7d203/docs/subsystems/llm-streaming.md)
- skill 管理：[@deepseek-ai/dsh-skill](https://github.com/deepseek-ai/deepseek-harness/blob/fb2c4b9e698e30edb738bca4cf0618587db7d203/packages/skill/skill/README.md)、[@deepseek-ai/dsh-skill-filesystem](https://github.com/deepseek-ai/deepseek-harness/blob/fb2c4b9e698e30edb738bca4cf0618587db7d203/packages/skill/skill-filesystem/README.md)、[@deepseek-ai/dsh-tool-skill](https://github.com/deepseek-ai/deepseek-harness/blob/fb2c4b9e698e30edb738bca4cf0618587db7d203/packages/skill/tool-skill/README.md)、[@deepseek-ai/dsh-client-ui-skill](https://github.com/deepseek-ai/deepseek-harness/blob/fb2c4b9e698e30edb738bca4cf0618587db7d203/packages/client/ui-skill/README.md)、[子系统文档](https://github.com/deepseek-ai/deepseek-harness/blob/fb2c4b9e698e30edb738bca4cf0618587db7d203/docs/subsystems/skills.md)
- 工具注册与 PTC 模式：[@deepseek-ai/dsh-tools](https://github.com/deepseek-ai/deepseek-harness/blob/fb2c4b9e698e30edb738bca4cf0618587db7d203/packages/core/tools/README.md)、[@deepseek-ai/dsh-agent-tool-presentation](https://github.com/deepseek-ai/deepseek-harness/blob/fb2c4b9e698e30edb738bca4cf0618587db7d203/packages/core/agent-tool-presentation/README.md)、[子系统文档](https://github.com/deepseek-ai/deepseek-harness/blob/fb2c4b9e698e30edb738bca4cf0618587db7d203/docs/subsystems/tools.md)
- MCP 客户端：[@deepseek-ai/dsh-mcp-client](https://github.com/deepseek-ai/deepseek-harness/blob/fb2c4b9e698e30edb738bca4cf0618587db7d203/packages/mcp/mcp-client/README.md)
- 插件与扩展：[@deepseek-ai/dsh-cordis-host-runner](https://github.com/deepseek-ai/deepseek-harness/blob/fb2c4b9e698e30edb738bca4cf0618587db7d203/packages/extensions/cordis-host-runner/README.md)、[@deepseek-ai/dsh-cordis-client-runner](https://github.com/deepseek-ai/deepseek-harness/blob/fb2c4b9e698e30edb738bca4cf0618587db7d203/packages/extensions/cordis-client-runner/README.md)、[@deepseek-ai/dsh-host-plugin-inventory](https://github.com/deepseek-ai/deepseek-harness/blob/fb2c4b9e698e30edb738bca4cf0618587db7d203/packages/host/plugin-inventory/README.md)、[@deepseek-ai/dsh-client-ui-settings-plugins](https://github.com/deepseek-ai/deepseek-harness/blob/fb2c4b9e698e30edb738bca4cf0618587db7d203/packages/client/ui-settings-plugins/README.md)、[子系统文档](https://github.com/deepseek-ai/deepseek-harness/blob/fb2c4b9e698e30edb738bca4cf0618587db7d203/docs/subsystems/extensions.md)
- 审批与权限：[@deepseek-ai/dsh-user-approval](https://github.com/deepseek-ai/deepseek-harness/blob/fb2c4b9e698e30edb738bca4cf0618587db7d203/packages/interaction/user-approval/README.md)、[@deepseek-ai/dsh-permission-presets](https://github.com/deepseek-ai/deepseek-harness/blob/fb2c4b9e698e30edb738bca4cf0618587db7d203/packages/interaction/permission-presets/README.md)、[@deepseek-ai/dsh-client-ui-approval](https://github.com/deepseek-ai/deepseek-harness/blob/fb2c4b9e698e30edb738bca4cf0618587db7d203/packages/client/ui-approval/README.md)、[@deepseek-ai/dsh-client-ui-permission-presets](https://github.com/deepseek-ai/deepseek-harness/blob/fb2c4b9e698e30edb738bca4cf0618587db7d203/packages/client/ui-permission-presets/README.md)、[子系统文档](https://github.com/deepseek-ai/deepseek-harness/blob/fb2c4b9e698e30edb738bca4cf0618587db7d203/docs/subsystems/approval.md)
- 后台任务与调度：[@deepseek-ai/dsh-jobs](https://github.com/deepseek-ai/deepseek-harness/blob/fb2c4b9e698e30edb738bca4cf0618587db7d203/packages/jobs/jobs/README.md)、[@deepseek-ai/dsh-jobs-local](https://github.com/deepseek-ai/deepseek-harness/blob/fb2c4b9e698e30edb738bca4cf0618587db7d203/packages/jobs/jobs-local/README.md)、[@deepseek-ai/dsh-tool-jobs](https://github.com/deepseek-ai/deepseek-harness/blob/fb2c4b9e698e30edb738bca4cf0618587db7d203/packages/jobs/tool-jobs/README.md)、[@deepseek-ai/dsh-schedule](https://github.com/deepseek-ai/deepseek-harness/blob/fb2c4b9e698e30edb738bca4cf0618587db7d203/packages/schedule/schedule/README.md)、[@deepseek-ai/dsh-workflow](https://github.com/deepseek-ai/deepseek-harness/blob/fb2c4b9e698e30edb738bca4cf0618587db7d203/packages/workflow/workflow/README.md)、[子系统文档](https://github.com/deepseek-ai/deepseek-harness/blob/fb2c4b9e698e30edb738bca4cf0618587db7d203/docs/subsystems/jobs.md)
- 子 agent：[@deepseek-ai/dsh-subagent](https://github.com/deepseek-ai/deepseek-harness/blob/fb2c4b9e698e30edb738bca4cf0618587db7d203/packages/subagent/subagent/README.md)、[@deepseek-ai/dsh-subagent-claude-code](https://github.com/deepseek-ai/deepseek-harness/blob/fb2c4b9e698e30edb738bca4cf0618587db7d203/packages/subagent/subagent-claude-code/README.md)、[@deepseek-ai/dsh-subagent-codex](https://github.com/deepseek-ai/deepseek-harness/blob/fb2c4b9e698e30edb738bca4cf0618587db7d203/packages/subagent/subagent-codex/README.md)、[子系统文档](https://github.com/deepseek-ai/deepseek-harness/blob/fb2c4b9e698e30edb738bca4cf0618587db7d203/docs/subsystems/subagent.md)
- 附件：[@deepseek-ai/dsh-attachment](https://github.com/deepseek-ai/deepseek-harness/blob/fb2c4b9e698e30edb738bca4cf0618587db7d203/packages/attachment/attachment/README.md)、[@deepseek-ai/dsh-attachment-local](https://github.com/deepseek-ai/deepseek-harness/blob/fb2c4b9e698e30edb738bca4cf0618587db7d203/packages/attachment/attachment-local/README.md)、[@deepseek-ai/dsh-client-ui-attachment](https://github.com/deepseek-ai/deepseek-harness/blob/fb2c4b9e698e30edb738bca4cf0618587db7d203/packages/client/ui-attachment/README.md)、[子系统文档](https://github.com/deepseek-ai/deepseek-harness/blob/fb2c4b9e698e30edb738bca4cf0618587db7d203/docs/subsystems/attachment.md)
- hooks：[@deepseek-ai/dsh-hook-protocol](https://github.com/deepseek-ai/deepseek-harness/blob/fb2c4b9e698e30edb738bca4cf0618587db7d203/packages/hooks/hook-protocol/README.md)、[@deepseek-ai/dsh-hooks-claude-code](https://github.com/deepseek-ai/deepseek-harness/blob/fb2c4b9e698e30edb738bca4cf0618587db7d203/packages/hooks/hooks-claude-code/README.md)
- UI slots 与界面扩展：[@deepseek-ai/dsh-client-ui-slots](https://github.com/deepseek-ai/deepseek-harness/blob/fb2c4b9e698e30edb738bca4cf0618587db7d203/packages/client/ui-slots/README.md)、[@deepseek-ai/dsh-client-ui-renderer](https://github.com/deepseek-ai/deepseek-harness/blob/fb2c4b9e698e30edb738bca4cf0618587db7d203/packages/client/ui-renderer/README.md)、[子系统文档](https://github.com/deepseek-ai/deepseek-harness/blob/fb2c4b9e698e30edb738bca4cf0618587db7d203/docs/subsystems/slots.md)
- 人类命令：[@deepseek-ai/dsh-commands](https://github.com/deepseek-ai/deepseek-harness/blob/fb2c4b9e698e30edb738bca4cf0618587db7d203/packages/interaction/commands/README.md)、[子系统文档](https://github.com/deepseek-ai/deepseek-harness/blob/fb2c4b9e698e30edb738bca4cf0618587db7d203/docs/subsystems/commands.md)
- Web 服务器：[@deepseek-ai/dsh-host-webserver](https://github.com/deepseek-ai/deepseek-harness/blob/fb2c4b9e698e30edb738bca4cf0618587db7d203/packages/host/webserver/README.md)、[子系统文档](https://github.com/deepseek-ai/deepseek-harness/blob/fb2c4b9e698e30edb738bca4cf0618587db7d203/docs/subsystems/web-server.md)
- 浏览器连接与鉴权：[@deepseek-ai/dsh-client-connection](https://github.com/deepseek-ai/deepseek-harness/blob/fb2c4b9e698e30edb738bca4cf0618587db7d203/packages/client/connection/README.md)
- 凭据：[@deepseek-ai/dsh-credentials](https://github.com/deepseek-ai/deepseek-harness/blob/fb2c4b9e698e30edb738bca4cf0618587db7d203/packages/credentials/credentials/README.md)、[@deepseek-ai/dsh-credentials-local](https://github.com/deepseek-ai/deepseek-harness/blob/fb2c4b9e698e30edb738bca4cf0618587db7d203/packages/credentials/credentials-local/README.md)、[@deepseek-ai/dsh-authorization](https://github.com/deepseek-ai/deepseek-harness/blob/fb2c4b9e698e30edb738bca4cf0618587db7d203/packages/credentials/authorization/README.md)、[子系统文档](https://github.com/deepseek-ai/deepseek-harness/blob/fb2c4b9e698e30edb738bca4cf0618587db7d203/docs/subsystems/credentials.md)
- 会话持久化：[@deepseek-ai/dsh-session-persistence](https://github.com/deepseek-ai/deepseek-harness/blob/fb2c4b9e698e30edb738bca4cf0618587db7d203/packages/session/session-persistence/README.md)、[@deepseek-ai/dsh-session-persistence-jsonl](https://github.com/deepseek-ai/deepseek-harness/blob/fb2c4b9e698e30edb738bca4cf0618587db7d203/packages/session/session-persistence-jsonl/README.md)、[子系统文档](https://github.com/deepseek-ai/deepseek-harness/blob/fb2c4b9e698e30edb738bca4cf0618587db7d203/docs/subsystems/persistence.md)
- 沙箱与远程执行：[@deepseek-ai/dsh-sandbox](https://github.com/deepseek-ai/deepseek-harness/blob/fb2c4b9e698e30edb738bca4cf0618587db7d203/packages/sandbox/sandbox/README.md)、[@deepseek-ai/dsh-sandbox-local](https://github.com/deepseek-ai/deepseek-harness/blob/fb2c4b9e698e30edb738bca4cf0618587db7d203/packages/sandbox/sandbox-local/README.md)、[@deepseek-ai/dsh-e2b](https://github.com/deepseek-ai/deepseek-harness/blob/fb2c4b9e698e30edb738bca4cf0618587db7d203/packages/e2b/e2b/README.md)、[子系统文档](https://github.com/deepseek-ai/deepseek-harness/blob/fb2c4b9e698e30edb738bca4cf0618587db7d203/docs/subsystems/sandbox.md)
- agent 预设：[@deepseek-ai/dsh-agent-presets](https://github.com/deepseek-ai/deepseek-harness/blob/fb2c4b9e698e30edb738bca4cf0618587db7d203/packages/preset/agent-presets/README.md)
- SDK 与 ACP：[@deepseek-ai/dsh-sdk-client](https://github.com/deepseek-ai/deepseek-harness/blob/fb2c4b9e698e30edb738bca4cf0618587db7d203/packages/sdk/client/README.md)、[@deepseek-ai/dsh-sdk-jsonrpc-server](https://github.com/deepseek-ai/deepseek-harness/blob/fb2c4b9e698e30edb738bca4cf0618587db7d203/packages/sdk/server/README.md)、[@deepseek-ai/dsh-sdk-protocol](https://github.com/deepseek-ai/deepseek-harness/blob/fb2c4b9e698e30edb738bca4cf0618587db7d203/packages/sdk/protocol/README.md)、[@deepseek-ai/dsh-acp](https://github.com/deepseek-ai/deepseek-harness/blob/fb2c4b9e698e30edb738bca4cf0618587db7d203/packages/acp/acp/README.md)
- 工作区注册表：[@deepseek-ai/dsh-workspace](https://github.com/deepseek-ai/deepseek-harness/blob/fb2c4b9e698e30edb738bca4cf0618587db7d203/packages/workspace/workspace/README.md)、[子系统文档](https://github.com/deepseek-ai/deepseek-harness/blob/fb2c4b9e698e30edb738bca4cf0618587db7d203/docs/subsystems/workspace.md)
- webhook 触发会话：[@deepseek-ai/dsh-webhook](https://github.com/deepseek-ai/deepseek-harness/blob/fb2c4b9e698e30edb738bca4cf0618587db7d203/packages/webhook/webhook/README.md)、[子系统文档](https://github.com/deepseek-ai/deepseek-harness/blob/fb2c4b9e698e30edb738bca4cf0618587db7d203/docs/subsystems/webhook.md)
