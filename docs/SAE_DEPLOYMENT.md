# 阿里云 SAE 部署指南

本文档详细说明如何将 Data Canvas 部署到阿里云 SAE（Serverless 应用引擎）。

## 📋 目录

- [架构说明](#架构说明)
- [前置准备](#前置准备)
- [阿里云资源创建](#阿里云资源创建)
- [配置 GitHub Secrets](#配置-github-secrets)
- [本地构建测试](#本地构建测试)
- [部署验证](#部署验证)
- [常见问题](#常见问题)

---

## 架构说明

```
                        ┌─────────────────────┐
                        │    阿里云 SLB       │
                        │   (负载均衡器)      │
                        └──────────┬──────────┘
                                   │
                    ┌──────────────┼──────────────┐
                    │              │              │
                    ▼              ▼              ▼
            ┌─────────────┐ ┌─────────────┐ ┌─────────────┐
            │   SAE App   │ │SAE WebSocket│ │   (扩展)    │
            │  (Next.js)  │ │   (ws)      │ │             │
            │  Port 3000  │ │  Port 3001  │ │             │
            └──────┬──────┘ └──────┬──────┘ └─────────────┘
                   │               │
                   └───────┬───────┘
                           │
                    ┌──────▼──────┐
                    │ 阿里云 RDS  │
                    │ PostgreSQL  │
                    └─────────────┘
```

### 组件说明

| 组件 | 说明 | 端口 |
|------|------|------|
| **SAE App** | Next.js 主应用，处理 Web 请求和 API | 3000 |
| **SAE WebSocket** | WebSocket 服务，处理实时协作 | 3001 |
| **RDS PostgreSQL** | 数据库服务 | 5432 |

---

## 前置准备

### 1. 阿里云账号

- 开通以下服务：
  - SAE（Serverless 应用引擎）
  - ACR（容器镜像服务）
  - RDS PostgreSQL
  - SLB（负载均衡）

### 2. 本地环境

```bash
# 确保安装 Docker
docker --version

# 确保安装 aliyun CLI（可选）
aliyun --version
```

### 3. 域名（可选但推荐）

- 备案域名用于生产环境
- 配置 SSL 证书

---

## 阿里云资源创建

### Step 1: 创建 RDS PostgreSQL

1. 登录阿里云控制台 → RDS
2. 创建实例：
   - **引擎**: PostgreSQL 16
   - **规格**: 2核4G（可根据需求调整）
   - **存储**: 50GB SSD
   - **网络**: 选择 VPC
3. 创建数据库：
   - 数据库名: `data_canvas`
   - 字符集: `UTF-8`
4. 创建账号：
   - 用户名: `data_canvas_user`
   - 权限: 读写
5. 配置白名单：
   - 添加 SAE 应用所在 VPC 的网段

**记录连接信息：**
```
DATABASE_URL=postgresql://data_canvas_user:密码@rm-xxx.pg.rds.aliyuncs.com:5432/data_canvas?schema=public&connection_limit=30
```

### Step 2: 创建 ACR 镜像仓库

1. 登录阿里云控制台 → 容器镜像服务
2. 创建命名空间: `data-canvas`
3. 创建镜像仓库:
   - `data-canvas-app` (Next.js 应用)
   - `data-canvas-websocket` (WebSocket 服务)
4. 记录仓库地址:
   ```
   registry.cn-hangzhou.aliyuncs.com/data-canvas/data-canvas-app
   registry.cn-hangzhou.aliyuncs.com/data-canvas/data-canvas-websocket
   ```

### Step 3: 创建 SAE 应用

#### 3.1 创建 Next.js 应用

1. SAE 控制台 → 创建应用
2. 基本信息：
   - 应用名称: `data-canvas-app`
   - 命名空间: 选择或创建
3. 部署配置：
   - 镜像来源: ACR
   - 镜像地址: `registry.cn-hangzhou.aliyuncs.com/data-canvas/data-canvas-app:latest`
4. 规格配置：
   - CPU: 2核
   - 内存: 4GB
   - 实例数: 2（高可用）
5. 环境变量：
   ```
   NODE_ENV=production
   DATABASE_URL=postgresql://...（RDS 连接串）
   NEXT_PUBLIC_WS_URL=wss://your-domain.com/ws
   DEEPSEEK_API_KEY=your-api-key
   ```
6. 健康检查：
   - 路径: `/api/health`
   - 端口: 3000

#### 3.2 创建 WebSocket 应用

1. SAE 控制台 → 创建应用
2. 基本信息：
   - 应用名称: `data-canvas-websocket`
3. 部署配置：
   - 镜像地址: `registry.cn-hangzhou.aliyuncs.com/data-canvas/data-canvas-websocket:latest`
4. 规格配置：
   - CPU: 1核
   - 内存: 2GB
   - 实例数: 1（WebSocket 建议单实例，避免状态不一致）
5. 环境变量：
   ```
   NODE_ENV=production
   WS_PORT=3001
   ```
6. 健康检查：
   - 路径: `/health`
   - 端口: 3001

### Step 4: 配置 SLB

1. 创建 SLB 实例
2. 配置监听：
   - HTTP 80 → 重定向到 HTTPS
   - HTTPS 443 → 转发到 SAE App (3000)
   - WSS 443/ws → 转发到 SAE WebSocket (3001)
3. 上传 SSL 证书
4. 配置 WebSocket 超时：
   - 连接超时: 300s
   - 读超时: 300s

---

## 配置 GitHub Secrets

在 GitHub 仓库设置中添加以下 Secrets：

| Secret 名称 | 说明 | 示例值 |
|-------------|------|--------|
| `ALIYUN_ACR_USERNAME` | ACR 用户名 | 阿里云账号或 RAM 用户 |
| `ALIYUN_ACR_PASSWORD` | ACR 密码 | ACR 固定密码 |
| `ALIYUN_ACCESS_KEY_ID` | 阿里云 AccessKey ID | LTAI5t... |
| `ALIYUN_ACCESS_KEY_SECRET` | 阿里云 AccessKey Secret | xxx... |
| `SAE_APP_ID` | SAE 应用 ID (Next.js) | 0b2c4d5e-... |
| `SAE_WEBSOCKET_APP_ID` | SAE 应用 ID (WebSocket) | 1a2b3c4d-... |

### 获取方式

1. **ACR 凭证**: 容器镜像服务 → 访问凭证
2. **AccessKey**: RAM 访问控制 → 用户 → 创建 AccessKey
3. **SAE App ID**: SAE 控制台 → 应用详情 → 基本信息

---

## 本地构建测试

在推送到阿里云之前，先本地测试 Docker 构建：

### 1. 构建镜像

```bash
cd data-canvas-app

# 构建 Next.js 应用
docker build -t data-canvas-app:test .

# 构建 WebSocket 服务
docker build -t data-canvas-websocket:test -f Dockerfile.websocket .
```

### 2. 本地运行测试

```bash
# 使用 docker-compose 启动完整环境
docker-compose -f docker-compose.prod.yml up -d

# 查看日志
docker-compose -f docker-compose.prod.yml logs -f

# 停止
docker-compose -f docker-compose.prod.yml down
```

### 3. 验证

- 访问 http://localhost:3000
- 检查 WebSocket 连接: ws://localhost:3001

---

## 部署验证

### 自动部署

推送代码到 `main` 分支后，GitHub Actions 会自动：
1. 构建 Docker 镜像
2. 推送到 ACR
3. 部署到 SAE

### 手动部署

也可以在 GitHub Actions 页面手动触发 `workflow_dispatch`。

### 验证步骤

1. **检查 SAE 应用状态**
   - 登录 SAE 控制台
   - 确认实例状态为"运行中"

2. **检查应用日志**
   ```bash
   # 或在 SAE 控制台查看日志
   ```

3. **访问应用**
   - 主应用: https://your-domain.com
   - WebSocket: wss://your-domain.com/ws

4. **功能测试**
   - 登录/注册
   - 创建项目
   - 多人协作（开两个浏览器窗口）

---

## 常见问题

### Q1: 数据库连接失败

**检查项：**
- RDS 白名单是否包含 SAE VPC 网段
- DATABASE_URL 格式是否正确
- 数据库账号权限

### Q2: WebSocket 连接断开

**检查项：**
- SLB WebSocket 超时配置
- NEXT_PUBLIC_WS_URL 是否正确
- 客户端心跳间隔（当前 15s）

### Q3: 冷启动慢

**解决方案：**
- SAE 设置最小实例数 ≥ 1
- 使用预热机制

### Q4: 镜像构建失败

**检查项：**
- package-lock.json 是否提交
- Prisma schema 是否正确
- Node.js 版本兼容性

---

## 运维建议

### 监控告警

1. 配置 ARMS 应用监控
2. 设置 CPU/内存告警阈值
3. 配置错误率告警

### 日志管理

1. 对接 SLS 日志服务
2. 配置日志保留策略
3. 设置关键错误告警

### 备份策略

1. RDS 自动备份（每日）
2. 配置跨地域备份（可选）

### 扩容策略

| 场景 | 建议配置 |
|------|---------|
| 日常使用 (< 30 人) | App: 1实例, WS: 1实例 |
| 中等负载 (30-70 人) | App: 2实例, WS: 1实例 |
| 高负载 (> 70 人) | App: 自动扩缩, WS: 考虑 Redis |

---

## 成本估算

| 服务 | 规格 | 月费用（估算） |
|------|------|---------------|
| SAE App | 2核4G × 2 | ¥200-400 |
| SAE WebSocket | 1核2G × 1 | ¥50-100 |
| RDS PostgreSQL | 2核4G | ¥400-600 |
| SLB | 按量 | ¥50-100 |
| ACR | 基础版 | 免费 |
| **合计** | | **¥700-1200/月** |

---

## 联系支持

如遇到部署问题，请：
1. 查看 SAE 应用日志
2. 检查 GitHub Actions 执行日志
3. 联系开发团队
