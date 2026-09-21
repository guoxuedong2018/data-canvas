# dsh 合部署 spike

DC_P2_00_DESIGN_BASELINE 验收 F6 的原型环境。它验证 00 的 FRS 包里 `topology.md` 第 3 节的合部署设计在 deepseek-harness 0.1.5-rc.2 上是否成立。这里的代码只用于验证，产品代码不引用本目录，DC_P2_04 会按结论重新实现正式版本。

结果记录在同一个包的 `spike-report.md`。包目录是 `docs/features/20260914_DC_P2_00_DESIGN_BASELINE/`，也可以用 `doveloop feature path DC_P2_00_DESIGN_BASELINE` 按 key 定位。

## 组成

| 服务 | 作用 | 网络 |
| --- | --- | --- |
| `gateway` | 用 Data Canvas 账号登录；在服务端完成 dsh 启动令牌交换并代持 cookie；把浏览器请求转发到该用户自己的运行时；在内部端口模拟 04 将实现的作用域令牌 API | edge、rt-alice、rt-bob |
| `dsh-alice`、`dsh-bob` | 每个用户一个 dsh web 运行时，各自独立的 DSH_HOME 卷、只读根文件系统、去掉全部 capability、限定 CPU 与内存 | 各自的内部网络 |
| `mock-llm` | 离线的 DeepSeek 兼容接口，按提示词里的 `SPIKE <tool> <json>` 指令回复一次工具调用，不访问任何真实模型 | rt-alice、rt-bob |

插件原型 `plugin/index.mjs` 以本地路径挂进 dsh（`dsh-runtime/runtime.patch.yml`），注册 `dc_get_project` 与 `dc_query_rows` 两个只读工具，经网关内部端口和作用域令牌读取 Data Canvas。

仓库的 .gitignore 会忽略新增的 package.json，所以两个包清单存为 `dsh-runtime/runtime.package.json` 与 `plugin/plugin.package.json`，构建镜像时复制为 package.json。插件清单不能省：dsh 要求每个挂载的插件都有带名称与版本的清单，否则所有模型请求都会失败。

## 运行

前置条件：

- Docker 处于运行状态。
- 隔离数据库已按 `prisma/init-data.sql` 建好测试账号，默认 `data_canvas_p2_baseline`；脚本拒绝使用名为 `data_canvas` 的开发库。
- 仓库根目录已有 `npm run build` 的产物。

```bash
node spikes/dsh-codeploy/check.mjs
```

脚本会自己在 3190 端口启动 Data Canvas、建三个小的测试项目、构建并启动 compose 环境、逐项检查，最后拆除环境与卷。结果、日志与截图写到系统临时目录，路径打印在输出里；加 `--keep` 保留环境，加 `--evidence <dir>` 指定证据目录。

可选环境变量：

| 变量 | 默认值 | 用途 |
| --- | --- | --- |
| `BASELINE_DATABASE_URL` | 当前系统用户的 `data_canvas_p2_baseline` | 隔离数据库 |
| `DC_PORT` | 3190 | 脚本启动的 Data Canvas 端口 |
| `SPIKE_NODE_IMAGE` | `node:24-bookworm-slim` | 基础镜像，可换成镜像仓库地址 |
| `SPIKE_NPM_REGISTRY` | `https://registry.npmjs.org/` | 安装 dsh 的 npm 源；版本与完整性由 `dsh-runtime/package-lock.json` 锁定 |
| `SPIKE_DOCKER_HOST` | 未设置 | 直接连接 Docker 守护进程的地址，用于绕过 Docker Desktop 的 API 代理 |

退出码：0 表示 C1 到 C5 全部通过，1 表示有检查失败，2 表示前置条件不满足。

## 与目标设计的差异

- 运行时是 compose 里固定的两个，没有运行时管理器的按需启动与空闲回收。
- 启动令牌经每用户一个共享卷交给网关；目标设计由运行时管理器读取容器日志，网关不需要 Docker 权限。
- 作用域令牌由网关签发并在网关内部端口校验，再用网关持有的 Data Canvas API key 转发；04 会把令牌与校验做进 Data Canvas 本身。
- 插件从文件读取令牌；04 会改为经 dsh 凭据引用解析。
- 网关是明文 HTTP，会话 cookie 没有 Secure 属性；生产部署在 TLS 之后签发 Secure cookie。
- Data Canvas 运行在宿主机，网关经 `host.docker.internal` 访问；运行时容器所在的内部网络访问不到它。
