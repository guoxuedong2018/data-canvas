# 缺陷列表与验收

| 问题 | 修复/核查 | 验证 |
| --- | --- | --- |
| AI models route 导出 parseAIConfig 导致生产构建失败 | 辅助函数改为内部函数，仅暴露路由允许的运行时出口 | 重新执行生产构建 |
| B1 支持按钮挡住分析标签 | 右侧区域按内容占宽 | 既有 B1 浏览器断言保留，移除预期失败标记 |
| B2 图表立即完成丢失修改 | 完成/关闭时提交待保存值，取消初始化延迟竞态 | 组件回归及既有浏览器断言 |
| 完成图表后立即后退/切视图/切项目，父看板防抖取消丢写 | 导航前提交两层防抖中的最新配置，绑定原项目，保存请求串行 | 真实组件组合与 fetch mock，断言实际 PUT body 和发送顺序 |
| B3 Escape 后草稿在远程刷新时重现 | 只提交最终值，取消待执行防抖，关闭幂等 | 文本/数字组件回归及既有浏览器断言 |
| 数字清空后迅速提交未保存 | 空字符串也作为最终值提交 | 数字组件回归 |
| A3 编辑重复 pushState、离开项目总确认 | 不劫持历史；按实际写请求、离线队列和本地草稿提示 | ClientBody 与草稿组件回归 |
| A1 历史记录的第 3 次连续编辑后卡死 | 既有真实输入测试此前未复现，本次移除重复历史写入这一已确认问题 | A1 浏览器回归保留，本次受环境限制未能复验卡死 |
| 单格写入令牌过期直接失败 | 复用已有通用请求刷新令牌和 HTTP 状态 | 请求层回归 |
| 同秒登录的多个会话凭据相同、退出相互影响 | Access/Refresh token 增加唯一 ID | 固定同一秒签发/撤销隔离回归 |
| 文件 URL 无需鉴权可读取 | 按服务端归属与项目成员检查，分享限制到实际行文件 | 文件权限回归 |
| 任意知道分享 token 的人可撤销分享 | DELETE 校验创建者或项目 owner/admin | API 回归，真实网络检查受环境限制 |
| combined 与独立 WS 协议不一致 | 两种模式复用同一协作实现 | 协作单元回归；真实网络检查受环境限制 |
| viewer/伪造 actor 的协作写通知 | 角色检查与服务器构造转发字段 | 协作单元回归 |
| 异步授权检查让协作通知乱序或穿透旧房间 | 每 socket 串行发送，检查前后比对房间快照 | 人为延迟权限检查，断言 A/B 顺序与切房间丢弃 |
| Python 超时、鉴权和执行环境问题 | 独立子进程硬超时、环境白名单、服务令牌及可选独立容器 | Python 与请求层回归；容器级配置已检查，未实际运行镜像 |
| Dockerfile 缺失、启动参数与持久卷缺失 | 恢复构建/入口文件与必要环境、上传卷 | 配置检查；未运行实际 Docker 构建/部署 |
| 文件日志目录不可写或异步报错使进程崩溃 | 可选日志降级到终端 | 2 条日志回归 |
| SSE 查询 userId 越权、单格 viewer/跨项目写入 | 当前实现已有服务端权限修复 | 既有 API 用例保留，未重复改实现 |
| 等待 join 时丢锁、消息误发其他项目 | 当前实现已修复 | 历史回归纳入常规单元测试 |

历史 B2/B3 agent 评测题属于修复前的已知缺陷；产品修复后，它们不能直接作为当前基线的待解任务，更新 agent 评测基线时须重新校验。

## 统一检查

2026-11-17 第一轮完整运行 `IS_WEBPACK_TEST=1 npm run gates`：typecheck、base-hygiene、biome-ratchet、size-ratchet、arch-boundaries、unit-tests、production-build、bundle-budget 共 8 项通过；当时单元测试为 28 文件、161 用例。

最终复查补丁完成后运行 `IS_WEBPACK_TEST=1 npm run gates -- --skip visual-regression,perf-baseline,e2e-smoke,api-contract`，8/8 通过（40.2 秒），单元测试为 **29 文件、173 用例全部通过**。`IS_WEBPACK_TEST=1` 仅用于本次执行环境切换到 Webpack；仓库默认构建命令保持不变，不能据此宣称默认 Turbopack 构建已通过。

静态基线仅向好收紧：Biome 原有错误数 575 → 523，巨型文件与架构违规基线同步下调。门禁通过表示没有新增违规，不表示整个历史仓库零 lint 错误。

visual-regression、perf-baseline、e2e-smoke、api-contract 的服务启动均受环境限制，运行器记为 FAIL，但实际用例未执行。`.gates/logs/services.log` 的错误为连接本机 Postgres 的 TCP 被拒绝（`Operation not permitted`）。不能将其记为测试通过或产品用例断言失败。

Python 标准库检查：`python3 -B -m unittest discover -s server/python-executor -p 'test_*.py' -v`，8 用例通过。执行器 HTTP 集成未运行，本机未安装 FastAPI/Pydantic。

Docker Compose 默认与 python profile 四种配置均通过结构/隔离属性检查；启动脚本 7 条回归通过。未执行实际 Docker 镜像构建或部署。

新增文件权限 API 回归已纳入测试集，`playwright test --project=api --list` 成功列出 47 用例/9 文件；列举成功不等于接口断言执行成功。B1/B2/B3 的 `test.fail` 已移除，真实浏览器断言尚待允许运行测试数据库的环境复验。
