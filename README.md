# Data Canvas LabelStudio

一个支持多人实时协作的数据管理与可视化平台，提供表格编辑、画布视图和数据看板三种模式。

![Version](https://img.shields.io/badge/version-0.3.0-blue)
![Next.js](https://img.shields.io/badge/Next.js-15.3-black)
![TypeScript](https://img.shields.io/badge/TypeScript-5.0-blue)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-blue)
![License](https://img.shields.io/badge/license-Private-red)

## ✨ 核心特性

### 🔄 多人实时协作
- **WebSocket 实时同步** - 跨浏览器、跨设备的实时数据同步
- **在线用户显示** - 实时显示当前协作者及其编辑位置
- **编辑冲突检测** - 智能检测并提示单元格编辑冲突
- **协作者面板** - 查看项目成员、邀请新用户

### 📊 三种视图模式

| 模式 | 功能 | 适用场景 |
|------|------|----------|
| **Build** | 表格编辑 | 数据录入、批量编辑 |
| **Review** | 画布视图 | 单条数据详细查看、AI 配置 |
| **Visualize** | 数据看板 | 数据分析、图表展示 |

### 📝 丰富的字段类型
- 文本、Markdown、数字
- 单选、多选
- URL、图片、视频
- Iframe 嵌入、JSON

### 📈 数据可视化
- 柱状图、折线图、饼图
- KPI 指标卡
- 数据表格
- 自定义 Widget（文本、图片、视频、Markdown、Iframe）
- 拖拽式看板布局

## 🛠️ 技术栈

| 类别 | 技术 |
|------|------|
| **框架** | Next.js 15 (App Router) |
| **语言** | TypeScript |
| **样式** | Tailwind CSS |
| **UI 组件** | Radix UI + shadcn/ui |
| **状态管理** | Zustand |
| **数据库** | PostgreSQL + Prisma ORM |
| **实时通信** | WebSocket (ws) |
| **图表** | Recharts |
| **拖拽** | dnd-kit, react-grid-layout |
| **虚拟滚动** | @tanstack/react-virtual |

## 🚀 快速开始

### 环境要求
- Node.js 18+
- PostgreSQL 14+ (Homebrew 或 Docker)
- npm / yarn / pnpm / bun

### 安装

```bash
# 克隆仓库
git clone git@gitlab.alibaba-inc.com:easyannotate/labelstudio.git
cd labelstudio/data-canvas-app

# 安装依赖
npm install
```

### 数据库配置

#### 方式一：使用 Homebrew (macOS)
```bash
# 安装并启动 PostgreSQL
brew install postgresql@14
brew services start postgresql@14

# 创建数据库
createdb data_canvas
```

#### 方式二：使用 Docker
```bash
# 启动 PostgreSQL 容器
docker compose up -d
```

### 初始化

```bash
# 配置环境变量
cp .env.example .env
# 编辑 .env 设置 DATABASE_URL

# 初始化数据库
npx prisma migrate dev

# 生成 Prisma Client
npx prisma generate
```

### 启动开发服务器

```bash
# 仅启动 Next.js（单人模式）
npm run dev

# 同时启动 Next.js + WebSocket（多人协作模式）
npm run dev:all
```

访问 http://localhost:3000

### 生产构建

```bash
npm run build
npm run start
```

## 📁 项目结构

```
├── prisma/                 # 数据库
│   ├── schema.prisma       # 数据模型定义
│   └── migrations/         # 数据库迁移文件
├── docker-compose.yml      # PostgreSQL Docker 配置
├── server/
│   └── websocket-server.ts # WebSocket 服务器
├── src/
│   ├── app/                # Next.js App Router
│   │   ├── api/            # REST API 路由
│   │   └── page.tsx        # 主页面
│   ├── components/
│   │   ├── TableView.tsx   # 表格视图
│   │   ├── CanvasView.tsx  # 画布视图
│   │   ├── VisualizeView.tsx # 可视化视图
│   │   ├── visualize/      # 图表组件
│   │   ├── widgets/        # Widget 组件
│   │   └── ui/             # 基础 UI 组件
│   ├── lib/
│   │   ├── store.ts        # Zustand 状态管理
│   │   ├── collaborationManager.ts # 协作管理
│   │   └── api.ts          # API 客户端
│   └── types/              # TypeScript 类型定义
└── docs/                   # 文档
    ├── CHANGELOG.md        # 版本更新日志
    └── WEBSOCKET_DEPLOYMENT.md # WebSocket 部署指南
```

## 🔧 可用脚本

| 命令 | 说明 |
|------|------|
| `npm run dev` | 启动开发服务器 |
| `npm run dev:ws` | 启动 WebSocket 服务器 |
| `npm run dev:all` | 同时启动 Next.js 和 WebSocket |
| `npm run build` | 生产构建 |
| `npm run start` | 启动生产服务器 |
| `npm run lint` | 代码检查 |
| `npm run check` | 快速检查 (类型 + lint) |

## 🌐 环境变量

```env
# PostgreSQL 数据库连接
# Homebrew 本地安装
DATABASE_URL="postgresql://用户名@localhost:5432/data_canvas?schema=public"

# Docker 容器
DATABASE_URL="postgresql://postgres:postgres@localhost:5432/data_canvas?schema=public"

# WebSocket (多人协作模式)
NEXT_PUBLIC_WS_URL=ws://localhost:3001
WS_PORT=3001
```

## 📖 功能说明

### 表格编辑 (Build 模式)
- 单击选中单元格，双击进入编辑
- 拖拽选择多个单元格，Delete 键批量清空
- 右下角拖拽填充（类似 Excel）
- 拖拽调整列宽、列排序
- 添加/删除行和字段

### 画布视图 (Review 模式)
- 单条数据详细展示
- 字段类型配置
- AI 工具设置（GPT-4、Claude 等）
- 推理力度调节

### 数据可视化 (Visualize 模式)
- 拖拽式看板布局
- 多种图表：柱状图、折线图、饼图、KPI 卡
- 自定义 Widget：文本、图片、视频、Markdown、Iframe
- 数据下钻查看

### 协作功能
- 实时显示在线用户
- 单元格编辑状态指示
- 编辑冲突提示
- 项目成员管理与邀请

## 📚 更多文档

- [版本更新日志](./docs/CHANGELOG.md)
- [WebSocket 部署指南](./docs/WEBSOCKET_DEPLOYMENT.md)

## 📄 License

Private - 仅供内部使用

