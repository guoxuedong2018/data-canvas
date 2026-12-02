<p align="center">
  <h1 align="center">DataCanvas</h1>
  <p align="center">
    <strong>An open-source, Agentic collaborative workbench for structured data construction, review, and analysis.</strong><br/>
    Spreadsheet editing · Canvas review · Data dashboard — all in one workspace.
  </p>
  <p align="center">
    <a href="#quick-start"><img src="https://img.shields.io/badge/Quick_Start-↓-brightgreen?style=flat-square" alt="Quick Start"/></a>
    <a href="https://github.com/guoxuedong2018/data-canvas/blob/main/LICENSE"><img src="https://img.shields.io/badge/License-DataCanvas_(Apache_2.0_with_Commercial_Terms)-blue?style=flat-square" alt="License"/></a>
    <img src="https://img.shields.io/badge/Next.js-16-black?style=flat-square&logo=next.js" alt="Next.js"/>
    <img src="https://img.shields.io/badge/TypeScript-5-blue?style=flat-square&logo=typescript" alt="TypeScript"/>
    <img src="https://img.shields.io/badge/PostgreSQL-16-336791?style=flat-square&logo=postgresql" alt="PostgreSQL"/>
    <a href="https://github.com/guoxuedong2018/data-canvas"><img src="https://img.shields.io/github/stars/guoxuedong2018/data-canvas?style=flat-square" alt="Stars"/></a>
  </p>
  <p align="center">
    <a href="#-快速开始">中文文档 ↓</a>
  </p>
</p>

---

## ✨ Why Data Canvas?

Most data tools force you to choose: a spreadsheet **or** a dashboard **or** a review interface. Data Canvas combines all three into a single collaborative workspace with real-time sync, making it ideal for:

- **Data labeling & annotation** — teams collaborate on structured datasets with rich field types
- **Data review & QA** — canvas view for detailed single-record inspection with AI-assisted validation
- **Data analysis** — drag-and-drop dashboards with charts, KPIs, and comparison tables

### Key Features

| Feature | Description |
|---------|-------------|
| 🔄 **Real-time Collaboration** | WebSocket-powered multi-user editing with presence indicators, cell locking, and conflict detection |
| 📊 **Three View Modes** | Table (Build), Canvas (Review), and Dashboard (Visualize) — switch seamlessly |
| 🤖 **AI-Powered Fields** | Auto-populate fields using LLM (DeepSeek/GPT-compatible) or Python scripts |
| 📋 **Spreadsheet UX** | Virtual scrolling (1000+ rows), multi-select, copy/paste, drag-fill, column reorder & freeze |
| 📈 **Drag-and-Drop Dashboards** | Bar, line, pie, KPI, table widgets with configurable aggregation rules |
| 🔒 **Row & Field Level Locking** | Persistent locks by admins, ephemeral locks during editing |
| 📤 **Import / Export** | CSV, Excel, JSON import; CSV/JSON export with filter support |
| 🌐 **Offline Support** | Queue edits offline, auto-sync when reconnected |
| 🐳 **One-Command Deploy** | Docker Compose with PostgreSQL, app, and WebSocket services |

---

## 🚀 Quick Start

### Option 1: Docker (Recommended)

**Prerequisites:** [Docker Desktop](https://www.docker.com/products/docker-desktop/) or [OrbStack](https://orbstack.dev/) (macOS)

```bash
# 1. Clone the repository
git clone https://github.com/guoxuedong2018/data-canvas.git
cd data-canvas

# 2. Create environment file
cp .env.example .env
# Edit .env and set JWT_SECRET to a secure random string

# 3. Start all services
docker compose up -d

# 4. Open the app
open http://localhost:3000
```

### Option 2: Local Development

**Prerequisites:** Node.js 20 LTS (recommended), PostgreSQL 14+

```bash
# 1. Install dependencies
npm install

# 2. Configure environment
cp .env.example .env

# 3. Start PostgreSQL (pick one)
# Option A: Docker
docker run -d --name data-canvas-postgres \
  -e POSTGRES_USER=postgres \
  -e POSTGRES_PASSWORD=postgres \
  -e POSTGRES_DB=data_canvas \
  -p 5432:5432 postgres:16-alpine

# Option B: Homebrew (macOS)
# brew install postgresql@16 && brew services start postgresql@16 && createdb data_canvas

# 4. Initialize database
npx prisma migrate deploy
npx prisma generate

# 5. Seed test accounts (development/testing ONLY — never run on production!)
psql -d data_canvas < prisma/init-data.sql

# 6. Start dev servers (Next.js + WebSocket)
npm run dev:all

# 7. Open
open http://localhost:3000
```

> **⚠️ Order matters:** make sure step 1 (`npm install`) completes **successfully** before running any `npx prisma ...` command. If dependencies are missing, `npx` downloads the newest Prisma release from the registry — which may be an incompatible pre-release — instead of the pinned version in `package.json`. If `npm install` fails, see [Troubleshooting](#-troubleshooting).

### Test Accounts (after seeding)

| Email | Password | Role |
|-------|----------|------|
| `a@test.com` | `123456` | User |
| `b@test.com` | `123456` | User |
| `c@test.com` | `123456` | User |
| `admin@test.com` | `admin123` | Admin |

---

## 🏗️ Architecture

```
┌──────────────────────────────────────────────────────────────────────┐
│                         Browser (Client)                             │
│  ┌───────────┐   ┌───────────┐   ┌───────────┐                      │
│  │  Build    │   │  Review   │   │ Visualize │   ← Three view modes │
│  │  (Table)  │   │ (Canvas)  │   │(Dashboard)│                      │
│  └─────┬─────┘   └─────┬─────┘   └─────┬─────┘                      │
│        └───────────────┼───────────────┘                             │
│                        ▼                                             │
│              ┌─────────────────┐                                     │
│              │  Zustand Store  │   ← Global state management        │
│              └────────┬────────┘                                     │
└───────────────────────┼──────────────────────────────────────────────┘
                        │
        ┌───────────────┼───────────────┐
        ▼               ▼               ▼
┌──────────────┐ ┌──────────────┐ ┌──────────────┐
│  Next.js 15  │ │  WebSocket   │ │  PostgreSQL  │
│  API Routes  │ │  Server (ws) │ │  + Prisma    │
│  :3000       │ │  :3001       │ │  :5432       │
│              │ └──────────────┘ └──────────────┘
│  ┌─────────┐ │
│  │Workflow │ │        ┌──────────────┐
│  │ Worker  │─┼───────▶│    Redis     │  ← BullMQ queue (optional)
│  └────┬────┘ │        │    :6379     │    Falls back to in-memory
│       │      │        └──────────────┘    queue when not configured
│       ▼      │
│  ┌─────────┐ │        ┌──────────────┐
│  │ Python  │─┼───────▶│   Python     │  ← Sandboxed code executor
│  │Executor │ │        │  Executor    │
│  └─────────┘ │        │  (FastAPI)   │
│              │        │  :8000       │
└──────────────┘        └──────────────┘
```

### Tech Stack

| Layer | Technology |
|-------|-----------|
| Framework | Next.js 15 (App Router) |
| Language | TypeScript |
| Styling | Tailwind CSS |
| UI Components | Radix UI + shadcn/ui |
| Table Engine | react-data-grid (virtualized) |
| State | Zustand |
| Database | PostgreSQL + Prisma ORM |
| Real-time | WebSocket (`ws`) + SSE |
| Charts | Recharts |
| Workflow Queue | BullMQ (Redis) / In-memory fallback |
| Code Executor | Python 3 (FastAPI sandbox) |
| AI Integration | DeepSeek API (OpenAI-compatible) |

---

## 📁 Project Structure

```
data-canvas/
├── src/
│   ├── app/                    # Next.js App Router
│   │   ├── page.tsx            # Main page entry
│   │   ├── layout.tsx          # Global layout
│   │   └── api/                # API routes
│   │       ├── auth/           #   Authentication
│   │       ├── projects/       #   Project CRUD + sub-resources
│   │       ├── execute/        #   AI / Python execution
│   │       └── health/         #   Health check
│   ├── components/             # React components
│   │   ├── TableViewV2/        #   Spreadsheet engine (react-data-grid)
│   │   ├── CanvasView.tsx      #   Canvas review mode
│   │   ├── VisualizeView.tsx   #   Dashboard mode
│   │   ├── visualize/          #   Chart widgets (Bar, Line, Pie, KPI, Table)
│   │   ├── widgets/            #   Field widgets (Iframe, Image, HTML, etc.)
│   │   └── ui/                 #   shadcn/ui base components
│   ├── lib/                    # Core libraries
│   │   ├── store.ts            #   Zustand global state
│   │   ├── collaborationManager.ts  #   WebSocket collaboration
│   │   ├── api.ts              #   API client
│   │   └── auth.ts             #   JWT auth utilities
│   └── types/                  # TypeScript type definitions
├── server/                     # WebSocket & Python executor services
├── prisma/                     # Database schema & migrations
├── APP-META/docker-config/     # Docker build configuration
├── scripts/                    # Quality gates & deployment scripts
└── docs/                       # Documentation & feature specs
```

---

## 🛠️ Development

### Available Scripts

| Command | Description |
|---------|-------------|
| `npm run dev` | Start Next.js dev server (`:3000`) |
| `npm run dev:ws` | Start WebSocket server (`:3001`) |
| `npm run dev:all` | Start both Next.js + WebSocket |
| `npm run build` | Production build |
| `npm run start` | Start production server |
| `npm run lint` | Run Biome check |
| `npm run check` | Fast static & unit gates |
| `npm run gates` | Full 12-gate verification suite |

### Database Operations

```bash
# Sync schema (dev)
npx prisma db push

# Create migration (production)
npx prisma migrate dev --name <migration-name>

# Generate Prisma Client
npx prisma generate

# Visual database browser
npx prisma studio
```

### Environment Variables

| Variable | Required | Description |
|----------|----------|-------------|
| `DATABASE_URL` | ✅ | PostgreSQL connection string |
| `JWT_SECRET` | ✅ | JWT signing key (App & WS must match) |
| `NEXT_PUBLIC_WS_URL` | ✅ | WebSocket URL for clients |
| `DEEPSEEK_API_KEY` | ❌ | AI field feature (optional) |
| `DEEPSEEK_BASE_URL` | ❌ | AI service endpoint (optional) |
| `PYTHON_EXECUTOR_URL` | ❌ | Python code executor (optional) |
| `REDIS_URL` | ❌ | BullMQ for workflow jobs (optional) |
| `ENABLE_LEGACY_AUTH` | ❌ | Enable `x-user-id` header auth (default: off, **never enable in production**) |

See `.env.example` for the full template with comments.

> **Note:** `.env.example` does not ship a `JWT_SECRET`. The app falls back to a development-only default, but you **must** set a strong random value before deploying to production.

---

## 🐛 Troubleshooting

### `npm install` fails with `EALLOWREMOTE` / "Refusing to fetch ..."

npm only trusts tarball URLs whose host matches your configured registry. With a private or mirror registry you may see:

```
npm error code EALLOWREMOTE
npm error Fetching packages of type "remote" have been disabled
```

The committed `package-lock.json` resolves every dependency from the canonical registry (`registry.npmjs.org`), so npm rewrites the host automatically (`replace-registry-host` defaults to `npmjs`). If you still hit this error, force the rewrite:

```bash
npm config set replace-registry-host always
```

> Never commit a lockfile whose `resolved` URLs point at a private mirror — it breaks everyone using a different registry.

### Install scripts are blocked (npm >= 11)

Newer npm versions refuse to run `postinstall` scripts unless explicitly allowed, leaving **Prisma Client ungenerated**:

```
npm warn install-scripts  12 packages had install scripts blocked ...
```

Approve the packages this project needs (also declared in `package.json` → `allowScripts`), then generate the client:

```bash
npm install-scripts approve @prisma/client @prisma/engines prisma esbuild sharp
npx prisma generate
```

### `npx prisma` downloads an unexpected major version

Run `npm install` first. Without a local install, `npx` fetches the newest release from the registry (possibly a pre-release) instead of the pinned `prisma@6.19.0`.

### `turbo.createProject is not supported by the wasm bindings`

The native SWC binary is missing or corrupted, so Next.js falls back to WASM (which Turbopack does not support). Reinstall it:

```bash
rm -rf node_modules/@next/swc-*
npm install
```

### `Unsupported engine` warnings for `better-sqlite3`

Use Node.js 20 LTS. Very new Node majors (e.g. 26) are outside its supported range and emit `EBADENGINE` warnings. The package is a leftover devDependency and is not used by the app.

---

## 📖 Documentation

| Document | Description |
|----------|-------------|
| [CHANGELOG](./docs/CHANGELOG.md) | Version history and release notes |
| [Testing & Gates](./docs/TESTING.md) | Quality gates, E2E, API contract & baselines |
| [Docker Deployment](./docs/DOCKER_DEPLOYMENT.md) | Complete Docker deployment guide |
| [WebSocket Deployment](./docs/WEBSOCKET_DEPLOYMENT.md) | WebSocket server setup and scaling |
| [Scalability Analysis](./docs/archive/SCALABILITY_ANALYSIS.md) | Architecture scalability considerations |

---

## 🚢 Deployment

### Docker One-Click Deploy

```bash
# View help
./scripts/docker-deploy.sh help

# Start all services
./scripts/docker-deploy.sh start

# Stop services
./scripts/docker-deploy.sh stop

# Rebuild after code update
./scripts/docker-deploy.sh rebuild

# View logs
./scripts/docker-deploy.sh logs

# Clean up containers and images
./scripts/docker-deploy.sh clean
```

### Production Deployment

For production, use `docker-compose.prod.yml` with pre-built images. See the [Docker Deployment Guide](./docs/DOCKER_DEPLOYMENT.md) for details on:
- Reverse proxy configuration (Nginx/Caddy)
- SSL/TLS setup
- Database backup strategy
- Horizontal scaling

---

## 🤝 Contributing

Contributions are welcome! Here's how to get started:

1. **Fork** the repository
2. **Create a branch** for your feature: `git checkout -b feature/my-feature`
3. **Make changes** and test: `npm run check`
4. **Commit** with a clear message
5. **Open a Pull Request** describing your changes

### Development Guidelines

- Follow the existing TypeScript patterns and naming conventions
- Run `npm run lint` before committing
- Add tests for new API endpoints
- Update documentation for any user-facing changes
- Keep components focused — prefer composition over monolithic files

### Reporting Issues

Found a bug? Please [open an issue](https://github.com/guoxuedong2018/data-canvas/issues) with:
- Steps to reproduce
- Expected vs actual behavior
- Environment details (OS, Node.js version, browser)

---

## 🔒 Security

- **Never commit** `.env` files with real secrets
- Always set a strong random `JWT_SECRET` in production
- Use HTTPS in production (configure via reverse proxy)
- The legacy `x-user-id` header authentication is disabled by default; do **not** set `ENABLE_LEGACY_AUTH=true` in production
- Rotate API keys regularly

If you discover a security vulnerability, please follow [SECURITY.md](./SECURITY.md) and report it privately via GitHub Security Advisories instead of opening a public issue.

---

## 📄 License

Copyright (c) 2026 Sheldon GUO (https://github.com/guoxuedong2018).

DataCanvas is licensed under the **[DataCanvas Open Source License](./LICENSE)** (based on Apache License 2.0 with additional commercial & attribution conditions):

- **Free for personal, academic, and internal single-tenant business self-hosting.**
- **Commercial multi-tenant SaaS / PaaS hosting or paid redistribution** requires a separate prior written commercial license.
- **DataCanvas logos, brand marks, and copyright notices** in the UI and source code must be preserved.
- Provided strictly **"AS IS"** without warranty or liability of any kind.
- External contributions are governed by the [Contributor License Agreement (CLA)](./CLA.md).

---

## 🙏 Acknowledgments

Built with these excellent open-source projects:

- [Next.js](https://nextjs.org/) — React framework
- [Prisma](https://www.prisma.io/) — Next-generation ORM
- [react-data-grid](https://github.com/adazzle/react-data-grid) — Virtualized spreadsheet
- [Recharts](https://recharts.org/) — React charting library
- [shadcn/ui](https://ui.shadcn.com/) — Beautiful UI components
- [Zustand](https://github.com/pmndrs/zustand) — Lightweight state management

---

<p align="center">
  <strong>If you find Data Canvas useful, please ⭐ star the repo to support the project!</strong>
</p>

---
---

<p align="center">
  <h1 align="center">📊 Data Canvas</h1>
  <p align="center">
    <strong>开源的多人实时协作数据管理与可视化平台</strong><br/>
    表格编辑 · 画布审阅 · 数据看板 — 一个平台全搞定
  </p>
</p>

## ✨ 为什么选择 Data Canvas？

大多数数据工具让你三选一：表格 **或** 看板 **或** 审阅界面。Data Canvas 将三者融合到一个实时协作工作空间中，适用于：

- **数据标注与清洗** — 团队在结构化数据集上协作，支持丰富的字段类型
- **数据审阅与质检** — 画布视图逐条查看详细数据，AI 辅助校验
- **数据分析** — 拖拽式仪表盘，支持图表、KPI 卡片和对比表

### 核心功能

| 功能 | 说明 |
|------|------|
| 🔄 **实时协作** | WebSocket 多人编辑，在线用户显示，单元格锁定，冲突检测 |
| 📊 **三种视图** | 表格 (Build)、画布 (Review)、看板 (Visualize) — 无缝切换 |
| 🤖 **AI 字段** | 用 LLM (DeepSeek/GPT 兼容) 或 Python 脚本自动填充字段 |
| 📋 **表格体验** | 虚拟滚动 (1000+ 行)、多选、复制粘贴、拖拽填充、列排序冻结 |
| 📈 **拖拽看板** | 柱状图、折线图、饼图、KPI、表格组件，可配聚合规则 |
| 🔒 **行列级锁定** | 管理员持久锁定，编辑时临时锁定 |
| 📤 **导入导出** | CSV/Excel/JSON 导入，CSV/JSON 导出（支持筛选） |
| 🌐 **离线支持** | 离线编辑自动排队，重连后同步 |
| 🐳 **一键部署** | Docker Compose 含 PostgreSQL + App + WebSocket |

---

## 🚀 快速开始

### 方式一：Docker 部署（推荐）

**前提：** 安装 [Docker Desktop](https://www.docker.com/products/docker-desktop/) 或 [OrbStack](https://orbstack.dev/)（macOS 推荐）

```bash
# 1. 克隆仓库
git clone https://github.com/guoxuedong2018/data-canvas.git
cd data-canvas

# 2. 创建环境变量文件
cp .env.example .env
# 编辑 .env，将 JWT_SECRET 设为安全的随机字符串

# 3. 一键启动
docker compose up -d

# 4. 访问应用
open http://localhost:3000
```

### 方式二：本地开发

**前提：** Node.js 20 LTS（推荐）、PostgreSQL 14+

```bash
# 1. 安装依赖
npm install

# 2. 配置环境变量
cp .env.example .env

# 3. 启动 PostgreSQL（二选一）
# 方式 A: Docker（推荐）
docker run -d --name data-canvas-postgres \
  -e POSTGRES_USER=postgres \
  -e POSTGRES_PASSWORD=postgres \
  -e POSTGRES_DB=data_canvas \
  -p 5432:5432 postgres:16-alpine

# 方式 B: Homebrew (macOS)
# brew install postgresql@16 && brew services start postgresql@16 && createdb data_canvas

# 4. 初始化数据库
npx prisma migrate deploy
npx prisma generate

# 5. 导入测试账号（仅限开发/测试库，禁止在生产数据库执行）
psql -d data_canvas < prisma/init-data.sql

# 6. 启动开发服务器
npm run dev:all    # Next.js + WebSocket 同时启动

# 7. 访问
open http://localhost:3000
```

> **⚠️ 顺序很重要：** 请务必确认第 1 步 `npm install` **成功**后，再执行任何 `npx prisma ...` 命令。若本地没有依赖，`npx` 会去仓库下载最新的 Prisma（可能是与项目不兼容的**预发布版本**），而不是 `package.json` 里锁定的版本。若 `npm install` 失败，请见 [常见问题排查](#-常见问题排查)。

### 测试账号

| 邮箱 | 密码 | 角色 |
|------|------|------|
| `a@test.com` | `123456` | 普通用户 |
| `b@test.com` | `123456` | 普通用户 |
| `c@test.com` | `123456` | 普通用户 |
| `admin@test.com` | `admin123` | 管理员 |

---

## 🏗️ 项目架构

```
┌──────────────────────────────────────────────────────────────────────┐
│                         客户端（浏览器）                               │
│  ┌───────────┐   ┌───────────┐   ┌───────────┐                      │
│  │  Build    │   │  Review   │   │ Visualize │  ← 三种视图模式       │
│  │  (表格)   │   │  (画布)   │   │  (看板)   │                      │
│  └─────┬─────┘   └─────┬─────┘   └─────┬─────┘                      │
│        └───────────────┼───────────────┘                             │
│                        ▼                                             │
│              ┌─────────────────┐                                     │
│              │  Zustand Store  │  ← 全局状态管理                      │
│              └────────┬────────┘                                     │
└───────────────────────┼──────────────────────────────────────────────┘
                        │
        ┌───────────────┼───────────────┐
        ▼               ▼               ▼
┌──────────────┐ ┌──────────────┐ ┌──────────────┐
│  Next.js 15  │ │  WebSocket   │ │  PostgreSQL  │
│  API Routes  │ │  Server (ws) │ │  + Prisma    │
│  :3000       │ │  :3001       │ │  :5432       │
│              │ └──────────────┘ └──────────────┘
│  ┌─────────┐ │
│  │Workflow │ │        ┌──────────────┐
│  │ Worker  │─┼───────▶│    Redis     │  ← BullMQ 队列（可选）
│  └────┬────┘ │        │    :6379     │    未配置时回退内存队列
│       │      │        └──────────────┘
│       ▼      │
│  ┌─────────┐ │        ┌──────────────┐
│  │ Python  │─┼───────▶│   Python     │  ← 沙箱代码执行器
│  │Executor │ │        │  Executor    │
│  └─────────┘ │        │  (FastAPI)   │
│              │        │  :8000       │
└──────────────┘        └──────────────┘
```

### 技术栈

| 层级 | 技术 |
|------|------|
| 框架 | Next.js 15 (App Router) |
| 语言 | TypeScript |
| 样式 | Tailwind CSS |
| UI 组件 | Radix UI + shadcn/ui |
| 表格引擎 | react-data-grid（虚拟滚动） |
| 状态管理 | Zustand |
| 数据库 | PostgreSQL + Prisma ORM |
| 实时通信 | WebSocket (`ws`) + SSE |
| 图表 | Recharts |
| 工作流队列 | BullMQ (Redis) / 内存队列回退 |
| 代码执行器 | Python 3（FastAPI 沙箱） |
| AI 集成 | DeepSeek API（OpenAI 兼容） |

---

## 📁 目录结构

```
data-canvas/
├── src/
│   ├── app/                    # Next.js App Router
│   │   ├── page.tsx            # 主页面入口
│   │   ├── layout.tsx          # 全局布局
│   │   └── api/                # API 路由
│   │       ├── auth/           #   认证（登录/注册/Token）
│   │       ├── projects/       #   项目 CRUD + 子资源
│   │       ├── execute/        #   AI / Python 执行
│   │       └── health/         #   健康检查
│   ├── components/             # React 组件
│   │   ├── TableViewV2/        #   表格引擎（react-data-grid 封装）
│   │   ├── CanvasView.tsx      #   画布审阅模式
│   │   ├── VisualizeView.tsx   #   数据看板模式
│   │   ├── visualize/          #   图表组件（柱/线/饼/KPI/表格）
│   │   ├── widgets/            #   字段组件（Iframe/图片/HTML 等）
│   │   └── ui/                 #   shadcn/ui 基础组件
│   ├── lib/                    # 核心库
│   │   ├── store.ts            #   Zustand 全局状态
│   │   ├── collaborationManager.ts  #   WebSocket 协作管理
│   │   ├── api.ts              #   API 客户端封装
│   │   └── auth.ts             #   JWT 认证工具
│   └── types/                  # TypeScript 类型定义
├── server/                     # WebSocket 与 Python 执行器服务
├── prisma/                     # 数据库 Schema & 迁移
├── APP-META/docker-config/     # Docker 镜像构建配置
├── scripts/                    # 质量门禁与部署工具脚本
└── docs/                       # 架构、测试与功能包文档
```

---

## 🛠️ 开发指南

### npm 脚本

| 命令 | 说明 |
|------|------|
| `npm run dev` | 启动 Next.js 开发服务器 (`:3000`) |
| `npm run dev:ws` | 启动 WebSocket 服务器 (`:3001`) |
| `npm run dev:all` | 同时启动 Next.js + WebSocket |
| `npm run build` | 生产构建 |
| `npm run start` | 启动生产服务器 |
| `npm run lint` | Biome 代码检查 |
| `npm run check` | 快速静态与单元门禁检查 |
| `npm run gates` | 完整 12 项质量门禁套件 |

### 数据库操作

```bash
# 同步 schema 到数据库（开发用）
npx prisma db push

# 创建迁移（生产用）
npx prisma migrate dev --name <migration-name>

# 生成 Prisma Client
npx prisma generate

# 可视化数据库管理
npx prisma studio
```

### 环境变量

| 变量 | 必需 | 说明 |
|------|------|------|
| `DATABASE_URL` | ✅ | PostgreSQL 连接字符串 |
| `JWT_SECRET` | ✅ | JWT 签名密钥（App 和 WS 必须相同） |
| `NEXT_PUBLIC_WS_URL` | ✅ | WebSocket 客户端连接地址 |
| `DEEPSEEK_API_KEY` | ❌ | AI 字段功能（可选） |
| `DEEPSEEK_BASE_URL` | ❌ | AI 服务端点（可选） |
| `PYTHON_EXECUTOR_URL` | ❌ | Python 代码执行器（可选） |
| `REDIS_URL` | ❌ | BullMQ 工作流队列（可选） |
| `ENABLE_LEGACY_AUTH` | ❌ | 启用 `x-user-id` 请求头认证（默认关闭，**生产环境禁止启用**） |

完整模板和注释见 `.env.example`。

> **注意：** `.env.example` 中**没有** `JWT_SECRET`。开发环境代码有默认回退值，但**生产环境必须**设置一个安全的随机值，否则启动会直接报错。

---

## 🐛 常见问题排查

### `npm install` 报 `EALLOWREMOTE` / "Refusing to fetch ..."

npm 只信任 tarball 域名与当前 registry 一致的地址。若你使用公司内网源或第三方镜像，可能遇到：

```
npm error code EALLOWREMOTE
npm error Fetching packages of type "remote" have been disabled
```

仓库提交的 `package-lock.json` 已将全部依赖地址归一化为**官方源 `registry.npmjs.org`**，npm 会自动替换成你配置的 registry（`replace-registry-host` 默认值为 `npmjs`）。若仍然报错，强制开启替换：

```bash
npm config set replace-registry-host always
```

> 切勿提交 `resolved` 指向私有镜像的 lock 文件——会让其他 registry 的使用者全部安装失败。

### 安装脚本被拦截（npm >= 11）

较新的 npm 默认**拦截 `postinstall` 脚本**，直接后果是 **Prisma Client 不会被生成**：

```
npm warn install-scripts  12 packages had install scripts blocked ...
```

放行本项目需要的包（已在 `package.json` 的 `allowScripts` 中声明），然后生成客户端：

```bash
npm install-scripts approve @prisma/client @prisma/engines prisma esbuild sharp
npx prisma generate
```

### `npx prisma` 下载了非预期的大版本

请先执行 `npm install`。本地没有依赖时，`npx` 会从仓库拉取最新版本（可能是预发布版），而不是项目锁定的 `prisma@6.19.0`。

### 报错 `turbo.createProject is not supported by the wasm bindings`

Next.js 的原生 SWC 二进制缺失或损坏，退化到 WASM（Turbopack 不支持）。重新安装即可：

```bash
rm -rf node_modules/@next/swc-*
npm install
```

### `better-sqlite3` 报 `Unsupported engine` 警告

请使用 Node.js 20 LTS。过新的 Node 大版本（如 26）超出其支持范围，会出现 `EBADENGINE` 警告。该包是遗留的 devDependency，应用本身并未使用。

---

## 📖 更多文档

| 文档 | 说明 |
|------|------|
| [CHANGELOG](./docs/CHANGELOG.md) | 版本更新日志 |
| [测试与质量门禁](./docs/TESTING.md) | 12 项自动化门禁、E2E、接口契约与基线说明 |
| [Docker 部署](./docs/DOCKER_DEPLOYMENT.md) | Docker 完整部署指南 |
| [WebSocket 部署](./docs/WEBSOCKET_DEPLOYMENT.md) | WebSocket 服务配置与扩展 |
| [扩展性分析](./docs/archive/SCALABILITY_ANALYSIS.md) | 架构扩展性评估（历史归档） |

---

## 🚢 部署

### Docker 一键部署

```bash
# 查看帮助
./scripts/docker-deploy.sh help

# 启动所有服务
./scripts/docker-deploy.sh start

# 停止服务
./scripts/docker-deploy.sh stop

# 重新构建（代码更新后）
./scripts/docker-deploy.sh rebuild

# 查看日志
./scripts/docker-deploy.sh logs

# 清理容器和镜像
./scripts/docker-deploy.sh clean
```

### 生产部署

生产环境使用 `docker-compose.prod.yml` 配合预构建镜像。详见 [Docker 部署文档](./docs/DOCKER_DEPLOYMENT.md)，涵盖：
- 反向代理配置（Nginx/Caddy）
- SSL/TLS 设置
- 数据库备份策略
- 水平扩展方案

---

## 🤝 参与贡献

欢迎贡献代码！以下是参与方式：

1. **Fork** 本仓库
2. **创建分支**：`git checkout -b feature/my-feature`
3. **修改并测试**：`npm run check`
4. **提交**：写清晰的 commit message
5. **发起 Pull Request**：描述你的修改

### 开发规范

- 遵循项目已有的 TypeScript 模式和命名约定
- 提交前运行 `npm run lint`
- 新增 API 端点需要添加测试
- 用户可见的变更需更新文档
- 保持组件单一职责，优先组合而非巨型文件

### 报告问题

发现 Bug？请 [提交 Issue](https://github.com/guoxuedong2018/data-canvas/issues) 并附上：
- 复现步骤
- 期望行为 vs 实际行为
- 环境信息（操作系统、Node.js 版本、浏览器）

---

## 🔒 安全建议

- **不要提交** `.env` 文件到版本控制
- 生产环境务必使用强随机 `JWT_SECRET`
- 生产环境配置 HTTPS（通过反向代理）
- 旧版 `x-user-id` 请求头认证已默认禁用；生产环境**不要**设置 `ENABLE_LEGACY_AUTH=true`
- 定期轮换 API 密钥

如发现安全漏洞，请参考 [SECURITY.md](./SECURITY.md) 通过 GitHub 私有安全通告上报，而非公开提交 Issue。

---

## 📄 开源与商业许可协议

Copyright (c) 2026 Sheldon GUO (https://github.com/guoxuedong2018).

本项目基于 **[DataCanvas Open Source License](./LICENSE)**（以 Apache License 2.0 免责框架为基底，附加商业化与品牌保护条款）发布：

- **免费使用**：允许个人、学术研究及企业**内部单租户自托管**免费使用与二次开发；
- **商业托管限制**：未经权利人书面商业授权，禁止将本软件（含修改版）用于对外多租户 SaaS / PaaS 运营、云市场付费镜像、代搭建收费或商业化转售；
- **标识保留**：未经商业授权，禁止移除或篡改产品界面及源码中的 `DataCanvas` 品牌标识与版权声明；
- **免责声明**：本软件按“原样（AS IS）”提供，权利人不承担任何明示或默示担保及使用连带责任；
- **外部贡献**：提交 PR 即适用 [贡献者许可协议（CLA）](./CLA.md)。

---

## 🙏 致谢

本项目基于以下优秀开源项目构建：

- [Next.js](https://nextjs.org/) — React 全栈框架
- [Prisma](https://www.prisma.io/) — 下一代 ORM
- [react-data-grid](https://github.com/adazzle/react-data-grid) — 虚拟化表格引擎
- [Recharts](https://recharts.org/) — React 图表库
- [shadcn/ui](https://ui.shadcn.com/) — 精美 UI 组件
- [Zustand](https://github.com/pmndrs/zustand) — 轻量状态管理

---

<p align="center">
  <strong>如果 Data Canvas 对你有帮助，请 ⭐ Star 支持一下！</strong>
</p>
