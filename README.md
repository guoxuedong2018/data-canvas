# Data Canvas

多人实时协作的数据管理与可视化平台，支持表格编辑、画布视图和数据看板三种模式。

![Version](https://img.shields.io/badge/version-0.3.0-blue)
![Next.js](https://img.shields.io/badge/Next.js-15-black)
![TypeScript](https://img.shields.io/badge/TypeScript-5.0-blue)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-blue)

---

## 目录

- [快速开始](#快速开始)
- [项目架构](#项目架构)
- [目录结构](#目录结构)
- [开发指南](#开发指南)
- [部署指南](#部署指南)
- [脚本说明](#脚本说明)
- [核心功能](#核心功能)
- [更多文档](#更多文档)

---

## 快速开始

### 方式一：Docker 部署（推荐）

**前提**：安装 [Docker Desktop](https://www.docker.com/products/docker-desktop/) 或 [OrbStack](https://orbstack.dev/)（Mac 推荐）

```bash
# 1. 克隆代码
git clone <你的仓库地址>
cd data-canvas

# 2. 创建环境变量文件
cat > .env << 'EOF'
DATABASE_URL="postgresql://postgres:postgres@localhost:5432/data_canvas"
NEXT_PUBLIC_WS_URL=ws://localhost:3001
JWT_SECRET=your-secure-jwt-secret-key-change-in-production
EOF

# 3. 一键启动
./scripts/docker-deploy.sh start

# 4. 访问应用（测试账号见下方）
open http://localhost:3000
```

**测试账号：**
| 邮箱 | 密码 | 角色 |
|------|------|------|
| `a@test.com` | `123456` | 普通用户 |
| `b@test.com` | `123456` | 普通用户 |
| `c@test.com` | `123456` | 普通用户 |
| `admin@test.com` | `admin123` | 管理员 |

### 方式二：本地开发

**前提**：Node.js 18+、PostgreSQL 14+（或通过 Docker 运行 PostgreSQL）

```bash
# 1. 安装依赖
npm install

# 2. 创建环境变量文件
cat > .env << 'EOF'
DATABASE_URL="postgresql://postgres:postgres@localhost:5432/data_canvas"
NEXT_PUBLIC_WS_URL=ws://localhost:3001
JWT_SECRET=dev-only-secret-do-not-use-in-prod
EOF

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
npx prisma migrate dev
npx prisma generate

# 5. 初始化测试账号
docker exec -i data-canvas-postgres psql -U postgres -d data_canvas < prisma/init-data.sql
# 或本地 PostgreSQL: psql -d data_canvas < prisma/init-data.sql

# 6. 启动开发服务器
npm run dev:all    # Next.js + WebSocket（协作模式）

# 7. 访问
open http://localhost:3000
```

---

## 项目架构

```
┌─────────────────────────────────────────────────────────────────┐
│                         客户端 (浏览器)                          │
│  ┌───────────┐  ┌───────────┐  ┌───────────┐                   │
│  │  Build    │  │  Review   │  │ Visualize │  ← 三种视图模式     │
│  │ (表格)    │  │ (画布)    │  │ (看板)    │                   │
│  └─────┬─────┘  └─────┬─────┘  └─────┬─────┘                   │
│        └───────────────┼───────────────┘                        │
│                        ▼                                        │
│              ┌─────────────────┐                                │
│              │  Zustand Store  │  ← 全局状态管理                 │
│              └────────┬────────┘                                │
└───────────────────────┼─────────────────────────────────────────┘
                        │
        ┌───────────────┼───────────────┐
        ▼               ▼               ▼
┌──────────────┐ ┌──────────────┐ ┌──────────────┐
│  Next.js     │ │  WebSocket   │ │  PostgreSQL  │
│  API Routes  │ │  Server      │ │  Database    │
│  :3000       │ │  :3001       │ │  :5432       │
└──────────────┘ └──────────────┘ └──────────────┘
```

### 技术栈

| 类别 | 技术 |
|------|------|
| 框架 | Next.js 15 (App Router) |
| 语言 | TypeScript |
| 样式 | Tailwind CSS |
| UI | Radix UI + shadcn/ui |
| 表格 | react-data-grid（虚拟滚动） |
| 状态管理 | Zustand |
| 数据库 | PostgreSQL + Prisma ORM |
| 实时通信 | WebSocket (ws) |
| 图表 | Recharts |
| AI | DeepSeek API (OpenAI 兼容) |
| 自动化 | Python3 运行时 |

---

## 目录结构

```
data-canvas-app/
│
├── 📁 src/                      # 源代码目录
│   ├── 📁 app/                  # Next.js App Router
│   │   ├── 📄 page.tsx          # 主页面入口
│   │   ├── 📄 layout.tsx        # 全局布局
│   │   ├── 📄 globals.css       # 全局样式
│   │   ├── 📄 ClientBody.tsx    # 客户端包装组件
│   │   └── 📁 api/              # API 路由
│   │       ├── 📁 auth/         #   ├── 认证 (登录)
│   │       ├── 📁 users/        #   ├── 用户管理
│   │       ├── 📁 projects/     #   ├── 项目 CRUD
│   │       ├── 📁 execute/      #   ├── AI/Python 执行
│   │       ├── 📁 init/         #   ├── 测试账号初始化
│   │       └── 📁 health/       #   └── 健康检查
│   │
│   ├── 📁 components/           # React 组件
│   │   ├── 📄 TableView.tsx     # Build 模式 - 表格视图容器
│   │   ├── 📁 TableViewV2/      # DataGrid 核心实现
│   │   │   ├── 📄 index.tsx           # react-data-grid 封装
│   │   │   ├── 📄 columns.tsx         # 列定义映射
│   │   │   ├── 📁 cells/              # 单元格渲染器
│   │   │   ├── 📁 editors/            # 单元格编辑器
│   │   │   └── 📁 hooks/              # 协作等 Hooks
│   │   ├── 📄 CanvasView.tsx    # Review 模式 - 画布视图
│   │   ├── 📄 VisualizeView.tsx # Visualize 模式 - 数据看板
│   │   ├── 📄 Sidebar.tsx       # 侧边栏 (项目列表)
│   │   ├── 📄 TopBar.tsx        # 顶部栏 (视图切换)
│   │   ├── 📄 AddFieldDialog.tsx      # 添加字段弹窗
│   │   ├── 📄 FieldConfigPanel.tsx    # 字段配置面板 (AI/Python)
│   │   ├── 📄 FilterPopover.tsx       # 筛选弹窗
│   │   ├── 📄 ExportDataDialog.tsx    # 导出数据弹窗
│   │   ├── 📄 ImportDataDialog.tsx    # 导入数据弹窗
│   │   ├── 📄 BatchExecuteDialog.tsx  # 批量执行弹窗
│   │   ├── 📄 CollaboratorsPanel.tsx  # 协作者面板
│   │   ├── 📄 HistoryDrawer.tsx       # 历史记录抽屉
│   │   ├── 📁 ui/               # 基础 UI 组件 (shadcn)
│   │   ├── 📁 visualize/        # 可视化组件
│   │   │   ├── 📄 BarWidget.tsx       # 柱状图
│   │   │   ├── 📄 LineWidget.tsx      # 折线图
│   │   │   ├── 📄 PieWidget.tsx       # 饼图
│   │   │   ├── 📄 KpiWidget.tsx       # KPI 卡片
│   │   │   ├── 📄 TableWidget.tsx     # 数据表格
│   │   │   └── 📄 WidgetConfigPanel.tsx # Widget 配置
│   │   └── 📁 widgets/          # 自定义 Widget
│   │
│   ├── 📁 lib/                  # 核心库
│   │   ├── 📄 store.ts          # Zustand 全局状态
│   │   ├── 📄 api.ts            # API 请求封装
│   │   ├── 📄 prisma.ts         # Prisma 客户端
│   │   ├── 📄 collaborationManager.ts # WebSocket 协作管理
│   │   ├── 📄 serverEvents.ts   # 服务端事件定义
│   │   ├── 📄 uiBus.ts          # UI 事件总线
│   │   ├── 📄 filterRules.ts    # 筛选规则逻辑
│   │   ├── 📄 aggregation.ts    # 数据聚合计算
│   │   ├── 📄 exportUtils.ts    # 导出工具函数
│   │   └── 📄 notify.ts         # 通知工具
│   │
│   └── 📁 types/                # TypeScript 类型
│       ├── 📄 index.ts          # 核心类型定义
│       └── 📄 visualize.ts      # 可视化类型定义
│
├── 📁 server/                   # 服务端代码
│   └── 📄 websocket-server.ts   # WebSocket 服务器
│
├── 📁 prisma/                   # 数据库
│   ├── 📄 schema.prisma         # 数据模型定义 (唯一源头)
│   ├── 📄 init-data.sql         # 初始数据 (测试账号)
│   └── 📁 migrations/           # 迁移文件
│
├── 📁 docker/                   # Docker 配置
│   ├── 📄 Dockerfile.app        # 主应用镜像 (含 Python)
│   ├── 📄 Dockerfile.ws         # WebSocket 镜像
│   └── 📄 entrypoint.sh         # 容器启动脚本
│
├── 📁 scripts/                  # 脚本工具
│   ├── 📄 docker-deploy.sh      # Docker 一键部署
│   ├── 📄 migrate-data.sh       # 数据迁移工具
│   ├── 📄 quick-check.sh        # 代码快速检查
│   └── 📄 deploy-check.sh       # 部署前检查
│
├── 📁 ci-cd/                    # CI/CD 配置模板
│   ├── 📄 README.md             # CI/CD 使用说明
│   ├── 📄 github-actions.yml    # GitHub Actions
│   ├── 📄 gitlab-ci.yml         # GitLab CI
│   └── 📄 Jenkinsfile           # Jenkins Pipeline
│
├── 📁 docs/                     # 文档
│   ├── 📄 CHANGELOG.md          # 版本更新日志
│   ├── 📄 DOCKER_DEPLOYMENT.md  # Docker 部署指南
│   ├── 📄 WEBSOCKET_DEPLOYMENT.md # WebSocket 部署指南
│   └── 📄 SCALABILITY_ANALYSIS.md # 扩展性分析
│
├── 📁 stress-test/              # 压力测试
│   ├── 📁 k6/                   # k6 负载测试
│   ├── 📁 artillery/            # Artillery 测试
│   └── 📁 websocket/            # WebSocket 压测
│
├── 📁 public/                   # 静态资源
│
├── 📄 docker-compose.yml        # Docker Compose 配置
├── 📄 docker-compose.prod.yml   # 生产环境配置
├── 📄 .env.example              # 环境变量模板
├── 📄 .env.docker               # Docker 测试配置
├── 📄 package.json              # 项目依赖
├── 📄 tsconfig.json             # TypeScript 配置
├── 📄 tailwind.config.ts        # Tailwind 配置
├── 📄 next.config.js            # Next.js 配置
└── 📄 biome.json                # 代码格式化配置
```

---

## 开发指南

### npm 脚本

| 命令 | 说明 |
|------|------|
| `npm run dev` | 启动 Next.js 开发服务器 (localhost:3000) |
| `npm run dev:ws` | 启动 WebSocket 服务器 (localhost:3001) |
| `npm run dev:all` | 同时启动 Next.js + WebSocket |
| `npm run build` | 生产构建 |
| `npm run start` | 启动生产服务器 |
| `npm run lint` | ESLint 代码检查 |
| `npm run check` | 快速检查 (TypeScript + Lint + 服务状态) |
| `npm run check:full` | 完整部署检查 |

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

```bash
# .env 必需配置

# 数据库连接
DATABASE_URL="postgresql://postgres:postgres@localhost:5432/data_canvas"

# WebSocket 地址（客户端连接）
NEXT_PUBLIC_WS_URL=ws://localhost:3001

# AI 服务（可选，用于 AI 字段）
DEEPSEEK_API_KEY=your-api-key
DEEPSEEK_BASE_URL=https://api.deepseek.com
```

---

## 部署指南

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

# 查看状态
./scripts/docker-deploy.sh status

# 清理容器和镜像
./scripts/docker-deploy.sh clean
```

### 生产部署

详见 [Docker 部署文档](./docs/DOCKER_DEPLOYMENT.md)

---

## 脚本说明

### scripts/docker-deploy.sh

Docker 一键部署脚本，封装了常用的 Docker Compose 操作。

```bash
./scripts/docker-deploy.sh <命令>

命令:
  start     构建并启动所有服务
  stop      停止所有服务
  restart   重启服务
  rebuild   重新构建镜像并启动
  logs      查看服务日志
  status    查看服务状态
  clean     清理容器和镜像
  migrate   迁移本地数据到 Docker
```

### scripts/migrate-data.sh

数据迁移工具，用于将本地 PostgreSQL 数据迁移到 Docker 容器。

```bash
./scripts/migrate-data.sh <命令>

命令:
  export    从本地数据库导出数据
  import    将备份导入到 Docker 容器
  migrate   完整迁移（export + import）
  list      列出可用的备份文件
```

### scripts/quick-check.sh

开发时的快速检查脚本，验证代码和服务状态。

```bash
./scripts/quick-check.sh

# 执行内容:
# 1. TypeScript 类型检查
# 2. ESLint 代码检查
# 3. 清理缓存
# 4. 启动开发服务器并检查健康状态
```

### scripts/deploy-check.sh

部署前的完整检查脚本。

```bash
./scripts/deploy-check.sh

# 执行内容:
# 1. 依赖安装检查
# 2. Prisma Client 生成
# 3. TypeScript 编译检查
# 4. 生产构建测试
```

---

## 核心功能

### 三种视图模式

| 模式 | 说明 | 核心技术 |
|------|------|---------|
| **Build** | 表格编辑，数据录入，批量操作 | react-data-grid（虚拟滚动） |
| **Review** | 单条数据详细查看，字段配置，AI 设置 | react-grid-layout |
| **Visualize** | 数据看板，图表分析，Widget 配置 | Recharts |

### Build 模式功能

| 功能 | 说明 |
|------|------|
| 虚拟滚动 | 支持大量数据（1000+ 行）流畅滚动 |
| 列拖拽排序 | 拖动列头调整字段顺序 |
| 列冻结 | 置顶字段固定在左侧 |
| 多单元格选择 | Shift+点击范围选，Cmd+点击多选 |
| 批量复制粘贴 | Cmd+C/V，支持 Excel 格式 |
| 批量删除 | Delete 键清空选中单元格 |
| 拖拽填充 | 下拉填充相同值 |
| 实时协作 | 他人编辑位置高亮显示 |

### 字段类型

| 类型 | 说明 |
|------|------|
| text | 单行文本 |
| textarea | 多行文本 |
| markdown | Markdown 富文本 |
| number | 数字 |
| select | 单选 |
| multi-select | 多选 |
| url | 链接 |
| image | 图片 URL |
| video | 视频 URL |
| iframe | 嵌入网页 |
| json | JSON 数据 |

### 字段自动化工具

| 工具 | 说明 |
|------|------|
| user-input | 手动输入 |
| ai-llm | AI 大模型（DeepSeek/GPT） |
| python-code | Python 脚本执行 |

### 实时协作

- WebSocket 实时同步
- 在线用户显示
- 单元格编辑锁定
- 冲突检测提示

---

## 更多文档

| 文档 | 说明 |
|------|------|
| [CHANGELOG.md](./docs/CHANGELOG.md) | 版本更新日志 |
| [DOCKER_DEPLOYMENT.md](./docs/DOCKER_DEPLOYMENT.md) | Docker 部署完整指南 |
| [WEBSOCKET_DEPLOYMENT.md](./docs/WEBSOCKET_DEPLOYMENT.md) | WebSocket 部署指南 |
| [SCALABILITY_ANALYSIS.md](./docs/SCALABILITY_ANALYSIS.md) | 扩展性分析 |
| [ci-cd/README.md](./ci-cd/README.md) | CI/CD 配置指南 |

---

## 问题排查

### 常见问题

**Q: Docker 启动后无法访问？**
```bash
# 查看容器状态
docker compose ps

# 查看日志
docker compose logs -f app
```

**Q: 数据库连接失败？**
```bash
# 检查 PostgreSQL 是否运行
docker compose ps postgres

# 检查 DATABASE_URL 配置
cat .env | grep DATABASE
```

**Q: WebSocket 连接失败（Authentication failed 1008）？**
```bash
# 原因: App 和 WebSocket 服务的 JWT_SECRET 必须相同
# 检查 docker-compose.yml 中两个服务的 JWT_SECRET 配置是否一致

# 查看 WebSocket 日志
docker logs data-canvas-ws --tail 20

# 确保 .env 中配置了 JWT_SECRET
cat .env | grep JWT_SECRET
```

**Q: 登录时报 500 Internal Server Error？**
```bash
# 原因: 生产环境必须配置 JWT_SECRET
# 检查日志确认
docker logs data-canvas-app | grep -i "jwt"

# 解决: 在 .env 中添加
# JWT_SECRET=your-secure-jwt-secret-key
```

**Q: WebSocket 服务启动失败（Cannot find module 'ws'）？**
```bash
# 原因: Docker 镜像构建时缺少运行时依赖
# 解决: 重新构建镜像
docker compose build websocket --no-cache
docker compose up -d websocket
```

**Q: 如何重置所有数据？**
```bash
# Docker 方式
docker compose down -v
./scripts/docker-deploy.sh start

# 本地方式
npx prisma migrate reset
```

### 环境变量说明

| 变量 | 必需 | 说明 |
|------|------|------|
| `DATABASE_URL` | ✅ | PostgreSQL 连接字符串 |
| `JWT_SECRET` | ✅ | JWT 签名密钥（App 和 WS 必须相同） |
| `NEXT_PUBLIC_WS_URL` | ✅ | WebSocket 服务地址 |
| `DEEPSEEK_API_KEY` | ❌ | AI 字段功能（可选） |
| `DEEPSEEK_BASE_URL` | ❌ | AI 服务地址（可选） |

---

## License

Private - 仅供内部使用
