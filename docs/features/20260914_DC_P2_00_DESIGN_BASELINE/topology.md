# 部署拓扑

> 归属：DC_P2_00_DESIGN_BASELINE · 验收项 F5
> 目标拓扑为 dsh 与 Data Canvas 合部署；当前阶段以本地开发为主。两种拓扑使用同一个 Data Canvas 插件包。dsh 事实均引用 dsh-reuse.md 中在 dsh-v0.1.5-rc.2 上核对过的条目。
> 2026-09-19 按安全评审修订了第 3 节，新增 3.8、3.9 与第 6 节；spike 没有重跑。

## 1. 约束来源

| 事实 | 对拓扑的影响 | 核对条目 |
| --- | --- | --- |
| webserver 的 host 只接受 127.0.0.1 或 0.0.0.0，命令行不支持 --host 0.0.0.0 | 容器内必须通过配置补丁而不是命令行参数改监听地址 | dsh-reuse claim a、i |
| 非回环访问必须在 trustedHosts 中声明域名，Origin 必须与 Host 一致 | 网关转发时必须把 Host 改写为运行时声明过的域名，并同步处理 Origin | claim b |
| 浏览器鉴权是单进程启动令牌换签名 cookie，cookie 未标 Secure，且绑定主机名与端口 | 不能把 dsh 的 cookie 直接交给公网浏览器；网关在服务端代持 | claim c |
| dsh 自身拒绝外来 Origin 与 cross-site 标记，浏览器 cookie 是 SameSite=Strict | 网关改写 Origin 后这层保护失效，来源校验由网关承担，网关 cookie 同样用 Strict | claim t，`packages/client/connection/src/api-request-trust.ts` |
| 启动令牌在进程存活期间可重复使用并被打印到标准输出；cookie 默认有效 30 天，没有登出 | 令牌经私有通道交接，不经容器日志；cookieMaxAgeDays 设为 1，每次容器启动轮换签名记录 | claim t，dsh-reuse 浏览器连接与鉴权的限制 |
| 一个 harness home 只有一个匿名标识，没有用户账户 | 隔离单元只能是每用户一个运行时 | claim h |
| 本地凭据存储不能对 agent 隐藏密钥；启动环境变量优先于已存储的值，运行中不能更换 | 平台付费的模型密钥不进入运行时；作用域令牌以文件交付 | claim p |
| 浏览器在创建会话时指定预设，自带与用户预设根默认启用 | 安全不依赖 agent 预设 | claim s、u、v |
| 进程内后台任务随 harness 进程结束；会话持久化的单写者保护只在进程内有效 | 空闲回收不得终止运行中的任务；每个 DSH_HOME 同时只有一个容器 | claim r、w、x |
| 默认遥测模式在用户提交反馈后上传会话日志前缀 | 合部署关闭遥测，出口限制兜底 | claim n |
| 附件不处理音视频 | 音视频预处理服务必须由 Data Canvas 提供 | claim d |

现有 Data Canvas 部署：docker-compose.yml 包含 postgres、app、websocket 三个服务，app 与 websocket 共用 APP-META/docker-config/Dockerfile；Python 执行器与 Redis 不在 compose 中，工作流队列在未配置 REDIS_URL 时退回内存队列。生产平台见 3.8。

## 2. 本地开发拓扑

```mermaid
flowchart LR
  subgraph Dev[开发者本机]
    B1[浏览器标签：Data Canvas<br/>localhost:3000]
    B2[浏览器标签：dsh Web<br/>127.0.0.1:3080]
    APP[Data Canvas Next.js<br/>:3000]
    WS[Data Canvas WebSocket<br/>:3001]
    PG[(PostgreSQL<br/>:5432)]
    PY[Python 执行器<br/>:8000]
    MEDIA[音视频预处理<br/>本机进程]
    DSH[dsh web 运行时<br/>回环监听 :3080<br/>DSH_HOME=~/.dsh-datacanvas]
    PLUG[Data Canvas 插件包<br/>本地路径安装]
  end
  MODEL[模型供应商 API]
  B1 --> APP
  B1 --> WS
  B2 --> DSH
  DSH --- PLUG
  PLUG -->|HTTP，作用域令牌| APP
  APP --> PG
  APP --> WS
  APP --> PY
  APP --> MEDIA
  DSH -->|模型密钥凭据引用| MODEL
```

- dsh 以默认回环监听运行，由开发者本人使用，符合 dsh 的单用户设计，不需要网关。
- 插件包从本地路径安装；Data Canvas 的地址与令牌通过 dsh 的凭据引用配置，例如环境变量名 DATACANVAS_API_URL 与 DATACANVAS_TOKEN。运行时与密钥都属于开发者本人，3.4 对合部署的限制在这里不适用。
- 协作者通过 Data Canvas 的实时事件流看到 agent 写入的结果，与合部署拓扑一致。
- 缺点：agent 对话与表格分处两个浏览器标签。

## 3. 合部署拓扑

```mermaid
flowchart TB
  USER[浏览器]
  subgraph Edge[入口层]
    TLS[TLS 终止与路由<br/>app 域名与 agent 域名]
  end
  subgraph DC[Data Canvas]
    APP[Next.js 应用<br/>鉴权、API、operations 核心、实时发布<br/>签发一次性登录代码与作用域令牌]
    WS[WebSocket 服务]
    PG[(PostgreSQL)]
    RD[(Redis<br/>队列与 pub/sub)]
    PY[Python 执行器<br/>每次执行一个受限容器]
    MEDIA[音视频预处理服务]
  end
  subgraph Agent[agent 平面]
    GW[agent 网关<br/>登录交接、来源校验、令牌交换、cookie 代持、转发]
    RM[运行时管理器<br/>按需启动、空闲回收、崩溃重启<br/>唯一可访问容器 API，经 socket 代理]
    subgraph RT1[用户 A 的运行时容器]
      D1[dsh web<br/>0.0.0.0:3080<br/>trustedHosts=rt-a:3080]
      V1[(DSH_HOME 卷 A)]
    end
    subgraph RT2[用户 B 的运行时容器]
      D2[dsh web<br/>0.0.0.0:3080<br/>trustedHosts=rt-b:3080]
      V2[(DSH_HOME 卷 B)]
    end
  end
  EGRESS[出口代理<br/>按运行时鉴权与计量<br/>注入模型密钥，只放行模型供应商]
  MODEL[模型供应商 API]
  SECRETS[密钥存储]

  USER --> TLS
  TLS -->|app 域名| APP
  TLS -->|app 域名 /ws| WS
  TLS -->|agent 域名| GW
  GW -->|兑换一次性登录代码，申请作用域令牌| APP
  GW --> RM
  RM --> RT1
  RM --> RT2
  GW -->|校验来源后改写 Host 为 rt-a:3080，附带代持的 cookie| D1
  GW -->|校验来源后改写 Host 为 rt-b:3080，附带代持的 cookie| D2
  D1 -->|插件工具，作用域令牌| APP
  D2 -->|插件工具，作用域令牌| APP
  D1 --> EGRESS
  D2 --> EGRESS
  EGRESS --> MODEL
  EGRESS -->|读取模型密钥| SECRETS
  APP --> PG
  APP --> RD
  WS --> RD
  APP --> PY
  PY -->|请求启动执行容器| RM
  APP --> MEDIA
  D1 --- V1
  D2 --- V2
```

图中运行时直接调用 Data Canvas 的作用域 API，这是目标形态，作用域令牌由 Data Canvas 自己签发与校验（04）。Data Canvas 现在没有作用域令牌，spike 在网关的内部端口模拟了这组 API，没有验证图中的直连路径。

### 3.1 隔离单元

- 每个 Data Canvas 用户对应一个 dsh 运行时容器，同一时刻最多一个；不同用户的会话、skill、设置、插件与凭据文件互不可见。
- 容器以非 root 用户运行，限定 CPU 与内存，只读根文件系统，可写部分仅限 DSH_HOME 卷、临时目录与交接启动令牌的私有卷（3.2）。
- 临时目录必须允许执行：noexec 的 tmpfs 会让运行时启动后在加载 HMR 插件时退出（spike-report.md 发现 1）。未经测试的替代做法是以 `--expose-internals` 启动 Node，或把 TMPDIR 指到可执行的卷。
- 运行时内部按用户可控对待，见 3.5。容器加固与网络限制是实际的安全边界。

### 3.2 访问路径

1. 浏览器访问 agent 域名，网关没有会话时跳转到 Data Canvas。Data Canvas 的登录态在浏览器的 localStorage 里（`src/lib/store.ts`），登录接口不设置 cookie，agent 域名看不到它，所以用一次性代码交接：已登录的页面向后端申请一次性代码，代码绑定网关这个受众，只能用一次，有效期约 60 秒，带 state 参数；网关在服务端用它兑换用户身份。网关会话与 Data Canvas 的登出、改密码、账号停用联动，吊销时关闭该用户的 WebSocket，机制在 04 中确定。
2. 网关向运行时管理器请求该用户的运行时；不存在则启动。
3. dsh 会把带启动令牌的地址打印到标准输出，令牌在进程存活期间可重复使用。运行时的入口脚本在转发输出前把令牌脱敏，并把它写到一个只有运行时管理器与网关能读的每用户卷上，做法与 spike 相同。不从容器日志读取令牌，否则明文会留在日志文件里。
4. 网关以运行时声明过的域名作为 Host，服务端发起 GET /?token=，拿到 dsh 签发的 cookie，保存在网关的会话存储中，从不下发给浏览器。
5. 网关给浏览器签发自己的会话 cookie：名称带 `__Host-` 前缀，属性为 Secure、HttpOnly、SameSite=Strict。app 域名与 agent 域名不同站时，Strict 的 cookie 不随交接回跳这次导航发送，回跳页要用页面内跳转进入 `/`。
6. 之后浏览器的每个请求，包括 /api 与 /api/remote.mux 的 WebSocket，网关先校验再转发：状态变更请求与 WebSocket 升级的 Origin 必须等于网关自己的公开源，带 cross-site 标记的请求一律拒绝；通过后才把 Host 与 Origin 改写为运行时域名，附上代持的 dsh cookie。dsh 自身的来源校验在改写之后不再起作用，所以校验必须在网关完成。04 必须经过网关测试这一点；spike 的反向探测直接发给了运行时，网关原型不校验来源（spike-report.md 1.1）。

### 3.3 状态存储

- dsh 的会话日志、skill、设置、插件与本地凭据文件都在 DSH_HOME 下，挂载为每用户独立的持久卷，卷加密存储。加密方式未定，spike 没有覆盖。
- dsh cookie 的签名密钥也在 DSH_HOME 的凭据文件里，容器重启后已签发的 cookie 仍然有效，处理方式见 3.4。
- 需要集中备份或跨节点调度时，再实现 dsh 的 SessionPersistence 接口，把会话日志写入集中存储；二期不做。
- Data Canvas 项目数据始终在 PostgreSQL，运行时本地不保存项目数据副本。

### 3.4 模型凭据与令牌

- 平台付费的模型密钥不进入运行时：运行时由用户控制，dsh 的本地凭据存储不能对 agent 隐藏密钥，README 的原话是 `this store cannot isolate secrets from the agent`（claim p）。运行时的模型 base URL 指向出口代理，出口代理从密钥存储读取密钥并注入请求，按运行时计量与限额。spike 用 DEEPSEEK_BASE_URL 把模型请求指到 mock-llm，证明 base URL 可以这样覆盖。
- 用户自带的模型密钥可以保存在该用户自己的 DSH_HOME 里。费用归属按用户或组织记录，计量点在出口代理，口径由 04 与部署配置决定。
- Data Canvas 的作用域令牌由 Data Canvas 签发与校验（04），网关在启动运行时时为该用户申请；spike 里由网关原型签发并校验，那是模拟。令牌按 agent 可读来设计：有效期短，绑定运行时，每次调用都在服务端按用户当前的权限判定。
- 作用域令牌以文件交付，插件每次调用重读，不用环境变量：dsh 在启动时快照环境变量，环境变量优先于已存储的值，运行中不能更换（claim p）。到期前由网关申请新令牌并改写文件，续期时机在 04 中确定。
- dsh cookie：cookieMaxAgeDays 设为 1（默认 30）。dsh 没有登出操作，所以每次容器启动都轮换 DSH_HOME 里的 browser-session 签名记录，让旧 cookie 失效。网关代持的 cookie 只放内存或加密存储，不放与 Data Canvas 共用的 Redis。

### 3.5 工具执行隔离

- 威胁模型：运行时由用户控制。用户能在 dsh 界面里选择预设、修改设置与插件配置，agent 的工具能写 DSH_HOME 下的预设目录（dsh 注明该目录与 shell 访问同等信任，claim u），项目数据里的提示词注入也可能带偏 agent。设计按用户能在自己的运行时容器里执行任意代码来做，安全边界是容器加固（3.1）、网络限制（3.6）和不把平台密钥放进运行时（3.4），不依赖 agent 预设。
- 预设用来收窄工具面、控制成本与改善体验。Data Canvas 提供一个预设，只暴露 Data Canvas 插件工具、skill 工具与必要的只读工具。spike 里 web 默认的 standard 预设向模型暴露 29 个工具，其中 2 个是 Data Canvas 工具；dsh 的 standard 预设文件里有 shell 与文件工具。
- 预设仍然收紧：includeShippedRoot 与 includeUserRoot 都设为 false，默认预设指向 Data Canvas 预设，网关拦截预设、插件与设置类 RPC。依据是浏览器在创建会话时指定预设，自带预设根默认启用且重名时优先，用户预设根默认启用（claim s、v）。dsh 界面加载时会读取这些接口，拦截清单在 04 中按 dsh 的接口确定。04 增加一条反向测试：以 standard 预设创建会话必须失败。
- 确需执行代码时走 Data Canvas 的隔离 Python 执行器。dsh 的 e2b 远程沙箱需要额外放行出口并把代码与数据交给第三方，二期不启用；dsh 的本地沙箱没有在去掉全部 capability 的容器里测试过。
- 风险工具通过 dsh 审批策略在对话中确认。审批请求不带工具参数（claim q），Data Canvas 的工具要把项目、行数与操作写进审批理由。

### 3.6 网络出口

- 运行时容器所在网络只能访问 Data Canvas 应用的内部 API 地址与出口代理。
- 出口代理只放行配置的模型供应商域名。它同时连接各个运行时网络，必须按运行时鉴权，不保留跨租户可读的状态。spike 的 mock-llm 处在同样的位置，它的 `/__log` 不鉴权，任一运行时按配置都能读到对方的模型流量（spike-report.md 1.1）。
- 运行时不能直接访问 PostgreSQL、Redis、WebSocket 服务、Python 执行器与其他用户的运行时。spike 只验证了从一个运行时解析不到这些名称，04 要按 IP 双向探测。现有 `docker-compose.yml` 把 5432 端口发布到宿主机并带默认口令，合部署主机上不得这样发布。
- 关闭 dsh 遥测。默认模式 FEEDBACK_ONLY 只在用户提交反馈后把会话日志前缀上传到 harness-telemetry.deepseeksvc.com，内容可含对话与工具结果（claim n）。合部署用 DSH_TELEMETRY_DISABLED 或 DSH_TELEMETRY_MODE=DISABLED 关闭，出口限制兜底；spike 的运行时镜像已经这样设置。
- 每个 DSH_HOME 有一个持久的匿名标识，随 DeepSeek 请求与遥测导出发送（claim h、n）。每用户一个 DSH_HOME 时它相当于稳定的用户假名，是否定期重置由 04 决定。
- 按 dsh 文档，dsh 默认把已挂载插件包的名称与版本附在每次 DeepSeek 请求里（claim o）。spike 的 mock-llm 不记录请求的顶层字段，没有实测到这个字段。是否关闭由 04 决定。

### 3.7 按需启动与空闲回收

- 首次访问时启动；spike 测得的启动耗时见第 5 节 Q4，带历史会话的恢复启动没有测。
- 空闲的定义：没有浏览器连接，并且没有运行中或已排期的任务。dsh 的进程内后台任务随 harness 进程结束，重启后不保留（claim r）；定时提醒跨重启保留，但要有存活的 agent 才投递（claim w）。回收不得终止运行中的任务，运行时管理器怎样取得任务状态在 04 中确定。
- 连续空闲一段时间后回收容器，卷保留；再次访问时重新启动并恢复历史会话。空闲阈值由 04 配置，默认建议 30 分钟。
- 容器异常退出时按退避策略重启，连续失败达到上限后向用户显示明确错误。异常退出同样会丢失运行中的后台任务。
- 运行时管理器保证同一个 DSH_HOME 同一时刻最多一个容器。dsh 会话持久化的单写者保护只在进程内有效（claim x），两个容器挂同一个卷时它不起作用。

### 3.8 生产平台与容器 API

- 按 `docs/SAE_DEPLOYMENT.md`，生产部署在阿里云 SAE，推荐合并模式（SERVICE_TYPE=combined）：App 与 WebSocket 同进程；按 `src/app/api/execute/python/route.ts` 的说明，Python 执行器与 App 同容器运行。线上实际启用的模式本文没有核对。SAE 上的应用拿不到容器 API。
- agent 平面需要一台提供容器 API 的主机，包括网关、运行时管理器、每用户运行时与容器模式的 Python 执行器（ADR-9）。二期用一台 docker compose 主机，App 与 WebSocket 可以留在 SAE。
- 只有运行时管理器可以访问容器 API，并且经过 socket 代理，代理只放行它需要的调用。容器规格来自固定模板，调用方不能指定镜像、挂载、环境变量与网络。应用、网关与运行时都接触不到 docker.sock；执行器需要的每次执行容器由运行时管理器代为启动。
- 每用户一个网络会碰到 Docker 默认地址池的上限，需要调整 default-address-pools 或改用别的隔离方式；具体上限本文没有实测。新用户的网络要在运行时接到网关与出口代理上，spike 里这些网络是 compose 静态声明的。
- 生产编排与弹性伸缩仍是后续候选（ADR-11）。

### 3.9 租户与浏览器源

- 现在所有用户共用同一个 agent 源，每个运行时返回的页面与脚本由该用户控制。浏览器一旦被绑定到别人的运行时，对方的脚本就能在共用的源里留下 Service Worker 与本地存储。
- 04 的未决事项：每用户一个子域名；或者证明浏览器不可能被绑定到其他用户的运行时，并配 Service Worker 与 CSP 策略。登录交接的 state 参数用来防登录 CSRF。
- WebSocket 升级路径上的上游响应头必须过滤。spike 的网关对 HTTP 响应删除 Set-Cookie，对升级路径原样转发。

## 4. 插件包在两种拓扑下的一致性约束

| 约束 | 含义 | 检查方式 |
| --- | --- | --- |
| 不假设 localhost | 插件包中不出现 localhost、127.0.0.1 等硬编码地址 | 04 的边界检查扫描插件包源码 |
| 数据只经 API 读写 | 插件包不访问 PostgreSQL、不读取 Data Canvas 的上传目录，附件也经 API 获取 | 04 的边界检查与工具契约测试 |
| 地址与令牌经凭据引用或令牌文件 | Data Canvas 地址经 dsh 凭据引用解析。令牌在本地开发经凭据引用解析，在合部署取自插件每次调用重读的令牌文件（3.4）；同一个插件包支持这两种来源，配置文件中不出现明文 | 04 的配置校验 |
| 同一插件包构建产物 | 本地安装与容器镜像使用同一个版本的插件包 | 04 的发布流程 |
| 同一 dsh 锁定版本 | 两种拓扑使用 dsh-reuse.json 中锁定的同一版本，并带 lockfile | 04 的依赖锁定 |

## 5. 待 spike 与 04 验证的问题

spike 已于 2026-09-15 完成，检查脚本连续两次全部通过，细节见 spike-report.md，各项证据的强弱见该报告 1.1。

| 编号 | 问题 | 验证位置 | 结果 |
| --- | --- | --- | --- |
| Q1 | 网关改写 Host 与 Origin 后，dsh 是否接受代持的 cookie | spike 检查项 | 接受；改写后的 Host 须在 trustedHosts 中，Origin 与 Host 一致。网关必须先校验来源再改写（3.2），spike 的网关原型没有校验 |
| Q2 | /api/remote.mux 的 WebSocket 能否经网关稳定转发 | spike 检查项 | 能建立并收发数据；该项不在必过检查里，整轮对话的事件流与长时间稳定性留给 04 的 codeploy-isolation |
| Q3 | 两个用户的运行时是否完全隔离 | spike 检查项 | 会话、cookie、凭据文件、卷与数据令牌五个层面有实测证据，多为单向；网络层面只证明了从 alice 的运行时解析不到名称，没有按 IP 探测，留给 04 |
| Q4 | 运行时容器冷启动耗时 | spike 记录 | 最后一次运行（`spike-evidence/result.json`）里，入口脚本启动到 dsh 打印启动地址为 3.28 至 3.30 秒；打印地址不代表可用；卷是空的，没有测会话恢复 |
| Q5 | 作用域令牌如何在不重启运行时的情况下续期 | 04 | 插件每次调用重读令牌文件，轮换不需重启；这一点来自阅读代码，没有执行过检查。续期策略仍由 04 决定 |
| Q6 | 插件包以 dsh plugin 安装还是以补丁挂载本地包 | spike 与 04 | 补丁插入本地路径在容器内可用；建议发布为 npm 包后以补丁行按包名插入 |

## 6. 安全评审后的未决事项

2026-09-19 的安全评审留下的事项。推荐答案已写入第 3 节，落实与验证归属如下。

| 事项 | 推荐答案 | 归属 |
| --- | --- | --- |
| 网关的来源校验 | 先校验 Origin 与 cross-site 标记再改写，网关 cookie 用 `__Host-` 前缀与 SameSite=Strict（3.2）；04 经过网关做反向测试 | DC_P2_04_AGENT_RUNTIME |
| 网络隔离的验证 | 按 IP 双向探测并列出运行时实际可达的服务；出口代理按运行时鉴权，不留跨租户状态；合部署主机不发布数据库端口（3.6） | DC_P2_04_AGENT_RUNTIME |
| 模型密钥的保管 | 平台付费的密钥只在出口代理，按运行时计量与限额；用户自带的密钥放在该用户的 DSH_HOME（3.4） | DC_P2_04_AGENT_RUNTIME |
| 容器 API 的持有者与生产平台 | 只有运行时管理器经 socket 代理访问容器 API，容器规格来自固定模板；二期用一台 docker compose 主机，主机由用户确认（3.8） | DC_P2_04_AGENT_RUNTIME |
| 启动令牌、dsh cookie 与网关状态 | 令牌经私有通道交接；cookieMaxAgeDays 设为 1，每次容器启动轮换签名记录；代持 cookie 只放内存或加密存储（3.2、3.4）。网关重启后用户重新走登录交接、网关重新交换 cookie，待 04 确认 | DC_P2_04_AGENT_RUNTIME |
| 登录交接与会话吊销 | 一次性代码交接，网关会话与 Data Canvas 的登出、改密码、账号停用联动（3.2）；多个标签页与设备共用一个运行时的行为待 04 验证 | DC_P2_04_AGENT_RUNTIME |
| 预设与用户可控的运行时 | 安全不依赖预设；关闭两个预设根，网关拦截预设、插件与设置类 RPC；以 standard 预设创建会话必须失败（3.5） | DC_P2_04_AGENT_RUNTIME |
| 作用域令牌的语义 | Data Canvas 签发与校验，有效期短，绑定运行时，服务端逐次判权，以文件交付（3.4）；测试覆盖伪造、过期、写操作、行数上限与跨运行时重放 | DC_P2_04_AGENT_RUNTIME |
| 空闲、后台任务与单容器 | 空闲要求没有浏览器连接且没有运行中或已排期的任务；回收不终止运行中的任务；每个 DSH_HOME 同时只有一个容器（3.7） | DC_P2_04_AGENT_RUNTIME |
| 遥测、匿名标识与插件清单 | 关闭遥测，出口限制兜底；匿名标识是否定期重置、插件清单是否关闭由 04 决定（3.6） | DC_P2_04_AGENT_RUNTIME |
| 多租户共用 agent 源 | 每用户一个子域名，或证明浏览器不会被绑定到其他用户的运行时并配 Service Worker 与 CSP 策略；过滤升级路径上的上游响应头（3.9） | DC_P2_04_AGENT_RUNTIME |
