# Data Canvas - Docker 部署指南

本文档描述如何使用 Docker 部署 Data Canvas 应用。

## 目录

- [快速开始](#快速开始)
- [架构说明](#架构说明)
- [文件结构](#文件结构)
- [部署步骤](#部署步骤)
- [测试账号](#测试账号)
- [生产部署](#生产部署)
- [运维命令](#运维命令)
- [常见问题](#常见问题)

---

## 快速开始

```bash
# 1. 克隆代码
git clone <repo-url>
cd data-canvas-app

# 2. 复制环境配置
cp .env.example .env
# 用 openssl rand -hex 32 生成随机值，填入 .env 的 JWT_SECRET；同时修改数据库密码

# 3. 构建并启动（首次需要构建镜像）
docker compose up -d --build

# 4. 访问应用
open http://localhost:3000
```

---

## 架构说明

```
┌─────────────────────────────────────────────────────────┐
│                    Docker Network                        │
│                                                          │
│  ┌──────────────┐  ┌──────────────┐  ┌───────────────┐  │
│  │  PostgreSQL  │  │   Next.js    │  │   WebSocket   │  │
│  │   :5432      │◄─┤    :3000     │  │    :3001      │  │
│  │              │  │  (+ Python)  │  │               │  │
│  └──────────────┘  └──────────────┘  └───────────────┘  │
└─────────────────────────────────────────────────────────┘
```

| 服务 | 容器名 | 端口 | 说明 |
|------|--------|------|------|
| PostgreSQL | data-canvas-postgres | 5432 | 数据库 |
| Next.js App | data-canvas-app | 3000 | 主应用；真实 Python 执行使用独立执行器 |
| WebSocket | data-canvas-ws | 3001 | 实时协作服务 |
| Python Executor（可选 profile） | python-executor | 8000（仅容器网络） | 独立 Python 服务，不挂载 App 文件与上传卷 |

---

## 文件结构

```
data-canvas-app/
├── APP-META/docker-config/
│   ├── Dockerfile          # app 与 ws 两个构建目标，Node 24
│   └── entrypoint.sh       # app 启动时运行 Prisma 迁移
│
├── prisma/
│   ├── schema.prisma       # 数据库表结构定义（唯一源头）
│   ├── init-data.sql       # 初始数据（测试账号）
│   └── migrations/         # Prisma 迁移文件
│
├── ci-cd/                  # CI/CD 配置模板
│   ├── README.md           # CI/CD 快速指南
│   ├── github-actions.yml  # GitHub Actions 配置
│   ├── gitlab-ci.yml       # GitLab CI 配置
│   └── Jenkinsfile         # Jenkins Pipeline 配置
│
├── scripts/
│   ├── docker-deploy.sh    # 一键部署脚本
│   ├── migrate-data.sh     # 数据迁移脚本
│   └── quick-check.sh      # 代码检查脚本
│
├── .github/workflows/      # GitHub Actions（直接可用）
│   └── ci-cd.yml
│
├── docker-compose.yml      # 开发/测试环境配置
├── docker-compose.prod.yml # 生产环境配置
├── .env.example            # 环境变量模板
└── .env.docker             # Docker 测试配置（可选）
```

### 关键设计

**数据库初始化流程**：
1. 构建镜像时安装锁定依赖并生成 Prisma Client；app 使用 standalone 产物，附带静态资源。
2. App 容器启动时运行 `prisma migrate deploy`，应用仓库里已提交的迁移。
3. WebSocket 等到 app 健康后启动；两个服务使用相同的 `JWT_SECRET` 和数据库地址。
4. 上传文件保存在 `uploads_data` 命名卷，重新创建容器后仍保留。

客户端的 `NEXT_PUBLIC_WS_URL` 在构建时写入浏览器资源。更换地址后需重新构建 app；预构建镜像也要用目标地址的构建参数，单独改变运行环境变量不会生效。

### 可选的独立 Python 执行器

默认不启动 Python 服务，App 的 `PYTHON_EXECUTOR_URL` 为空时继续使用 mock。执行真实代码时，在 `.env` 填入：

```bash
PYTHON_EXECUTOR_URL=http://python-executor:8000
PYTHON_EXECUTOR_TOKEN=<另一次 openssl rand -hex 32 生成的随机值>
```

随后运行：

```bash
# 源码部署：构建并等待服务健康
docker compose --profile python up -d --build --wait

# 生产部署：使用 CI 构建的三个镜像
docker compose -f docker-compose.prod.yml --profile python pull
docker compose -f docker-compose.prod.yml --profile python up -d --wait
```

执行器镜像只包含执行器源码和现有 Python 依赖；服务与用户代码均以非 root 运行，根文件系统只读，仅 `/tmp` 使用有大小限制的临时内存盘，移除 capabilities 并启用 `no-new-privileges`。执行器没有 App 的文件、上传卷、数据库地址、JWT 或模型密钥，仅接入 App 与执行器的专用网络，保留业务允许的外部 HTTP 请求。

这提供了与 App 分开的文件和进程环境；共享服务令牌仍存在执行器服务进程中，HTTP 出口也未限制，因此不把它当作可运行任意恶意代码的完整沙箱。关闭真实执行时清空 App 的 `PYTHON_EXECUTOR_URL`，再停止 `python-executor`。

---

## 部署步骤

### 方式一：使用部署脚本（推荐）

```bash
# 查看帮助
./scripts/docker-deploy.sh help

# 启动服务
./scripts/docker-deploy.sh start

# 停止服务
./scripts/docker-deploy.sh stop

# 重新构建并启动
./scripts/docker-deploy.sh rebuild

# 查看日志
./scripts/docker-deploy.sh logs
```

### 方式二：手动 Docker Compose

```bash
# 1. 配置环境变量
cp .env.example .env
# 编辑 .env 设置随机 JWT_SECRET、数据库密码、WebSocket 地址与可选 API Key

# 2. 构建镜像
docker compose build

# 3. 启动服务
docker compose up -d

# 4. 查看状态
docker compose ps

# 5. 查看日志
docker compose logs -f app
```

### 使用备用端口（避免冲突）

如果本地已有服务占用 3000/3001/5432 端口：

```bash
# 使用 .env.docker 配置备用端口
docker compose --env-file .env.docker up -d

# 访问 http://localhost:3010
```

---

## 测试账号

容器启动只执行迁移，不自动创建公开密码的测试账号。部署后通过注册页面创建账号。

---

## 生产部署

### 1. 环境变量配置

编辑 `.env` 文件：

```bash
# 数据库（必须修改默认密码）
POSTGRES_PASSWORD=<强密码>
DATABASE_URL=postgresql://postgres:<强密码>@postgres:5432/data_canvas

# app 与 websocket 共用的随机签名密钥（必须填写）
JWT_SECRET=<openssl rand -hex 32 生成的随机值>

# WebSocket（使用域名或公网 IP）
NEXT_PUBLIC_WS_URL=wss://your-domain.com:3001

# AI 服务（可选）
DEEPSEEK_API_KEY=your-api-key
DEEPSEEK_BASE_URL=https://api.deepseek.com

# 生产模式
NODE_ENV=production
```

### 2. 使用生产配置启动

```bash
docker compose -f docker-compose.prod.yml up -d
```

### 3. 配置反向代理（推荐）

使用 Nginx 处理 HTTPS 和 WebSocket：

```nginx
server {
    listen 443 ssl http2;
    server_name your-domain.com;

    ssl_certificate /path/to/cert.pem;
    ssl_certificate_key /path/to/key.pem;

    # 主应用
    location / {
        proxy_pass http://localhost:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    # WebSocket
    location /ws {
        proxy_pass http://localhost:3001;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_read_timeout 86400;
    }
}
```

### 4. 数据迁移（从开发环境）

```bash
# 完整迁移流程
./scripts/migrate-data.sh migrate

# 仅导出本地数据
./scripts/migrate-data.sh export

# 导入指定备份
./scripts/migrate-data.sh import docker/backups/backup_xxx.sql
```

---

## 运维命令

### 日常管理

```bash
# 查看服务状态
docker compose ps

# 查看日志
docker compose logs -f app          # 主应用
docker compose logs -f websocket    # WebSocket
docker compose logs -f postgres     # 数据库

# 重启服务
docker compose restart app

# 停止服务（保留数据）
docker compose down

# 停止并删除数据（⚠️ 慎用）
docker compose down -v
```

### 数据库操作

```bash
# 进入数据库
docker exec -it data-canvas-postgres psql -U postgres -d data_canvas

# 备份数据
docker exec data-canvas-postgres pg_dump -U postgres data_canvas > backup.sql

# 恢复数据
cat backup.sql | docker exec -i data-canvas-postgres psql -U postgres -d data_canvas
```

### 更新部署

```bash
# 拉取最新代码
git pull

# 重新构建并启动
docker compose up -d --build

# 或使用脚本
./scripts/docker-deploy.sh rebuild
```

---

## CI/CD 配置

项目在 `ci-cd/` 目录提供多种 CI/CD 平台的配置模板。

### 配置文件位置

```
ci-cd/
├── README.md           # 快速指南
├── github-actions.yml  # GitHub Actions 配置
├── gitlab-ci.yml       # GitLab CI 配置
└── Jenkinsfile         # Jenkins Pipeline 配置
```

### GitHub Actions（推荐）

已在 `.github/workflows/ci-cd.yml` 配置好，推送代码即可触发。

**流程**：
```
Push/PR → Lint检查 → 构建镜像 → 推送到 GHCR
```

**配置仓库 Secrets**（Settings → Secrets）：
- `GITHUB_TOKEN`: 自动提供，无需配置
- 如使用私有仓库，需配置 `CR_PAT`

### GitLab CI

**步骤 1**: 复制配置文件
```bash
cp ci-cd/gitlab-ci.yml .gitlab-ci.yml
```

**步骤 2**: 配置 CI/CD 变量（Settings → CI/CD → Variables）

| 变量名 | 说明 | 示例 |
|--------|------|------|
| `CI_REGISTRY` | 镜像仓库地址 | `registry.company.com` |
| `CI_REGISTRY_USER` | 仓库用户名 | `deploy-user` |
| `CI_REGISTRY_PASSWORD` | 仓库密码 | `***` |
| `DEPLOY_SSH_KEY` | 部署服务器私钥（可选） | SSH 私钥内容 |
| `DEPLOY_HOST` | 部署服务器地址（可选） | `10.0.0.100` |

**步骤 3**: 推送代码触发流水线
```bash
git add .gitlab-ci.yml
git commit -m "chore: add GitLab CI"
git push
```

### Jenkins

**步骤 1**: 复制配置文件
```bash
cp ci-cd/Jenkinsfile Jenkinsfile
```

**步骤 2**: 在 Jenkins 配置凭据（Manage Jenkins → Credentials）

| 凭据 ID | 类型 | 说明 |
|---------|------|------|
| `docker-registry-credentials` | Username/Password | Docker 仓库账号 |
| `deploy-ssh-key` | SSH Private Key | 部署服务器私钥 |

**步骤 3**: 创建 Pipeline 项目
1. 新建 Item → Pipeline
2. Pipeline → Definition: Pipeline script from SCM
3. SCM: Git，填入仓库地址
4. Script Path: `Jenkinsfile`

### 核心构建命令

无论使用哪个 CI 平台，核心构建步骤相同：

```bash
# 1. 代码检查
npm ci --legacy-peer-deps
npx prisma generate
npx tsc --noEmit

# 2. 构建镜像
docker build -f APP-META/docker-config/Dockerfile --target app --build-arg NEXT_PUBLIC_WS_URL=wss://your-domain.com/ws -t ${REGISTRY}/data-canvas/app:${TAG} .
docker build -f APP-META/docker-config/Dockerfile --target ws -t ${REGISTRY}/data-canvas/ws:${TAG} .
docker build -f server/python-executor/Dockerfile -t ${REGISTRY}/data-canvas/python-executor:${TAG} server/python-executor

# 3. 推送镜像
docker push ${REGISTRY}/data-canvas/app:${TAG}
docker push ${REGISTRY}/data-canvas/ws:${TAG}
docker push ${REGISTRY}/data-canvas/python-executor:${TAG}

# 4. 部署（SSH 到目标服务器）
ssh deploy@server "cd /opt/data-canvas && docker compose pull && docker compose up -d"
```

### 镜像标签规范

| 分支/场景 | 标签格式 | 示例 |
|-----------|----------|------|
| main 分支 | `latest` | `data-canvas-app:latest` |
| develop 分支 | `develop-{commit}` | `data-canvas-app:develop-a1b2c3d` |
| 版本标签 | `{version}` | `data-canvas-app:v1.0.0` |
| PR | `pr-{number}` | `data-canvas-app:pr-123` |

### 自动部署配置

如需自动部署到服务器，需要：

1. **准备目标服务器**
   ```bash
   # 在目标服务器
   mkdir -p /opt/data-canvas
   cd /opt/data-canvas
   
   # 复制 docker-compose.yml 和 .env
   scp user@dev:/path/to/docker-compose.yml .
   scp user@dev:/path/to/.env .
   ```

2. **配置 SSH 免密登录**
   ```bash
   # 在 CI 服务器生成密钥（如已有可跳过）
   ssh-keygen -t ed25519 -C "ci-deploy"
   
   # 将公钥添加到目标服务器
   ssh-copy-id deploy@target-server
   ```

3. **将私钥添加到 CI 变量**
   - GitLab: `DEPLOY_SSH_KEY` 变量
   - Jenkins: `deploy-ssh-key` 凭据

---

## 常见问题

### Q: 数据库表没有创建？

**A:** App 容器首次启动时会自动创建表。检查日志：
```bash
docker logs data-canvas-app | head -50
# 应该看到 "CREATE TABLE" 和 "INSERT 0 4" 等输出
```

### Q: 登录失败，提示用户不存在？

**A:** 
1. 确认数据库已初始化：`docker logs data-canvas-app | grep INSERT`
2. 如果没有，可能需要重置数据：`docker compose down -v && docker compose up -d`

### Q: WebSocket 连接失败？

**A:** 
1. 检查 `NEXT_PUBLIC_WS_URL` 配置
2. 如果用 HTTPS，WebSocket 也要用 `wss://`
3. 检查防火墙是否开放端口

### Q: 修改 schema.prisma 后如何更新？

**A:** 只需重新构建镜像：
```bash
docker compose up -d --build
```
构建过程会自动从新的 schema 生成 SQL。

### Q: Python 脚本执行失败？

**A:** App 镜像已包含 Python3 和常用包。检查：
```bash
docker exec data-canvas-app python3 --version
docker exec data-canvas-app pip list
```

### Q: 如何完全重置？

**A:**
```bash
# 删除所有容器和数据
docker compose down -v

# 删除镜像
docker rmi data-canvas-app-app data-canvas-app-websocket

# 重新部署
docker compose up -d --build
```

---

## 技术支持

如有问题，请：
1. 查看容器日志：`docker compose logs`
2. 检查健康状态：`docker compose ps`
3. 提交 Issue 或联系维护团队
