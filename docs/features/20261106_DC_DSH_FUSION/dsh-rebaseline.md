# DSH 再基线：0.1.5-rc.2 → 0.2.2-rc.1

> 归属：DC_DSH_FUSION · 验收项 F2
> 调研日期：2026-11-06。取代 00 的 `dsh-reuse.md` 与 `topology.md` 中描述 DSH 当前行为的部分；00 的文件保留为 0.1.5-rc.2 的历史基线，不改。
> 核对方式：阅读下表 commit 的源码、文档与升级指南，DSH 没有实际运行过。标 ✔ 的条目由主会话逐字核对；其余由调研子代理在同一 commit 上核对并给出行号。新版本上的第一次实测是 S0 的 spike。

## 1. 版本

| 项 | 旧基线（00） | 本次调研 |
| --- | --- | --- |
| 仓库 | github.com/deepseek-ai/deepseek-harness | 同左 |
| 标签 | dsh-v0.1.5-rc.2 | dsh-v0.2.2-rc.1 |
| Commit | fb2c4b9e698e30edb738bca4cf0618587db7d203（2026-09-10） | fcc0ad462172522aaf5c93a7b2e01f6b9f0b0159（2026-11-04） |
| npm dist-tags | — | `latest` 与 `next` 是 0.2.2-rc.1，`alpha` 是 0.2.2-alpha.3；从未发布过正式版 ✔ |

两个 commit 之间有 9476 个提交、23 个版本 ✔。S0 开工时按 D7 重新锁定：如果那时有更新的 0.2.x rc，先读它的升级指南再决定是否锁定它。

下文链接的基址是 `https://github.com/deepseek-ai/deepseek-harness/blob/fcc0ad462172522aaf5c93a7b2e01f6b9f0b0159/`，表格里只写相对路径。

## 2. 稳定性

| 事实 | 来源 |
| --- | --- |
| 仍是开发者预览：“未来将出现破坏兼容性的变更” ✔ | `README.zh.md` |
| 没有经过安全审计；不要把沙箱当作唯一的安全控制 | `SAFETY.md` 第 7、15 行 |
| 公共 API 仍处于 pre-stable | `AGENTS.md` |
| 2026-09-29 起约 5 周新增 119 份升级指南 ✔ | `docs/upgrade-guide/` |
| 0.2.1-alpha.1 至 0.2.2-rc.1 有 53 项破坏性变更；另有约 24 份指南只在 master 上，尚未进入任何版本 | 各版本的 GitHub Release 说明与升级指南 |
| Web Remote API 的兼容只靠“已有名称只增不改”的评审规则；SDK 写明没有兼容承诺 | `docs/api-gateway.md`；`packages/sdk/protocol/README.md` |
| 要求 Node.js 24.9 以上，不再支持 Node 22 | 升级指南 `v0.2.1-rc.2/node-24` |
| vendored 的 Cordis 改名为 `@deepseek-ai/cordis`，插件里的 import 与 `declare module` 要跟着改 ✔ | `docs/rescope.md` |

## 3. 与 DC 有关的能力变化

| 能力 | 现在的情况 | 对 DC 的意义 | 来源 |
| --- | --- | --- | --- |
| 插件分发 | <ul><li>npm 包用 `engines.dsh` 声明兼容区间，安装与启动时都检查 ✔</li><li>`dsh plugin --profile <p> add` 支持 npm 名、本地路径、tarball、git</li><li>Web 有插件页，可加自定义插件索引</li><li>热更新失败时恢复旧版本</li><li>安装不等于挂载，要先选中 bundle</li></ul> | DC 插件包可以发布到 npm，并声明支持的 DSH 区间 | `docs/user/develop/basic/publish.md` 第 66 行；升级指南 `v0.2.1-alpha.1/experimental-package-composition` |
| 插件能贡献什么 | 工具、策略钩子、skill provider、命令、bundle 内的预设、随插件生命周期存在的 MCP 条目、`@Remote` 接口、设置表单、slots、右键菜单、侧栏面板、右侧标签、文档预览 | 一个 DC 包可以装下适配器、规则 provider、预设与审批策略 | `docs/cookbook/extension-cookbook.md`；`docs/subsystems/slots.md` |
| 插件的浏览器端 | 需要 `dsh.client` 与 `exports["./client"]`；构建预设没有发布，外部包要自己复现 | 在 DSH 界面里做 DC 卡片有持续的维护成本（D5） | `docs/cookbook/adding-a-settings-card.md` §5 |
| 工具 | <ul><li>执行器插件化（native 或 ptc）</li><li>按步准入的条件工具 `register(def, {when})`</li><li>MCP 重连或 skill 重载时，同一步骤中还没开始的调用失败（UNKNOWN_TOOL）</li><li>执行输入带 `agent`、`callId`、`rootCallId` ✔</li></ul> | 原生工具能拿到会话与调用身份（D2） | `packages/core/tools/src/contracts.ts` 第 174 至 224 行；升级指南 `v0.2.1-rc.2/tool-executor-plugins`、`v0.2.1-rc.2/conditional-tools` |
| skill | `ctx.skills.registerProvider` 仍在 ✔；某个来源读不到时其余照常可用，并标为不完整 | ADR-14 的远程规则 provider 路径不变 | `packages/skill/skill/README.md` 第 12、53 行 |
| MCP | 新增 resources 与 URI 模板的按需读取；改用官方 SDK v2；仍不支持 prompts | MCP 出口可以提供只读资源；规则仍走 skill provider | `packages/mcp/mcp-resources/README.md`；`packages/mcp/mcp-client/README.md` |
| 审批 | 只有单次授权，策略只有 ask 与 never，请求不带工具参数；新增可选的 `displayReason`；SDK 能应答审批与提问 | 风险工具要把项目、行数与操作写进理由 | `packages/interaction/user-approval/README.md` 第 165 至 168 行；`packages/sdk/protocol/README.md` |
| 后台任务与定时 | <ul><li>后台任务仍在进程内，随进程结束</li><li>定时任务改为 Host 级（RRULE），Host 在运行就能跨重启保留</li><li>模型的定时工具能读、改、删整个 Host 的任务</li></ul> | 长批处理不能依赖 DSH 的任务跨重启；DC 预设不带定时工具 | `packages/jobs/jobs-local/README.md` 第 144 行；`packages/schedule/schedule/README.md`；升级指南 `v0.2.2-alpha.2/schedule-agent-tools` |
| 预设 | 预设是 profile 中的插件行，可以随 bundle 发布；目录根已删除；Standard 预设带 `plugin_manager` 工具 ✔ | DC 预设随插件包发布，并去掉插件管理类工具 | `packages/preset/agent-preset-registry/README.md` 第 46、99 行；`packages/bundle/web-app/presets/standard.patch.yml` 第 125 至 129 行 |
| 附件 | <ul><li>图片只支持 PNG、JPEG、WebP、GIF；音视频仍不处理</li><li>新增 Office 处理、转 PDF 与 Office 技能</li><li>读图片不再校验所属会话：同一 Host 的存储内全部可读 ✔</li></ul> | 音视频仍由 DC 处理；每用户一个运行时的结论更强 | `packages/attachment/attachment/README.md` 第 118 行；升级指南 `v0.2.1-rc.3/attachment-read-access` 第 16、22 行 |
| 多用户 | 新增 API Gateway 与 remote-access，可按角色给非 owner 的 Peer 做方法级授权；但主体只声明了 owner ✔，唯一的非 owner 策略是实验性 LiveShare 的 share-viewer ✔ | 仍然没有可用的多租户模型 | `packages/typert/protocol/src/types.ts` 第 455 行；`packages/api/remote-access/README.md`；`packages/experimental/liveshare/README.md` |
| DeepSeek 账号 | 可以用 DeepSeek 平台账号登录、按账号余额调用模型，一个 Host 一个账号 ✔ | 本机形态下模型费用可以由用户自己承担（D1） | `packages/credentials/deepseek-account/README.md` |
| Web 服务器 | <ul><li>通配地址在加载时被拒绝 ✔，必须绑定一个具体接口地址</li><li>新增 `--trusted-host`、`--public-url`</li><li>新增原生 TLS；TLS 监听时 cookie 带 Secure ✔</li></ul> | 00 spike 的 `host: 0.0.0.0` 在新版本上启动失败 | `docs/config-catalog.md` 第 1841 至 1849 行；`docs/user/guide/public-deployments.md` 第 25 至 33 行 |
| 浏览器与 API 鉴权 | <ul><li>每个进程一个随机启动令牌，换签名 cookie，有效期 30 天，没有登出</li><li>新增 `/connect?token=&interactions=`，供非浏览器调用方换 API cookie</li></ul> | 合部署网关可以改用 `/connect`（S6） | `packages/client/connection/README.md` 第 41 至 51、83 行 |
| 凭据 | 已存储的文件值优先于启动环境变量（包括容器的 `-e`）✔；仍不能对 agent 隐藏密钥 | 作用域令牌在本机用凭据引用，在合部署用文件交付；平台模型密钥不进运行时 | `packages/credentials/credentials-local/README.md` 第 75 至 80 行 |
| 数据外发 | <ul><li>OTel 仍是 FEEDBACK_ONLY，端点改为 `dsh-otel-collector.deepseeksvc.com` ✔</li><li>新增 `dsh_session_log`，默认开启：走官方 DeepSeek API 时把会话日志增量随请求上传，单个请求最多 8 MiB ✔</li><li>`dsh_plugin_packages` 仍默认开启</li></ul> | D4：DC 插件包默认关闭会话日志上传与插件清单；OTel 保持 DSH 的默认 | `packages/bundle/base/cordis.patch.yml` 第 205 至 225 行；`packages/session/session-log-deepseek/README.md`；`docs/config-catalog.md` |
| web_fetch | 不再屏蔽回环、私网与云元数据地址 ✔ | 合部署必须在网络层限制；DC 预设不带 web_fetch | 升级指南 `v0.2.1-rc.2/web-fetch-private-destinations` |
| UI 嵌入 | 没有 iframe 或 web component 嵌入支持；SameSite=Strict 并拒绝 cross-site 请求，跨站 iframe 很可能无法鉴权（从代码推断）；窄屏与手机布局已支持 | D5；S0 的 Q7 探测同站嵌入 | `packages/client/connection/src/browser-auth.ts`；`packages/client/connection/src/api-request-trust.ts`；`packages/client/ui-layout/README.md` |
| 沙箱与远程执行 | e2b 已移除；新增 SSH 远程工作区；本地沙箱只管文件不管网络；容器后端尚未决定 | 合部署的安全边界仍是容器与网络 | `docs/subsystems/sandbox.md`；`packages/ptc-runtime/ptc-runtime/README.md` |
| headless、SDK、ACP | <ul><li>SDK 能应答审批与提问，仍不能中途取消</li><li>headless 从 stdin 读任务、输出 JSON 事件</li><li>ACP 支持每会话的 MCP 服务器与 HTTP 头</li></ul> | 用于插件包的自动化检查，不作为产品主路径 | `packages/sdk/client/README.md`；`packages/acp/acp/README.md` |

## 4. 00 的事实与缺口复核

00 的 `dsh-reuse.md` 记录了 24 条事实（a 至 x）与 11 个缺口（G1 至 G11）。结论：

- 事实：12 条成立，11 条变化，1 条失效。
- 缺口：4 条成立，7 条变化或部分变化。

| 编号 | 结论 | 现状 | 来源 |
| --- | --- | --- | --- |
| a | 变化 | `host` 接受任意具体的本机 IP；通配地址在加载时被拒绝；新增 `tls` ✔ | `docs/config-catalog.md` 第 1841 至 1849 行 |
| b | 成立 | `trustedHosts` 仍在连接配置上；监听地址本身也被信任；命令行有 `--trusted-host` | `docs/config-catalog.md` 第 488 至 493 行 |
| c | 变化 | 仍是每个进程一个启动令牌换签名 cookie；只有 DSH 自己监听 TLS 时 cookie 才带 Secure；新增 `/connect` | `packages/client/connection/README.md` 第 41 至 51 行 |
| d | 成立 | 图片四种格式；音视频没有专门处理 | `packages/attachment/attachment/README.md` 第 118 行 |
| e | 变化 | MCP 新增 resources 的按需读取；prompts 与订阅仍不支持 | `packages/mcp/mcp-resources/README.md` |
| f | 成立 | skill 注册表仍汇集本地目录、插件数据与远程服务 ✔ | `packages/skill/skill/README.md` 第 12 行 |
| g | 成立 | 命令注册在 `ctx.commands`，不经模型轮次分发 | `docs/architecture.md` 第 155 行 |
| h | 成立 | 每个 home 一个匿名标识，只有 owner 主体 ✔ | `packages/identity/anonymous-user-id/README.md`；`packages/typert/protocol/src/types.ts` 第 455 行 |
| i | 成立 | 通配的 `--host` 仍不支持；新增 TLS 与 `--public-url` 等参数 | `docs/cli-help.md` 第 184 至 208 行 |
| j | 变化 | SDK 的服务端向客户端请求（审批、提问）已实现；仍不能中途取消 | `packages/sdk/client/README.md`；`packages/sdk/protocol/README.md` |
| k | 成立 | 开发者预览，会有破坏性变更 ✔ | `README.md` |
| l | 成立 | 未经安全审计 | `SAFETY.md` 第 7 行 |
| m | 部分变化 | ACP 仍没有命令入口；SDK `run()` 能执行 4 个内建命令，不能执行插件命令 | `packages/sdk/server/README.md` 第 38 至 42 行 |
| n | 成立（端点变了） | 默认仍是 FEEDBACK_ONLY；端点改为 `dsh-otel-collector.deepseeksvc.com` ✔ | `packages/bundle/base/cordis.patch.yml` 第 205 至 225 行 |
| o | 成立 | `dsh_plugin_packages` 仍默认开启；插件缺少包名时不再让请求失败 | `docs/config-catalog.md`；`packages/llm/plugin-package-inventory-deepseek/README.md` |
| p | 变化 | 已存储的值优先于环境变量 ✔；仍不能对 agent 隐藏密钥 | `packages/credentials/credentials-local/README.md` 第 75 至 80 行 |
| q | 成立 | 单次授权，ask 与 never，请求不带工具参数；新增 `displayReason` | `packages/interaction/user-approval/README.md` 第 165 至 168 行 |
| r | 成立 | 后台任务在进程内；生命周期写入会话日志 | `packages/jobs/jobs-local/README.md` 第 144 行 |
| s | 变化 | 预设改为 profile 插件行，不扫描目录；仍只能在空会话上切换；仍不是安全边界 | `packages/preset/agent-preset-registry/README.md` |
| t | 成立（Secure 见 c） | 30 天，HttpOnly，SameSite=Strict，没有登出 | `packages/client/connection/README.md` 第 43、83 行 |
| u | 失效 | 用户预设目录根已删除；同等信任面变成 `plugin_manager`，它在 Standard 预设里 ✔ | `packages/boot/plugin-manager/README.md`；`packages/bundle/web-app/presets/standard.patch.yml` |
| v | 成立 | 创建会话的请求可以指定 `agentPreset` | `packages/api/session-controller/src/types.ts` |
| w | 变化 | 定时任务改为 Host 级，Host 在运行即可，不需要存活的 agent | `packages/schedule/schedule/README.md` |
| x | 变化 | JSONL 会话持久化用 flock 跨进程加锁；需要原生 addon，NFSv3 上不可靠 | `packages/session/session-persistence-jsonl/README.md` |
| G1 | 成立 | 音视频处理仍由 DC 负责 | 同 d |
| G2 | 成立 | 用户隔离仍需每用户一个运行时 | 同 h；升级指南 `v0.2.1-rc.3/attachment-read-access` ✔ |
| G3 | 部分变化 | DSH 自己监听 TLS 时 cookie 带 Secure；30 天与没有登出不变；网关可以用 `/connect` | 同 c、t |
| G4 | 变化 | 工具加按需读取的资源；prompts 仍不支持 | 同 e |
| G5 | 成立 | 工作区仍是目录列表 | `packages/workspace/workspace/README.md` |
| G6 | 成立 | 开发预览与未审计的声明不变；包结构持续变动 | 同 k、l |
| G7 | 部分变化 | API 调用方可以经 `/connect` 调用 `commands.execute`，是否属于支持的自动化路径未写明 | `packages/interaction/commands/src/index.ts` 第 360 行 |
| G8 | 变化 | 遥测端点变了；新增默认开启的 `dsh_session_log`（旧缺口没有覆盖）✔ | 同 n；`packages/session/session-log-deepseek/README.md` |
| G9 | 成立（新风险） | 密钥仍可被 agent 读取；用户存的值会覆盖注入的环境变量 | 同 p |
| G10 | 任务成立，定时变化 | 后台任务随进程结束；定时任务要求 Host 在运行 | 同 r、w |
| G11 | 变化 | 两个预设目录根不存在了；DC 预设要去掉插件管理类工具，合部署网关拦截插件与预设类 RPC | 同 s、u |

00 能力决策表中的包名变化：
- `@deepseek-ai/dsh-agent-presets` 拆成 `dsh-agent-preset-registry` 与 `dsh-agent-preset`。
- `@deepseek-ai/dsh-e2b` 已删除，由 `packages/ssh/*` 作为远程执行的替代。
- hooks 与 webhook 的 npm 名不变，挪进了 `packages/experimental/`。
- 其余包名都还在。

## 5. 合部署设计在 S6 要重写的部分

00 `topology.md` 第 3 节中下列内容不再适用，S6 在当时的 DSH 版本上重做 spike 并重写：

| 段落 | 原内容 | 现状 |
| --- | --- | --- |
| 3.1 | 运行时镜像 | 需要 Node 24.9 以上 |
| 3.2 | 网关在服务端以 `GET /?token=` 换取并代持 cookie | 可以改用 `/connect`，或让 DSH 自己监听 TLS |
| 3.4 | 环境变量优先、启动时快照 | 已存储的值优先；作用域令牌仍用文件交付 |
| 3.5 | 把 includeShippedRoot 与 includeUserRoot 设为 false | 这两个开关已不存在；改为 DC 预设去掉插件管理、插件市场、定时与 web_fetch 工具，网关拦截插件与预设类 RPC，并重新设计“非 DC 预设建会话必须失败”的反向测试 |
| 3.6 | 关闭 OTel 遥测 | 同时关闭 `dsh_session_log` 与 `dsh_plugin_packages`；`web_fetch` 能访问私网，运行时网络必须只通 DC 内部 API 与出口代理 |
| spike | `spikes/dsh-codeploy` 绑定 `0.0.0.0`，peer 依赖 0.1.5-rc.2 | 在新版本上不能直接复用 |

## 6. 未核实项

下列事项在阅读中无法确认，大部分由 S0 的 spike 回答（编号见 DESIGN.md 的 S0 一节）：

- 原生工具执行输入中，`agent` 上会话 id 的稳定取法（Q1）。
- pre-execute 策略能否按参数决定 ask，并显示 `displayReason`（Q2）。
- 工具结果里的图片能否作为图片附件交给模型（Q3）。
- 新版本 skill 名的校验规则（Q4）。
- bundle 补丁能否覆盖其他行的默认值，例如 `session-log-deepseek` 的 `enabled`（Q5）。
- 经 MCP 调用时 DSH 会传哪些元数据（Q6）。
- 同站 iframe 能否嵌入 DSH 界面（Q7）。
- 以下几项 S0 不回答，留给 S6 或以后：
  - 预设能否锁定模型；
  - 启动令牌能否通过配置指定（代码里是随机生成）；
  - 外部 bundle 怎样向浏览器暴露自己的 `@Remote` 命名空间；
  - agent 创建的插件在重启后是否保留；
  - 会话深链 URL 的形式，这会影响 D5 的“在 DSH 中打开”。
