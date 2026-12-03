<div align="center">
  <img src="./src/app/icon.svg" width="56" height="56" alt="DataCanvas Logo" />
  <h1>DataCanvas</h1>
  <p>
    <strong>Order from chaos, driven by Agents.</strong><br/>
    An open-source, real-time collaborative workbench for structured data construction, review, and analysis.
  </p>
  <p>
    <a href="#-quick-start"><img src="https://img.shields.io/badge/Quick_Start-↓-111827?style=flat-square" alt="Quick Start"/></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/License-DataCanvas_(Apache_2.0_with_Commercial_Terms)-2563eb?style=flat-square" alt="License"/></a>
    <img src="https://img.shields.io/badge/Next.js-16-black?style=flat-square&logo=next.js" alt="Next.js 16"/>
    <img src="https://img.shields.io/badge/React-19-149eca?style=flat-square&logo=react" alt="React 19"/>
    <img src="https://img.shields.io/badge/TypeScript-5-3178c6?style=flat-square&logo=typescript" alt="TypeScript 5"/>
    <img src="https://img.shields.io/badge/PostgreSQL-16-336791?style=flat-square&logo=postgresql" alt="PostgreSQL 16"/>
    <a href="https://github.com/guoxuedong2018/data-canvas"><img src="https://img.shields.io/github/stars/guoxuedong2018/data-canvas?style=flat-square" alt="Stars"/></a>
  </p>
  <p>
    <a href="#-why-datacanvas">English</a> · <a href="#-为什么选择-datacanvas">中文文档 ↓</a>
  </p>
</div>

<p align="center">
  <img src="./docs/assets/landing-hero.png" width="100%" alt="DataCanvas — Agentic Data Workbench" />
</p>

<table width="100%">
  <tr>
    <td width="50%">
      <img src="./docs/assets/workspace-build.png" width="100%" alt="Build View — Collaborative Spreadsheet" />
      <p align="center"><sub><strong>01 / Build</strong> — High-density collaborative grid & 16 typed fields</sub></p>
    </td>
    <td width="50%">
      <img src="./docs/assets/workspace-review.png" width="100%" alt="Review View — Single-Record Canvas" />
      <p align="center"><sub><strong>02 / Review</strong> — Multimodal single-record inspection canvas</sub></p>
    </td>
  </tr>
</table>

---

## ✨ Why DataCanvas?

Most data tools force teams to fragment their workflow across disconnected spreadsheets, custom cleaning scripts, annotation tools, and static BI dashboards. **DataCanvas** unifies structured data production, human-in-the-loop review, and live aggregation on top of a **single transactional write core**:

- **Agentic Data Construction** — Automate extraction, normalization, and enrichment via LLM fields (OpenAI/DeepSeek-compatible), sandboxed Python executors, and multi-step batch workflows.
- **Human-in-the-Loop Review** — Inspect source documents, media attachments, and AI outputs side by side in a customizable single-record Canvas layout.
- **Live Collaborative Governance** — Multi-user presence, row/column/cell persistent locks, optimistic cell versioning, full history snapshots, and idempotent OpenAPI v1 access.

### Key Capabilities

| Capability | Description |
| --- | --- |
| **Three Synchronized Views** | **Build** (virtualized spreadsheet), **Review** (single-record canvas), and **Visualize** (drag-and-drop dashboard) backed by one source of truth |
| **16 Standard Field Types** | Unified registry (`text`, `number`, `select`, `multiSelect`, `date`, `checkbox`, `url`, `image`, `audio`, `video`, `file`, `markdown`, `html`, `iframe`, `json`, `assignee`) |
| **Agent & Python Workflows** | Per-field AI/Python execution plus multi-step row workflows (BullMQ + Redis or zero-dependency in-memory queue) |
| **Real-time Collaboration** | Dual-channel WebSocket + SSE sync with live cursors, ephemeral editing locks, and owner/admin persistent locks |
| **Transactional Write Core** | Every mutation (`UI`, `AI`, `Python`, `Import`, `API v1`) flows through `src/lib/operations/` with authz, lock checks, and version increments |
| **OpenAPI v1 for Agents** | Self-serve `qj_*` API keys, `Idempotency-Key` protection, interactive Swagger (`/api/v1/docs`) & Redoc (`/api/v1/redoc`) |
| **Flexible Self-Hosting** | One-command Docker Compose, split Next.js + WS servers, or single-port combined deployment (`start:combined`) |

---

## 🚀 Quick Start

### Option 1: Docker Compose (Recommended)

**Prerequisites:** [Docker Desktop](https://www.docker.com/products/docker-desktop/) or [OrbStack](https://orbstack.dev/)

```bash
# 1. Clone the repository
git clone https://github.com/guoxuedong2018/data-canvas.git
cd data-canvas

# 2. Create environment file and set a strong random JWT_SECRET
cp .env.example .env
# e.g. openssl rand -hex 32 -> paste into JWT_SECRET in .env

# 3. Start PostgreSQL, Next.js App, and WebSocket server
docker compose up -d

# 4. Open DataCanvas
open http://localhost:3000
```

### Option 2: Local Development

**Prerequisites:** Node.js 20 / 22 / 24 LTS, PostgreSQL 16+

```bash
# 1. Install dependencies first
npm install

# 2. Configure environment
cp .env.example .env

# 3. Start PostgreSQL 16 (Docker or local service)
docker run -d --name data-canvas-postgres \
  -e POSTGRES_USER=postgres \
  -e POSTGRES_PASSWORD=postgres \
  -e POSTGRES_DB=data_canvas \
  -p 5432:5432 postgres:16-alpine

# 4. Apply Prisma migrations & generate client
npm run db:migrate
npx prisma generate

# 5. (Optional, dev/testing ONLY) Seed local demo accounts
psql -d data_canvas < prisma/init-data.sql

# 6. Start dev servers (Next.js :3000 + WebSocket :3001)
npm run dev:all
# Or run HTTP + WebSocket on a single port (:3000):
# npm run dev:combined
```

> **Important:** Ensure `npm install` finishes **before** running `npx prisma ...` commands so `npx` uses the pinned `prisma@6.x` binary rather than downloading an incompatible latest major release. See [Troubleshooting](#-troubleshooting) if `npm install` warns about blocked install scripts.

### Local Dev Test Accounts (only after `prisma/init-data.sql`)

| Email | Password | Role |
| --- | --- | --- |
| `a@test.com` | `123456` | Standard User |
| `b@test.com` | `123456` | Standard User |
| `c@test.com` | `123456` | Standard User |
| `admin@test.com` | `admin123` | Admin |

---

## 🏗️ Architecture

```
┌────────────────────────────────────────────────────────────────────────────┐
│                              Browser Client                                │
│   ┌──────────────┐     ┌──────────────┐     ┌──────────────────────────┐   │
│   │  TableViewV2 │     │  CanvasView  │     │       VisualizeView      │   │
│   │   (Build)    │     │   (Review)   │     │        (Dashboard)       │   │
│   └──────┬───────┘     └──────┬───────┘     └────────────┬─────────────┘   │
│          └────────────────────┼──────────────────────────┘                 │
│                               ▼                                            │
│        Field Registry (16 Types) · Zustand Store · Realtime Facade         │
└───────────────────────────────┼────────────────────────────────────────────┘
                                │  REST / OpenAPI v1 / WS + SSE
                                ▼
┌────────────────────────────────────────────────────────────────────────────┐
│                     Next.js 16 Server & Operations Core                    │
│  ┌─────────────────────────┐    ┌───────────────────────────────────────┐  │
│  │  Zod 4 Contracts Layer  │───▶│     src/lib/operations/ (Write Core)  │  │
│  │ Internal API + /api/v1  │    │ Authz · Locks · Versioning · Publish  │  │
│  └─────────────────────────┘    └───────────────────┬───────────────────┘  │
└───────────────┬─────────────────────────────────────┼──────────────────────┘
                │                                     │
      ┌─────────┴─────────┐                 ┌─────────┴─────────┐
      ▼                   ▼                 ▼                   ▼
┌───────────┐      ┌─────────────┐   ┌─────────────┐     ┌─────────────┐
│  Python   │      │   BullMQ    │   │ PostgreSQL  │     │ Collaboration│
│ Executor  │      │ Redis/Mem   │   │ 16 + Prisma │     │  WS Server  │
│ (FastAPI) │      │   Worker    │   │  (:5432)    │     │ (:3001/comb)│
└───────────┘      └─────────────┘   └─────────────┘     └─────────────┘
```

### Tech Stack

| Layer | Technology |
| --- | --- |
| Framework | Next.js 16 (App Router) + React 19 |
| Language & Validation | TypeScript 5 + Zod 4 (single-source contracts & OpenAPI 3.1) |
| Styling & 3D | Tailwind CSS + Radix UI (`shadcn/ui`) + Three.js (GLSL Shaders) |
| Spreadsheet & Charts | `react-data-grid` (virtualized) + Recharts |
| State & Realtime | Zustand + Unified Realtime Client (`WebSocket` + `SSE`) |
| Database | PostgreSQL 16 + Prisma 6 ORM |
| Workflows & Sandbox | BullMQ (Redis or in-memory fallback) + FastAPI Python 3 Sandbox |
| Quality Engineering | Biome + Vitest + Playwright + 13 Deterministic Quality Gates |

---

## 🔌 OpenAPI v1 & Agent Integration

DataCanvas exposes a first-class external API designed for AI Agents, data pipelines, and automation tools:

- **Interactive API Docs**: Swagger UI at `/api/v1/docs`, Redoc at `/api/v1/redoc`, and raw spec at `/api/v1/openapi.json`
- **Authentication**: Generate scoped `Authorization: Bearer qj_<key>` tokens from **User Menu → API Keys**
- **Idempotent Writes**: Mutating endpoints support `Idempotency-Key` headers to prevent duplicate writes across network retries
- **Unified Governance**: External API writes pass through the exact same `operations` authorization, persistent lock checks, optimistic cell versioning, and realtime broadcast pipeline as UI edits

---

## 📁 Project Structure

```
data-canvas/
├── src/
│   ├── app/                        # Next.js 16 App Router (/, /login, /[projectId], /api/**)
│   ├── entities/field-types/       # Single source of truth for all 16 field types
│   ├── components/                 # UI & views (TableViewV2, CanvasView, VisualizeView, landing)
│   ├── hooks/                      # Realtime sync, AI chat, keyboard & draft hooks
│   ├── lib/
│   │   ├── contracts/              # Zod 4 schemas shared across routes, OpenAPI & tests
│   │   ├── openapi/                # OpenAPI 3.1 registry & v1 service adapters
│   │   ├── operations/             # Sole legal writer of CellData (authz, locks, publish)
│   │   ├── realtimeClient.ts       # Unified frontend WebSocket/collaboration facade
│   │   ├── store.ts                # Zustand workspace store
│   │   └── auth.ts                 # Bcrypt-12, JWT & token revocation utilities
│   └── types/                      # Shared TypeScript definitions
├── server/                         # Dual-mode WebSocket server & FastAPI Python sandbox
├── prisma/                         # PostgreSQL schema & versioned migrations
├── scripts/gates/                  # 13 deterministic CI/local quality gates & baselines
├── tests/                          # Playwright E2E smoke, API contract & visual suites
└── docs/                           # Deployment, testing & architecture decisions
```

---

## 🛠️ Development & Quality Gates

### Common Scripts

| Command | Description |
| --- | --- |
| `npm run dev:all` | Start Next.js (`:3000`) + WebSocket server (`:3001`) |
| `npm run dev:combined` | Start single-port HTTP + WebSocket dev server (`:3000`) |
| `npm run dev:py` | Start optional FastAPI Python sandbox (`:8000`) |
| `npm run check` | **Fast 7-gate check** (`typecheck`, `base-hygiene`, `biome-ratchet`, `size-ratchet`, `arch-boundaries`, `ui-quality`, `unit-tests`) |
| `npm run gates` | **Full 13-gate suite** (adds `production-build`, `bundle-budget`, `visual-regression`, `perf-baseline`, `e2e-smoke`, `api-contract`) |
| `npm run db:migrate` | Apply versioned Prisma migrations (`prisma migrate deploy`) |
| `npm run build` | Production build (`standalone` output) |
| `npm run build:pages` | Build standalone static showcase site for Cloudflare Pages (`dist-pages/`) |
| `npm run start:combined` | Run production HTTP + WebSocket on a single port |

### Database Migrations

> Schema changes **must** use versioned Prisma migrations under `prisma/migrations/**` (do **not** use `prisma db push`).

```bash
# Create and apply a new migration during development
npx prisma migrate dev --name <descriptive_name>

# Apply existing migrations (CI / staging / production)
npm run db:migrate

# Regenerate Prisma Client
npx prisma generate
```

### Key Environment Variables

| Variable | Required | Description |
| --- | --- | --- |
| `DATABASE_URL` | ✅ | Dedicated PostgreSQL 16 connection URL |
| `JWT_SECRET` | ✅ (Prod) | Random 32+ byte secret shared by App & WebSocket server |
| `NEXT_PUBLIC_WS_URL` | ✅ | Client WebSocket endpoint (e.g. `ws://localhost:3001`) |
| `DEEPSEEK_API_KEY` | ❌ | API key for AI field & workflow execution (OpenAI-compatible) |
| `DEEPSEEK_BASE_URL` | ❌ | LLM base URL (defaults to `https://api.deepseek.com`) |
| `PYTHON_EXECUTOR_URL` | ❌ | URL of sandboxed Python service (`http://localhost:8000`) |
| `PYTHON_EXECUTOR_TOKEN` | ❌ | Shared service token required when `PYTHON_EXECUTOR_URL` is set |
| `REDIS_URL` | ❌ | Enables Redis/BullMQ queue & distributed rate/token stores |

See [`.env.example`](./.env.example) for the complete annotated reference.

---

## 🐛 Troubleshooting

### 1. `npm install` fails with `EALLOWREMOTE`
All URLs in `package-lock.json` are normalized to `https://registry.npmjs.org/`. If your custom npm mirror blocks host rewriting, run:
```bash
npm config set replace-registry-host always
```

### 2. Install scripts blocked on `npm >= 11` (Prisma Client missing)
Approve required native build scripts and regenerate Prisma Client:
```bash
npm install-scripts approve @prisma/client @prisma/engines prisma esbuild sharp
npx prisma generate
```

### 3. `turbo.createProject is not supported by the wasm bindings`
Reinstall native Next.js SWC binaries:
```bash
rm -rf node_modules/@next/swc-* && npm install
```

---

## 📖 Documentation

| Document | Description |
| --- | --- |
| [Testing & 13 Quality Gates](./docs/TESTING.md) | Gate architecture, E2E smoke, API contract & baseline management |
| [Docker Deployment](./docs/DOCKER_DEPLOYMENT.md) | Docker Compose, reverse proxy, TLS & production operations |
| [WebSocket Deployment](./docs/WEBSOCKET_DEPLOYMENT.md) | Split vs single-port WebSocket deployment & scaling |
| [Cloudflare Pages Showcase](./docs/CLOUDFLARE_PAGES.md) | Standalone static landing page & edge GitHub Star cache deployment |
| [Contributing Guide](./CONTRIBUTING.md) | Local workflow, architecture boundaries & PR checklist |
| [Security Policy](./SECURITY.md) | Private vulnerability reporting & production hardening |
| [CHANGELOG](./docs/CHANGELOG.md) | Release history and engineering notes |

---

## 🤝 Contributing & Security

- Please read [CONTRIBUTING.md](./CONTRIBUTING.md) and our [Contributor License Agreement (CLA)](./CLA.md) before submitting a Pull Request, and ensure `npm run check` passes locally.
- Found a bug? [Open an Issue](https://github.com/guoxuedong2018/data-canvas/issues).
- Discovered a security vulnerability? Please follow [SECURITY.md](./SECURITY.md) and report privately via GitHub Security Advisories instead of opening a public issue.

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
---

<div align="center">
  <img src="./src/app/icon.svg" width="48" height="48" alt="DataCanvas Logo" />
  <h1>DataCanvas 中文说明</h1>
  <p>
    <strong>混沌归序，由 Agent 驱动。</strong><br/>
    面向多行业团队的实时协作结构化数据构建、画布审阅与多维分析工作台
  </p>
</div>

## ✨ 为什么选择 DataCanvas？

传统数据生产往往割裂在零散脚本、静态电子表格、标注后台与独立 BI 看板之间。**DataCanvas** 基于**单一事务写入内核**，将“构建 · 审阅 · 分析 · Agent 自动化”收敛在同一实时工作空间：

- **Agentic 结构化构建** — 支持 LLM 智能字段（兼容 DeepSeek / OpenAI 协议）、隔离 Python 沙箱计算与多步骤批量工作流，自动完成非结构化抽取、归一化与打标。
- **人机协同画布审阅** — 单记录聚焦画布将原始文本、图片/音视频多模态附件与 Agent 产出同屏对照，支持中途人工纠偏与历史版本回滚。
- **企业级并发与治理** — WebSocket + SSE 实时同步、行/列/格三级持久锁、单元格乐观锁版本递增，以及完整的 `/api/v1` 外部 Agent 接入能力。

### 核心能力一览

| 模块 | 说明 |
| --- | --- |
| **三大同步视图** | **构建（TableViewV2 虚拟滚动表格）**、**审阅（CanvasView 单记录画布）**、**分析（VisualizeView 拖拽聚合看板）** 共享唯一真源 |
| **16 种标准字段** | 注册表同源驱动（文本、数值、单选、多选、日期、复选、链接、图片、音频、视频、文件、Markdown、HTML、Iframe、JSON、指派人） |
| **AI 与 Python 工作流** | 字段级自动计算 + 多步骤行级异步工作流（支持 Redis/BullMQ 分布式队列与零依赖内存队列自动回退） |
| **唯一数据写入核心** | UI 编辑、AI/Python 写回、导入与外部 API 全部经由 `src/lib/operations/` 统一执行鉴权、持久锁校验、乐观版本与事件广播 |
| **OpenAPI v1 接口** | 自助签发 `qj_*` API Key、支持 `Idempotency-Key` 幂等写入，内置 `/api/v1/docs`（Swagger）与 `/api/v1/redoc` |
| **双模弹性部署** | 支持 Docker Compose 一键编排、前后端双端口分离部署，或 `start:combined` 单端口合部署（简化反向代理） |

---

## 🚀 快速开始

### 方式一：Docker Compose 一键启动（推荐）

```bash
# 1. 克隆仓库
git clone https://github.com/guoxuedong2018/data-canvas.git
cd data-canvas

# 2. 复制环境变量模板并配置随机 JWT_SECRET
cp .env.example .env
# 例如运行 openssl rand -hex 32 填入 .env 的 JWT_SECRET

# 3. 启动全部服务（PostgreSQL + 主应用 + WebSocket）
docker compose up -d

# 4. 浏览器访问
open http://localhost:3000
```

### 方式二：本地源码开发

**环境要求：** Node.js 20 / 22 / 24 LTS、PostgreSQL 16+

```bash
# 1. 安装依赖（务必先执行完本步再运行 prisma 命令）
npm install

# 2. 配置环境变量
cp .env.example .env

# 3. 启动 PostgreSQL 16
docker run -d --name data-canvas-postgres \
  -e POSTGRES_USER=postgres \
  -e POSTGRES_PASSWORD=postgres \
  -e POSTGRES_DB=data_canvas \
  -p 5432:5432 postgres:16-alpine

# 4. 执行数据库迁移并生成客户端
npm run db:migrate
npx prisma generate

# 5. （可选，仅限本地开发测试库，严禁在生产库执行）导入测试账号
psql -d data_canvas < prisma/init-data.sql

# 6. 启动开发服务（Next.js :3000 + WebSocket :3001）
npm run dev:all
# 或使用单端口合部署模式（HTTP + WS 共用 :3000）：
# npm run dev:combined
```

### 本地开发测试账号（导入 `prisma/init-data.sql` 后可用）

| 邮箱 | 密码 | 角色 |
| --- | --- | --- |
| `a@test.com` | `123456` | 普通用户 |
| `b@test.com` | `123456` | 普通用户 |
| `c@test.com` | `123456` | 普通用户 |
| `admin@test.com` | `admin123` | 管理员 |

---

## 🛠️ 常用研发与门禁命令

| 命令 | 说明 |
| --- | --- |
| `npm run dev:all` | 同时启动 Next.js（`:3000`）与 WebSocket 服务（`:3001`） |
| `npm run dev:combined` | 单端口模式启动开发服务（HTTP + WebSocket 共用 `:3000`） |
| `npm run dev:py` | 启动可选的 FastAPI Python 代码沙箱服务（`:8000`） |
| `npm run check` | **日常 7 项快检门禁**（`typecheck`、`base-hygiene`、`biome-ratchet`、`size-ratchet`、`arch-boundaries`、`ui-quality`、`unit-tests`） |
| `npm run gates` | **完整 13 项确定性门禁**（含生产构建、分包体积预算、视觉回归、性能基线、E2E 冒烟、API 契约） |
| `npm run db:migrate` | 执行版本化数据库迁移（`prisma migrate deploy`，项目严禁使用 `prisma db push`） |
| `npm run build:pages` | 构建 Cloudflare Pages 独立静态展示站产物（输出至 `dist-pages/`） |

更多说明请参阅：[测试与 13 项门禁文档](./docs/TESTING.md) · [Docker 部署指南](./docs/DOCKER_DEPLOYMENT.md) · [WebSocket 部署指南](./docs/WEBSOCKET_DEPLOYMENT.md) · [Cloudflare Pages 部署指南](./docs/CLOUDFLARE_PAGES.md) · [贡献指南](./CONTRIBUTING.md) · [安全策略](./SECURITY.md)。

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

<p align="center">
  <strong>如果 DataCanvas 对你有帮助，欢迎点亮右上角 ⭐ Star 支持项目发展！</strong>
</p>
