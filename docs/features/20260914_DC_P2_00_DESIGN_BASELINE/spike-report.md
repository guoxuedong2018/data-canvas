# 合部署 spike 报告

> 归属：DC_P2_00_DESIGN_BASELINE 验收 F6，验证 ID `spike-codeploy-check`。代码在 `spikes/dsh-codeploy/`，说明见该目录的 README。本报告的数据来自 2026-09-15 的完整运行，原始结果与界面截图在 `spike-evidence/`。
> 2026-09-19 按安全评审收窄了结论，新增 1.1 与发现 10 至 13，改了检查项表、第 2 至 4 节与发现 1、2、4、6 的措辞。spike 没有重跑，数据仍是 2026-09-15 的。

## 1. 结论

F6 要求的 5 个检查项全部通过，最终版本的脚本连续运行两次结果一致。spike 在 deepseek-harness 0.1.5-rc.2 上验证了三件事：

- 访问路径：网关登录、服务端启动令牌交换、cookie 代持、改写后的 Host 与 Origin 在 trustedHosts 下被 dsh 接受、HTTP 与 WebSocket 转发。
- 插件工具经模拟的作用域令牌读到项目字段与行。
- 两个用户在会话、cookie、凭据文件、卷与数据令牌上分开。

topology.md 第 3 节的其余部分没有被 spike 覆盖，网络隔离等几项的证据偏弱，见 1.1。正式实现需要处理第 5 节的发现，其中直接影响 04 的有：运行时临时目录必须可执行、每个挂载的插件必须带名称与版本的包清单、合部署要用限定工具集的 agent 预设、原生依赖的安装脚本需要显式放行或确认不用、关闭 dsh 遥测、启动令牌不经容器日志传递。

| 检查项 | 结果 | 关键证据 |
| --- | --- | --- |
| C1 网关以登录用户身份打开 dsh 界面 | 通过 | 未登录访问页面被 302 到登录页，未登录调用 API 得 401，错误密码得 401。登录后经网关拿到 dsh 首页（含 `__DSH_BOOT__`），`settings/describe` 返回 200。检查的那个首页响应里没有 dsh 的 cookie。真实浏览器经网关打开的界面见 `spike-evidence/dsh-ui-through-gateway-alice.png`，页面加载时访问的 7 个 /api 路径最后一次状态都是 200。登录方式是 spike 的简化做法，见发现 11。 |
| C2 启动令牌交换 | 通过 | 网关在服务端请求 `/?token=`，得到 303 和带 HttpOnly、SameSite 的 cookie，没有 Secure 属性。不带 cookie 调用 /api 得 401，错误令牌得 401。cookie 名由请求的 authority 派生，换成回环 authority 重放得 401。alice 运行时的同一个启动令牌在本次运行中被成功交换了三次，网关一次，探测脚本两次。容器日志里的令牌由 spike 的入口脚本脱敏，没有明文；dsh 自己会把它打印到标准输出，见发现 12。 |
| C3 trustedHosts 生效 | 通过 | 以下探测都由 `gateway/probe.mjs` 在网关容器内直接发给运行时，不经过网关的转发。带 cookie、Host 为声明过的 `dsh-alice:3080` 时得 200。Host 未声明时仍能换到 cookie，但 /api 被信任围栏拒绝，得 403。Origin 与 Host 一致时得 200，外来 Origin 与 cross-site 标记都得 403。这说明 dsh 自身会拒绝；网关原型不校验来源就改写，见 1.1。 |
| C4 插件工具经作用域令牌读到项目字段与行 | 通过 | 经网关新建会话并发送提示词，模型可见 `dc_get_project` 与 `dc_query_rows`。`dc_query_rows` 的工具结果含字段“品牌”和行 SP-A-001。令牌范围外的项目返回 403 project_out_of_scope。网关审计各有一条放行与拒绝记录。作用域令牌由网关原型签发并校验，声明为一个项目、只读、有效期 900 秒、行数上限 50；被反例验证过的只有项目范围，见 1.1。 |
| C5 两个用户的运行时互相隔离 | 通过 | alice 能列出自己的会话，bob 的会话列表为空。alice 的 cookie 在 bob 的运行时上得 401，改成 bob 的 cookie 名也得 401。bob 的令牌读 alice 的项目得 403，读自己的项目成功。两个运行时的凭据文件不同，家目录卷互不挂载。从 alice 的运行时解析不到 dsh-bob、公网域名与 host.docker.internal 这几个名称，四次探测都是 EAI_AGAIN；能访问网关的作用域 API。没有按 IP 探测，也没有 bob 到 alice 方向的探测，见 1.1。 |

### 1.1 没有覆盖或证据偏弱的部分

没有覆盖：

- topology.md 3.2 的登录交接与运行时管理器。spike 的网关自己收账号密码登录（发现 11），运行时是 compose 里固定的两个，启动令牌经每用户卷交接。
- 3.3 的卷加密与带历史会话的恢复启动，3.4 的密钥存储与出口代理注入模型密钥，3.5 的限定预设（spike 用的是默认的 standard 预设），3.6 的出口代理，3.7 的按需启动、空闲回收与崩溃重启。
- 运行时到 Data Canvas 的直连路径。Data Canvas 现在没有作用域令牌，spike 在网关内部端口模拟了作用域 API，运行时访问不到 Data Canvas。
- 真实模型、终端与子进程类工具（发现 3），以及经浏览器界面完成一整轮对话。C4 与 C5 的提示词经 HTTP 接口发送，工具结果读自 mock-llm 的请求日志。

证据偏弱：

- **来源校验。** C3 里外来 Origin 与 cross-site 标记的探测没有经过网关。网关原型的 `upstreamHeaders`（`gateway/server.mjs`）不校验来源，丢弃 origin 与 sec-fetch-site 后一律写入运行时的 authority。按代码，外来 Origin 经网关会被改写并放行；没有检查项覆盖这条路径。
- **网络隔离。** 四个反向探测的目标是 dsh-bob、registry.npmjs.org、host.docker.internal 的 3190 与 5432 端口，结果都是 EAI_AGAIN，即名称解析失败，没有一次按 IP 发起连接。探测只从 alice 的运行时发出，没有 bob 到 alice 方向。Data Canvas 由检查脚本在宿主机上启动，数据库按脚本默认值经宿主机的 5432 端口访问，两者都不在 compose 网络里。alice 的运行时还能访问 mock-llm（模型请求到达了它），按配置也能访问网关的公开端口 8080（未探测）。
- **mock-llm 同时连接两个运行时网络。** 它的 `/__log` 不鉴权，返回两个用户的模型请求摘要与工具结果，任一运行时按配置都能读到对方的内容；检查脚本没有从运行时读过它。这是夹具的缺陷。正式的出口代理同样同时连接各运行时网络，必须按运行时鉴权，并且不保留跨租户状态。
- **作用域令牌。** 反例只覆盖项目范围：alice 自己的范围外项目，以及 bob 读 alice 的项目。伪造签名、过期、写操作、行数上限（夹具最多 3 行，上限 50）、令牌与运行时的绑定都没有执行过；去掉签名校验，检查仍会通过。网关只把令牌里的 runtime 写进审计日志，不用它做判断，scope 没有被读取；`tokenIsScoped` 断言不检查 scope 与 maxRows。`dc_get_project` 只确认了对模型可见，没有被调用。
- **单向检查。** cookie 只试了把 alice 的拿到 bob 的运行时上。bob 的会话列表是在 bob 建会话之前读取的，alice 看不到 bob 的会话这一方向没有检查。数据令牌只试了 bob 读 alice 的项目，断言只要求结果含 403，实际值是 project_out_of_scope。
- **C1。** dsh 的 cookie 是否下发给浏览器只检查了一个首页响应；网关对 HTTP 转发响应统一删除 Set-Cookie，对 WebSocket 升级路径原样转发上游响应头。“7 个 /api 路径”记录的是每个路径最后一次的状态。
- **Q2。** Q2 不计入退出码，退出码只看 C1 到 C5。找不到 Chrome 或宿主机端口不通时浏览器子项记为通过，本次运行没有跳过。原始握手保持的 5 秒内网关记录发往运行时 0 字节。未登录的 WebSocket 升级被拒与带 `?token=` 的请求被拒这两条路径代码里有，本次运行没有触发。
- **容器加固。** 只读根文件系统、去掉 capability、禁止提权与资源上限由 docker inspect 记在 `result.json` 的 `facts.containers`，没有断言，也没有行为测试。网关与 mock-llm 没有禁止提权与资源上限。运行时可写的范围是整个 /home/node 卷、/launch 与可执行的 /tmp。

## 2. 运行环境

| 项 | 值 |
| --- | --- |
| Docker | 28.3.2，compose 2.38.2-desktop.1 |
| dsh | 0.1.5-rc.2，由 `dsh-runtime/package-lock.json` 锁定，231 个 dsh 子包均为该版本 |
| 容器内 Node | v24.21.0 |
| 运行时镜像 | `result.json` 记录 141750168 字节，约 135 MiB；解压后 738 MB 这个数值没有保存出处 |
| Data Canvas | 由检查脚本在 3190 端口启动，连接隔离数据库 data_canvas_p2_baseline |
| 模型 | 离线模拟接口 mock-llm，不访问任何真实模型，不使用真实密钥 |
| 一次完整检查 | 78 至 80 秒，含启动 Data Canvas、建测试项目、构建镜像、全部检查与拆除 |

## 3. 实现要点

- **隔离单元**：每个用户一个运行时容器，各自的 DSH_HOME 卷，以 node 用户运行，根文件系统只读，去掉全部 capability，禁止提权，CPU 2 核、内存 1.5 GiB、进程数 512。这些值由 docker inspect 记录，没有断言与行为测试，见 1.1。
- **网络**：每个运行时在自己的网络上，compose 把这两个网络声明为 internal。网关同时连接两个运行时网络与外部网络；mock-llm 也同时连接两个运行时网络，不连接外部网络。
- **访问路径**：浏览器只和网关通信。网关把 Host 改写为运行时声明过的 authority，把 Origin 改为同一 authority，丢弃 sec-fetch-site 头，附上代持的 dsh cookie 后转发 HTTP 与 WebSocket。网关原型不校验来源，见 1.1。dsh 返回 401 时网关重新交换一次令牌，这条路径本次运行没有触发。
- **作用域令牌**：网关用 Data Canvas 账号登录后签发短期令牌，写入该用户运行时只读挂载的目录。插件每次调用都重新读取令牌，再经网关内部端口访问 Data Canvas。Data Canvas API key 只保存在网关内存中。这组接口模拟的是 04 要做进 Data Canvas 的作用域 API，Data Canvas 现在没有这种令牌。
- **插件挂载**：`dsh --profile web --patch runtime.patch.yml`，插件以本地路径 `./plugin/index.mjs` 插入，没有使用 `dsh plugin add`，也没有使用人类命令。插件目录里放了带名称与版本的 package.json，原因见发现 2。

## 4. topology.md 待验证问题的答案

| 编号 | 问题 | 答案 |
| --- | --- | --- |
| Q1 | 网关改写 Host 与 Origin 后，dsh 是否接受代持的 cookie | 接受。前提是改写后的 Host 在 trustedHosts 中，Origin 与 Host 一致。网关原型还丢弃 sec-fetch-site 头；按 dsh 源码只有 cross-site 标记会被拒绝，dsh 界面发给网关的请求是同源的，这一步对正常流量没有必要。正式网关先校验来源再改写，见 topology.md 3.2。 |
| Q2 | /api/remote.mux 的 WebSocket 能否经网关稳定转发 | 能建立连接并收发数据。原始握手得 101 并保持 5 秒不断开，期间客户端没有发送数据；真实浏览器经网关建立 mux 连接并收到 3 帧，网关记录发往运行时 373 字节、发往浏览器 2327 字节。该项不在必过检查里。整轮对话的事件流与长时间稳定性未测。 |
| Q3 | 两个用户的运行时是否完全隔离 | 会话、cookie、凭据文件、卷与数据令牌五个层面有实测证据，多为单向，见 1.1。网络层面只证明了从 alice 的运行时解析不到对方与外部的名称，没有按 IP 探测，结论留给 04 的 codeploy-isolation。 |
| Q4 | 运行时容器冷启动耗时 | `spike-evidence/result.json` 记录的是最后一次运行（2026-09-15T15:25:12Z 开始）：从入口脚本启动到 dsh 打印启动地址，alice 为 3296 毫秒，bob 为 3281 毫秒，即 3.28 至 3.30 秒；从 compose up 到网关健康且两个运行时的就绪文件出现为 5599 毫秒，含脚本的轮询间隔。打印启动地址不代表可用，之后插件树还在加载，检查脚本为此再等 8 秒并确认容器仍在运行。测量条件：镜像已构建，两个容器同时启动，卷是空的；带历史会话的恢复启动没有测。 |
| Q5 | 作用域令牌如何在不重启运行时的情况下续期 | spike 未验证续期策略。插件每次调用重新读取令牌文件，所以轮换令牌不需要重启运行时；这一点来自阅读 `plugin/index.mjs`，检查脚本没有在轮换后再发起工具调用。令牌应以文件交付，不用环境变量，原因见 topology.md 3.4。续期时机由 04 决定。 |
| Q6 | 插件包以 dsh plugin 安装还是以补丁挂载本地包 | 补丁插入本地路径在容器内可用；本地开发拓扑下的同一做法没有在 spike 中运行。建议 04 把插件发布为 npm 包，再用补丁行按包名插入。 |

## 5. 发现

1. **运行时临时目录必须可执行。** dsh 的模块加载器会把原生插件 node-addon-require-builtin 放到临时目录再加载。Docker 的 tmpfs 默认带 noexec，结果是 dsh 打印启动地址后在加载 HMR 插件时退出。spike 把 /tmp 挂为可执行的 tmpfs 后恢复正常。原生插件这一成因是调试时的判断，本次复核没有可核对的源码副本；能核对的是失败运行里 HMR 插件报 `--expose-internals is required`。04 可以保留这种挂载；以 `--expose-internals` 启动 Node，或把 TMPDIR 指到可写可执行的卷上，是未经测试的替代做法。
2. **每个挂载的插件都必须有带名称与版本的 package.json，并且按 dsh 文档这份清单默认会发给模型供应商。** 缺少名称或版本时，基础组合里的 plugin-package-inventory-deepseek 让每次模型请求都在发出前失败，错误码 REQUEST_EXTENSION，会话看起来只是没有回复。它从插件文件向上找最近的 package.json 这条规则，本次复核没有找到可核对的源码副本。按 `packages/llm/llm-deepseek/README.md` 与 `docs/config-catalog.md`，它默认把全部插件包的名称与版本作为 `dsh_plugin_packages` 附在发往 DeepSeek 官方接口的请求里；mock-llm 不记录请求的顶层字段，spike 没有观察到这个字段。04 的插件包必须带完整清单；是否向模型供应商暴露插件清单由 04 决定，可以用该插件的 `enabled: false` 关闭。
3. **原生依赖的安装脚本没有执行。** 镜像里的 npm 11.19 默认不执行未放行的安装脚本，node-pty、koffi、dsh-subprocess-local、protobufjs、@google/genai 五个包的脚本被跳过。dsh web 能启动，C1 到 C5 全部通过，但终端与子进程类工具没有被使用，也没有被验证。04 需要二选一：放行这些脚本，或者确认合部署预设不暴露这些工具。
4. **默认预设给模型暴露 29 个工具。** 模型请求里带 29 个工具，其中 2 个是 Data Canvas 插件工具。`result.json` 只记录数量与 dc_ 开头的工具名；standard 预设含 shell 与文件工具这一点来自 dsh 的预设文件 `packages/preset/agent-presets/presets/standard/agent.cordis.yml`（tool-bash、tool-fs 等）。04 必须提供限定预设并在 codeploy-isolation 中验证。预设本身不构成安全边界，见 topology.md 3.5。
5. **新会话会多一次模型请求。** 会话标题插件在第一条提示词后单独请求模型生成标题，模拟接口记录到了这次请求。04 需要评估成本，决定关闭或改用小模型。
6. **监听 0.0.0.0 时，dsh 自动信任本机网卡的 IP。** 按 dsh 源码（`packages/bundle/web-app/src/index.ts`），能访问到容器 IP 的对端可以通过 Host 检查，但仍然需要 cookie；spike 没有用 IP 作 Host 探测过。每用户独立的内部网络是为了让其他运行时到不了这个 IP。spike 只验证了名称解析不到，没有按 IP 探测，04 需要补上。
7. **本机 Docker Desktop 的 API 代理在启动容器时卡住。** 守护进程本身正常，经原始套接字可以启动容器，所以检查脚本支持 `SPIKE_DOCKER_HOST`。这不是 dsh 的问题；本次运行的端口发布仍然可用，但拆除环境后 Docker Desktop 仍占着宿主机 8480 端口的转发，重启 Docker Desktop 后释放。
8. **仓库的 docker-compose.yml 引用的 Dockerfile 已被删除。** `APP-META/docker-config/Dockerfile` 在提交 dbaa938 中删除，现有 compose 无法构建 Data Canvas 镜像。合部署需要容器化 Data Canvas 时由 03 或 04 恢复，这两个需求的 scope 都包含该目录。
9. **仓库的 .gitignore 忽略所有未跟踪的 package.json。** 第 71 行是一条裸的 `package.json` 规则，新目录里的 package.json 无法提交，spike 因此把两个清单存为 `runtime.package.json` 与 `plugin.package.json`，构建镜像时再复制为 package.json。04 的插件包 `agent/dsh-datacanvas/package.json` 会遇到同样的问题。.gitignore 在 01 的 scope 内，建议 01 收窄这条规则。
10. **dsh 默认开启由反馈触发的遥测。** 基础组合 `packages/bundle/base/cordis.patch.yml` 里 session-telemetry-otel 的默认模式是 FEEDBACK_ONLY，默认上报地址是 `https://harness-telemetry.deepseeksvc.com/v1/logs`。按该文件的说明，只有用户在 dsh 界面明确提交反馈后才上传一段会话日志前缀，平常的使用不触发上传；导出带每个 harness home 的匿名标识。按 `apps/cli/reference/README.md`，导出可以包含消息文本、工具参数与结果，所以可能带出项目数据。spike 的运行时镜像用 `DSH_TELEMETRY_DISABLED=1` 与 `DSH_TELEMETRY_MODE=DISABLED` 关掉了它，此前的文档没有记录这一点。合部署必须关闭遥测，出口限制作为兜底。
11. **网关登录是 spike 的简化做法。** `gateway/server.mjs` 的登录接口自己接收用户的 Data Canvas 账号密码并调用 `/api/auth/login`，再为每个用户创建一个不限范围、有效期 1 天的 Data Canvas API key 保存在内存里，退出登录与拆除环境都不吊销它。检查脚本建夹具时也为每个账号创建一个 1 天的 API key。目标设计不这样做，见 topology.md 3.2 的登录交接与 3.4 的作用域令牌。
12. **dsh 把启动令牌打印到标准输出。** `packages/bundle/web-app/src/index.ts` 用 console.log 输出带令牌的启动地址，令牌在进程存活期间可重复使用。spike 的入口脚本 `dsh-runtime/entrypoint.mjs` 在转发输出前把令牌脱敏，并把令牌写到每用户卷里交给网关；C2 的“日志没有明文”检查到的是这个入口脚本的效果。目标设计不从容器日志读取令牌，否则明文会留在容器日志文件里，见 topology.md 3.2。
13. **发现 1 与发现 2 的证据没有随交付物保存。** 两条都来自调试阶段失败的运行：发现 1 对应 HMR 插件的报错，发现 2 对应模型请求数为零，这些运行的日志没有放进 `spike-evidence/`。发现 3 里被跳过的安装脚本来自镜像构建日志，同样没有保存；`dsh-runtime/package-lock.json` 能核对的是这五个包带安装脚本。

## 6. 复现

前置条件与环境变量见 `spikes/dsh-codeploy/README.md`。本次运行在本机使用了镜像源与原始套接字：

```bash
SPIKE_DOCKER_HOST=unix://$HOME/Library/Containers/com.docker.docker/Data/docker.raw.sock SPIKE_NODE_IMAGE=docker.1ms.run/node:24-bookworm-slim SPIKE_NPM_REGISTRY=https://registry.npmmirror.com node spikes/dsh-codeploy/check.mjs --evidence /tmp/dsh-codeploy-evidence
```

网络条件正常的环境直接运行：

```bash
node spikes/dsh-codeploy/check.mjs
```

脚本输出每个检查项的 PASS 或 FAIL，C1 到 C5 全部通过时退出码为 0。证据目录中的 `result.json` 记录每个断言的实际值，`compose-logs.txt` 是脱敏后的全部容器日志。随 FRS 包保存的 `spike-evidence/` 只有 `result.json` 与界面截图，`compose-logs.txt` 没有一并保存，第 7 节的摘录来自它。

## 7. 日志摘录

以下摘自本次运行的容器日志，时间戳为 UTC，令牌已脱敏：

```text
gateway-1 | {"t":"2026-09-15T15:25:29.044Z","event":"gateway-login-rejected","email":"a@test.com","dcStatus":401}
gateway-1 | {"t":"2026-09-15T15:25:29.516Z","event":"scoped-token-provisioned","email":"a@test.com","runtime":"dsh-alice:3080","projects":["spike-alice-in-scope"],"ttlSeconds":900,"maxRows":50}
gateway-1 | {"t":"2026-09-15T15:25:29.516Z","event":"gateway-login","email":"a@test.com","runtime":"dsh-alice:3080"}
gateway-1 | {"t":"2026-09-15T15:25:29.998Z","event":"scoped-token-provisioned","email":"b@test.com","runtime":"dsh-bob:3080","projects":["spike-bob-project"],"ttlSeconds":900,"maxRows":50}
gateway-1 | {"t":"2026-09-15T15:25:29.998Z","event":"gateway-login","email":"b@test.com","runtime":"dsh-bob:3080"}
gateway-1 | {"t":"2026-09-15T15:25:30.486Z","event":"dsh-token-exchange","runtime":"dsh-alice:3080","status":303,"location":"/","cookieNamePrefix":"dsh-auth-","attributes":["Max-Age","Path","Expires","HttpOnly","SameSite"],"secureAttribute":false,"forced":false}
gateway-1 | {"t":"2026-09-15T15:25:31.464Z","event":"dsh-token-exchange","runtime":"dsh-bob:3080","status":303,"location":"/","cookieNamePrefix":"dsh-auth-","attributes":["Max-Age","Path","Expires","HttpOnly","SameSite"],"secureAttribute":false,"forced":false}
gateway-1 | {"t":"2026-09-15T15:25:33.622Z","event":"scope-allow","email":"a@test.com","runtime":"dsh-alice","projectId":"cmu2sdsiq00051y0e8ns5y56w","route":"data","dcStatus":200,"rows":3,"truncatedToMaxRows":false}
gateway-1 | {"t":"2026-09-15T15:25:35.024Z","event":"scope-deny","email":"a@test.com","runtime":"dsh-alice","projectId":"cmu2setap00051y3ish7kkryf","reason":"project_out_of_scope"}
gateway-1 | {"t":"2026-09-15T15:25:39.309Z","event":"scope-deny","email":"b@test.com","runtime":"dsh-bob","projectId":"cmu2sdsiq00051y0e8ns5y56w","reason":"project_out_of_scope"}
gateway-1 | {"t":"2026-09-15T15:25:40.674Z","event":"scope-allow","email":"b@test.com","runtime":"dsh-bob","projectId":"cmu2setbz000o1y3isye644w9","route":"data","dcStatus":200,"rows":2,"truncatedToMaxRows":false}
gateway-1 | {"t":"2026-09-15T15:26:05.105Z","event":"ws-upgrade","email":"a@test.com","runtime":"dsh-alice:3080","path":"/api/remote.mux","upstreamStatus":"HTTP/1.1 101 Switching Protocols"}
gateway-1 | {"t":"2026-09-15T15:26:11.827Z","event":"scoped-token-provisioned","email":"a@test.com","runtime":"dsh-alice:3080","projects":["spike-alice-in-scope"],"ttlSeconds":900,"maxRows":50}
gateway-1 | {"t":"2026-09-15T15:26:11.827Z","event":"gateway-login","email":"a@test.com","runtime":"dsh-alice:3080"}
gateway-1 | {"t":"2026-09-15T15:26:12.049Z","event":"ws-upgrade","email":"a@test.com","runtime":"dsh-alice:3080","path":"/api/remote.mux","upstreamStatus":"HTTP/1.1 101 Switching Protocols"}
mock-llm-1 | {"event":"mock-llm-listening","port":9000}
dsh-alice-1 | dsh web: http://127.0.0.1:3080/?token=<redacted> (LAN: http://172.20.0.3:3080/?token=<redacted>)
dsh-alice-1 | {"event":"spike-runtime-ready","readyMs":3296,"printedAuthority":"127.0.0.1:3080"}
dsh-bob-1 | dsh web: http://127.0.0.1:3080/?token=<redacted> (LAN: http://172.18.0.3:3080/?token=<redacted>)
dsh-bob-1 | {"event":"spike-runtime-ready","readyMs":3281,"printedAuthority":"127.0.0.1:3080"}
```

第一行是故意用错误密码登录，用来验证网关拒绝登录。
