# Data Canvas - SAE (UAE) 容器部署指南

> **文档版本**: 2025-12-23  
> **适用平台**: 公司内部 SAE/UAE 容器部署平台  
> **维护人员**: 请在更新功能或升级框架时同步更新此文档

---

## 目录

1. [架构概览](#架构概览)
2. [部署模式选择](#部署模式选择)
3. [环境变量配置](#环境变量配置)
4. [Dockerfile (平台配置)](#dockerfile-平台配置)
5. [编译脚本](#编译脚本)
6. [启动脚本](#启动脚本)
7. [双服务部署模式](#双服务部署模式)
8. [常见问题排查](#常见问题排查)

---

## 架构概览

本项目支持两种部署模式：

### 模式一：合并模式（推荐，适用于只有全局路由的平台）

```
┌─────────────────────────────────────────────────────────────────────┐
│                        SAE 容器集群                                  │
│  ┌──────────────────────────────────────────┐                       │
│  │         Combined 容器 (N个)               │                       │
│  │         SERVICE_TYPE=combined             │                       │
│  │         PORT=3000                         │                       │
│  │  ┌─────────────┐  ┌─────────────────┐    │                       │
│  │  │  Next.js    │  │  WebSocket (/ws) │    │                       │
│  │  │  HTTP 请求   │  │  WSS 长连接      │    │                       │
│  │  └─────────────┘  └─────────────────┘    │                       │
│  └──────────────────────┬───────────────────┘                       │
│                         ▼                                            │
│                 ┌─────────────────┐                                  │
│                 │   PostgreSQL     │                                  │
│                 └─────────────────┘                                  │
└─────────────────────────────────────────────────────────────────────┘
```

**优势**：
- ✅ 无需独立 WS 域名，复用主域名的 HTTPS 证书
- ✅ 部署简单，只需一个服务
- ✅ 适用于只允许全局路由的容器平台

### 模式二：双服务模式（适用于支持独立域名的平台）

```
┌─────────────────────────────────────────────────────────────────────┐
│                        SAE 容器集群                                  │
│  ┌─────────────────┐              ┌─────────────────┐               │
│  │  App 容器 (N个)  │              │   WS 容器 (N个)  │               │
│  │  SERVICE_TYPE=app│              │  SERVICE_TYPE=ws │               │
│  │  PORT=3000       │              │  WS_PORT=3001    │               │
│  │  Next.js 服务    │              │  WebSocket 服务   │               │
│  └────────┬─────────┘              └────────┬─────────┘               │
│           │                                  │                        │
│           └──────────────┬───────────────────┘                        │
│                          ▼                                            │
│                 ┌─────────────────┐                                   │
│                 │   PostgreSQL     │                                  │
│                 │   数据库服务      │                                  │
│                 └─────────────────┘                                   │
└─────────────────────────────────────────────────────────────────────┘
```

---

## 部署模式选择

| 场景 | 推荐模式 | `SERVICE_TYPE` |
|------|----------|----------------|
| 平台只允许全局路由，无法配置独立 WS 域名 | **合并模式** | `combined` |
| 平台支持独立域名，需要 WS 独立扩容 | 双服务模式 | `app` + `ws` |
| 高并发协作（100+ 同时在线） | 双服务模式 | `app` + `ws` |
| 快速上线、简化运维 | **合并模式** | `combined` |

---

## 环境变量配置

### 合并模式（SERVICE_TYPE=combined）

| 变量名 | 必需 | 示例值 | 说明 |
|--------|------|--------|------|
| `SERVICE_TYPE` | ✅ | `combined` | **关键**：启用合并模式 |
| `NODE_ENV` | ✅ | `production` | 生产环境必须设为 production |
| `DATABASE_URL` | ✅ | `postgresql://user:pass@host:5432/db` | PostgreSQL 连接串 |
| `JWT_SECRET` | ✅ | 32位随机字符串 | Token 签名密钥 |
| `PORT` | ✅ | `3000` | 服务端口（HTTP + WebSocket 共用） |

> ⚠️ **合并模式下不需要配置 `NEXT_PUBLIC_WS_URL`**，客户端会自动使用同域名 `/ws` 路径。

### 双服务模式

| 变量名 | App 服务 | WS 服务 | 示例值 | 说明 |
|--------|----------|---------|--------|------|
| `SERVICE_TYPE` | `app` | `ws` | `app` 或 `ws` | **关键**：决定启动哪个服务 |
| `NODE_ENV` | `production` | `production` | `production` | 生产环境必须设为 production |
| `DATABASE_URL` | ✅ | ✅ | `postgresql://user:pass@host:5432/db` | PostgreSQL 连接串 |
| `JWT_SECRET` | ✅ | ✅ | 32位随机字符串 | **两服务必须相同** |
| `PORT` | ✅ | - | `3000` | Next.js 服务端口 |
  | `WS_PORT` | - | ✅ | `3001` | WebSocket 服务端口 |
| `NEXT_PUBLIC_WS_URL` | ✅ | - | `wss://ws.domain.com` | 客户端连接 WS 的地址 |

### 数据库初始化控制（重要）

| 变量名 | 默认值 | 说明 |
|--------|--------|------|
| `SKIP_DB_INIT` | `false` | **生产环境推荐设为 `true`**，跳过所有数据库初始化检查 |

**⚠️ 生产环境重要提示：**
- 首次部署后，建议设置 `SKIP_DB_INIT=true` 防止误操作
- 数据库初始化只在 `User` 表不存在时执行
- 如果 PostgreSQL 容器没有持久化存储，每次重启都会丢失数据

### 可选环境变量

| 变量名 | 默认值 | 说明 |
|--------|--------|------|
| `DEEPSEEK_API_KEY` | - | AI 字段功能所需 |
| `DEEPSEEK_BASE_URL` | `https://api.deepseek.com` | DeepSeek API 地址 |

### JWT_SECRET 生成方法

```bash
# 方法1: OpenSSL (推荐)
openssl rand -base64 32

# 方法2: Node.js
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"

# 方法3: Python
python3 -c "import secrets; print(secrets.token_urlsafe(32))"
```

> ⚠️ **重要**: App 和 WS 服务的 `JWT_SECRET` 必须完全相同，否则 WebSocket 认证会失败。

---

## Dockerfile (平台配置)

以下是在 SAE 平台配置的 Dockerfile（基于 alinux3 基础镜像）：

```dockerfile
FROM ${BaseImageUri}

USER root
WORKDIR /home/admin/app

# 安装系统依赖（使用 yum，适配 alinux3）
RUN yum install -y python3 python3-pip curl nc postgresql procps && yum clean all

# 安装 Python 依赖（使用阿里云镜像）
RUN pip3 install --no-cache-dir --timeout 300 \
    -i https://mirrors.aliyun.com/pypi/simple/ --trusted-host mirrors.aliyun.com \
    requests pandas numpy httpx

# 设置 Python 环境变量
ENV PYTHON_PATH=/usr/bin/python3

# 复制构建产物
ADD tmp/pack.tgz .

# 安装 Node.js 依赖
RUN npm ci --legacy-peer-deps || npm install --legacy-peer-deps

# 生成 Prisma Client
RUN npx prisma generate

# 设置环境变量
ENV NODE_ENV=production
ENV PORT=3000

EXPOSE 3000

# 启动应用
CMD ["bash", "-c", "npm run start"]
```

### Dockerfile 说明

| 配置项 | 说明 |
|--------|------|
| `${BaseImageUri}` | SAE 平台提供的基础镜像（含 Node.js） |
| `ADD tmp/pack.tgz .` | 解压编译脚本生成的构建产物 |
| `npm run start` | 调用 `scripts/start.js`，根据 `SERVICE_TYPE` 启动对应服务 |

> **兼容性**: 此 Dockerfile 兼容 Next.js 15/16，standalone 模式由编译脚本处理。

---

## 编译脚本

SAE 平台的编译脚本（在平台配置）：

```bash
#!/bin/bash
set -e

######## 1.下载代码 ###############
cd /$HOME
git clone ${gitUrl}
cd /$HOME/${workDir}
git checkout $TAG

######## 2.编译 ###############
npm install
npx prisma generate
npm run build

######## 3.准备构建产物 ###############
mkdir -p /tmp/build_output

# 复制 standalone 目录内容（注意：cp -r 默认不复制隐藏文件）
cp -r .next/standalone/* /tmp/build_output/

# 【关键！】显式复制 standalone 内部的 .next 目录
cp -r .next/standalone/.next /tmp/build_output/

# 复制外层的 static 到 .next 目录
cp -r .next/static /tmp/build_output/.next/

# 调试输出
echo "=== 验证 .next 目录 ==="
ls -la /tmp/build_output/.next/

# 复制公共资源
cp -r public /tmp/build_output/

# 复制项目配置文件
cp package.json /tmp/build_output/
cp package-lock.json /tmp/build_output/
cp tsconfig.json /tmp/build_output/

# 复制 Prisma
cp -r prisma /tmp/build_output/ 2>/dev/null || true

# 复制 WebSocket 服务
cp -r server /tmp/build_output/

# 复制启动脚本
mkdir -p /tmp/build_output/scripts
cp scripts/start.js /tmp/build_output/scripts/

# 【修复】打包时显式包含 .next 隐藏目录
cd /tmp/build_output && tar -czf pack.tgz * .next && cp pack.tgz /tmp/ && rm -rf /tmp/build_output
```

### 编译脚本关键点

1. **隐藏目录复制**: `cp -r dir/*` 不会复制以 `.` 开头的目录，必须显式复制 `.next`
2. **打包时包含隐藏目录**: `tar -czf pack.tgz * .next` 显式包含 `.next`
3. **standalone 模式**: Next.js 使用 `output: 'standalone'` 配置，构建产物在 `.next/standalone/`

---

## 启动脚本

启动脚本位于代码仓库中，编译脚本会自动复制到构建产物。

| 脚本 | 路径 | 说明 |
|------|------|------|
| 通用启动脚本 | `scripts/start.js` | 根据 `SERVICE_TYPE` 启动对应服务 |

---

## 双服务部署模式

### SAE 平台配置示例

#### App 服务配置
| 配置项 | 值 |
|--------|-----|
| 服务名称 | data-canvas-app |
| 镜像 | (同一镜像) |
| 端口 | 3000 |
| 环境变量 | `SERVICE_TYPE=app` |
| 健康检查路径 | `/api/health` |

#### WebSocket 服务配置
| 配置项 | 值 |
|-----|---|-----|
| 服务名称 | data-canvas-ws |
| 镜像 | (同一镜像) |
| 端口 | 3001 |
| 环境变量 | `SERVICE_TYPE=ws` |
| 协议 | WebSocket |

### 域名配置示例

```
App 服务: https://data-canvas.your-domain.com → 内部 3000 端口
WS  服务: wss://data-canvas-ws.your-domain.com → 内部 3001 端口
```

### NEXT_PUBLIC_WS_URL 配置说明

`NEXT_PUBLIC_WS_URL` 在 SAE 平台的**环境变量**中配置。

**SAE 内网部署配置**：
```bash
# 在 SAE 平台环境变量中设置
NEXT_PUBLIC_WS_URL=ws://localhost:3001
```

---

## 常见问题排查

### 1. `.next 目录不存在` 错误

**原因**: 编译脚本 `cp -r dir/*` 不会复制隐藏目录

**解决**: 修改编译脚本，显式复制 `.next`:
```bash
cp -r .next/standalone/.next /tmp/build_output/
```

### 2. WebSocket 连接失败 (401)

**原因**: App 和 WS 服务的 `JWT_SECRET` 不一致

**解决**: 确保两个服务使用完全相同的 `JWT_SECRET`

### 3. 数据库连接超时

**原因**: 数据库服务未就绪或网络不通

**排查步骤**:
```bash
# 进入容器检查
nc -zv <db_host> <db_port>

# 检查 DATABASE_URL 格式
echo $DATABASE_URL
```

### 4. Prisma Client 错误

**原因**: `node_modules/.prisma` 未正确复制

**解决**: 确保编译脚本包含:
```bash
cp -r node_modules/.prisma /tmp/build_output/node_modules/
cp -r node_modules/@prisma /tmp/build_output/node_modules/
```

### 5. Python 执行失败

**原因**: 容器内未安装 Python 或路径不正确

**解决**: Dockerfile 需包含:
```dockerfile
RUN yum install -y python3 python3-pip
```

### 6. ws服务端日志调用
```shell
# 方法1：查看后台进程的实时日志（如果 WebSocket 在后台运行）
# 找到进程 ID
lsof -i :3001

# 方法2：重新启动 WebSocket 服务并在前台查看日志
npm run dev:ws

# 方法3：启动后台运行并用 tail 追踪日志文件（需要配置输出到文件）
npm run dev:ws 2>&1 | tee ws.log &
tail -f ws.log

# 方法4：过滤只看锁相关日志
npm run dev:ws 2>&1 | grep -E "\[Lock\]"
```

---

## 数据库更新（生产环境安全策略）

> ⚠️ **核心原则**：绝不直接执行可能破坏数据的命令，所有操作前先验证

### 🔐 安全更新流程（5步法）

#### 第1步：检查当前迁移状态

```bash
# 查看哪些迁移已应用，哪些未应用
npx prisma migrate status
```

**输出解读**：
- ✅ `Applied` - 已应用的迁移
- ❌ `Not yet applied` - 待应用的迁移
- ⚠️ `Failed` - 失败的迁移（需要处理）

#### 第2步：对比 Schema 差异（只读操作）

```bash
# 生成差异 SQL 但不执行（查看会发生什么变化）
npx prisma migrate diff \
  --from-schema-datasource prisma/schema.prisma \
  --to-schema-datamodel prisma/schema.prisma \
  --script
```

或者更简单的方式，直接查看 migration 文件：

```bash
# 查看待应用的迁移内容
cat prisma/migrations/20251217000000_add_dashboard_template/migration.sql
```

**检查要点**：
- ❌ `DROP TABLE` - 危险！会删除表
- ❌ `DROP COLUMN` - 危险！会删除列
- ❌ `ALTER COLUMN ... SET NOT NULL` - 可能失败（如果有 NULL 值）
- ✅ `CREATE TABLE` - 安全，创建新表
- ✅ `ADD COLUMN` - 安全，添加新列
- ✅ `CREATE INDEX` - 安全，创建索引

#### 第3步：备份关键数据（必做）

```bash
# 方法1：导出完整数据库
pg_dump -h <host> -U <user> -d data_canvas > backup_$(date +%Y%m%d_%H%M%S).sql

# 方法2：只导出关键表数据
pg_dump -h <host> -U <user> -d data_canvas \
  -t "User" -t "Project" -t "Row" -t "Cell" \
  > backup_tables_$(date +%Y%m%d_%H%M%S).sql

# 方法3：导出为 CSV（便于恢复单表）
psql -h <host> -U <user> -d data_canvas \
  -c "\COPY \"User\" TO 'users_backup.csv' WITH CSV HEADER"
```

#### 第4步：执行迁移

**情况A：首次部署或有完整迁移历史**
```bash
# 应用所有待执行的迁移
npx prisma migrate deploy
```

**情况B：遇到 P3005 错误（数据库已有表但无迁移记录）**

这是因为数据库表结构已存在，但 Prisma 没有迁移记录。需要建立基准：

```bash
# 1. 查看已有的迁移文件名
ls prisma/migrations/

# 2. 标记已存在的表结构为"已迁移"
#    （告诉 Prisma：这些迁移对应的表已经存在，不要再执行）
npx prisma migrate resolve --applied 20251128130727_init_postgres
npx prisma migrate resolve --applied 20251130023033_add_field_pin

# 3. 再次检查状态
npx prisma migrate status

# 4. 应用剩余迁移（只会执行新的迁移）
npx prisma migrate deploy
```

**情况C：只想同步 Schema，不关心迁移历史**
```bash
# ⚠️ 仅限于：确认没有破坏性变更后使用
npx prisma db push --accept-data-loss=false
```

#### 第5步：验证数据完整性

```bash
# 检查表是否存在
psql -h <host> -U <user> -d data_canvas -c "\dt"

# 检查数据行数
psql -h <host> -U <user> -d data_canvas -c "
SELECT 
  (SELECT COUNT(*) FROM \"User\") as users,
  (SELECT COUNT(*) FROM \"Project\") as projects,
  (SELECT COUNT(*) FROM \"Row\") as rows,
  (SELECT COUNT(*) FROM \"Cell\") as cells;
"

# 检查新字段是否添加成功
psql -h <host> -U <user> -d data_canvas -c "\d \"Project\""
```

---

### 📋 常见场景处理

#### 场景1：生产库已有数据，首次接入 Prisma 迁移

```bash
# 1. 标记所有现有迁移为已应用
npx prisma migrate resolve --applied 20251128130727_init_postgres
npx prisma migrate resolve --applied 20251130023033_add_field_pin
npx prisma migrate resolve --applied 20251217000000_add_dashboard_template

# 2. 确认状态
npx prisma migrate status
# 应该显示所有迁移都是 Applied
```

#### 场景2：新增字段/表的安全更新

```bash
# 1. 先检查迁移内容是否安全（没有 DROP 操作）
## cat prisma/migrations/prisma/migrations/20251222000000_add_cell_lock_table/migration.sql
cat prisma/migrations/<latest>/migration.sql

# 2. 备份
pg_dump ... > backup.sql

# 3. 执行迁移
npx prisma migrate deploy

# 4. 验证
psql -c "\d \"TableName\""
```

#### 场景3：迁移失败回滚

```bash
# 1. 标记迁移为回滚状态
npx prisma migrate resolve --rolled-back <migration_name>

# 2. 手动恢复数据（如果需要）
psql -h <host> -U <user> -d data_canvas < backup.sql

# 3. 修复迁移文件后重新执行
npx prisma migrate deploy
```

---

### ❌ 绝对禁止的操作

| 操作 | 风险 | 替代方案 |
|------|------|----------|
| `npx prisma migrate reset` | **删除所有数据** | 永远不要在生产环境执行 |
| `npx prisma db push --force-reset` | **删除所有数据** | 永远不要在生产环境执行 |
| 直接修改 `schema.prisma` 并 `db push` | 可能丢失列/表 | 先生成迁移文件并审查 |
| 未备份直接执行迁移 | 无法回滚 | 始终先备份 |

### 3. 初始化测试账号（仅限开发与测试环境，禁止用于生产库）

> ⚠️ **安全警告**：`prisma/init-data.sql` 中的测试账号密码是公开的，**严禁在生产数据库执行**。生产环境请通过注册流程或管理员脚本创建独立凭据。

```bash
# 仅用于本地开发 / 测试库：
psql -h localhost -p 5432 -U postgres -d data_canvas -f prisma/init-data.sql

### 测试账号

| 邮箱 | 密码 | 角色 |
|------|------|------|
| `a@test.com` | `123456` | 普通用户 |
| `b@test.com` | `123456` | 普通用户 |
| `c@test.com` | `123456` | 普通用户 |
---

## 版本变更记录

| 日期 | 版本 | 变更内容 |
|------|------|----------|
| 2025-12-12 | 1.0 | 初始版本，包含完整部署配置 |

---

## 相关文档

- [Docker 本地部署](./DOCKER_DEPLOYMENT.md)
- [WebSocket 部署](./WEBSOCKET_DEPLOYMENT.md)
- [安全加固](./SECURITY_IMPACT_ASSESSMENT.md)
- [更新日志](./CHANGELOG.md)
