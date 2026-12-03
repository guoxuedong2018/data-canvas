# Cloudflare Pages 独立静态主页部署指南

DataCanvas 支持将极简暗黑粒子雕塑着陆页（`LandingSurface` + Three.js GPU 着色器 + 边缘缓存 GitHub Star 计数）作为**零后端依赖的纯静态站点**直接部署到 **Cloudflare Pages**，同时与主应用（Next.js 工作台）100% 共享同一套品牌与 UI 源码真源。

---

## 1. 架构机制

| 组件 | 路径 | 说明 |
| --- | --- | --- |
| 共享着陆页真源 | `src/components/landing/LandingSurface.tsx` | 同时服务全栈应用（`mode="app"`）与静态展示站（`mode="static"`） |
| 静态站入口 | `pages-site/index.html`、`pages-site/main.tsx` | 仅打包 Landing UI 与 Three.js 粒子场，零后端/数据库耦合 |
| 构建配置 | `vite.pages.config.mts` | 输出至 `dist-pages/`，自动拷贝 `icon.svg` 并生成 `_routes.json` 与 `_headers` |
| 边缘 Star 缓存函数 | `functions/api/github-stars.ts` | Cloudflare Pages Function（`/api/github-stars`），边缘缓存 1 小时防 GitHub 匿名限流 |
| Wrangler 配置 | `wrangler.jsonc` | 声明 `pages_build_output_dir: "./dist-pages"` |

---

## 2. 在 Cloudflare Dashboard 一键绑定 Git 部署（推荐）

1. 登录 **Cloudflare Dashboard** → 左侧进入 **Workers & Pages** → 点击 **Create** → 切换到 **Pages** 标签页 → 选择 **Connect to Git**。
2. 选择 GitHub 仓库 `guoxuedong2018/data-canvas`，点击 **Begin setup**。
3. 填写构建参数：
   - **Project name**：`data-canvas`（或自定义名称）
   - **Production branch**：`main`
   - **Framework preset**：`None`
   - **Build command**：`npm run build:pages`
   - **Build output directory**：`dist-pages`
4. （可选）配置 **Environment variables**：
   | 变量名 | 是否必填 | 作用 |
   | --- | --- | --- |
   | `NODE_VERSION` | 推荐填 `22` | 指定构建环境 Node LTS 版本 |
   | `VITE_APP_URL` | 可选 | 若已部署在线 SaaS 工作台（如 `https://app.yourdomain.com`），填入后页面主按钮与 `Sign in` 将自动跳往在线工作台；未填时自动引导访客前往 GitHub 开源仓库与快速部署文档 |
   | `GITHUB_TOKEN` | 可选（Secret） | GitHub Fine-grained Read-only Token；配置后可将 GitHub API 限额提升至 5,000 次/小时，或支持私有仓库阶段预览真实 Star 数 |
   | `GITHUB_REPO` | 可选 | 默认 `guoxuedong2018/data-canvas`，如需指向镜像/组织仓库可覆盖 |
5. 点击 **Save and Deploy**。此后每次合入 `main` 分支，Cloudflare Pages 会自动完成静态构建并同步部署 `/functions/api/github-stars.ts` 边缘函数；绑定自定义域名可在项目 **Custom domains** 页签一键开启自动 HTTPS。

---

## 3. 本地构建与命令行验证

```bash
# 生成 Cloudflare Pages 静态产物至 ./dist-pages
npm run build:pages

# （可选，若本机已安装并登录 wrangler）本地模拟 Pages + 边缘函数预览
npx wrangler pages dev ./dist-pages

# （可选）通过 CLI 直接上传发布
npx wrangler pages deploy ./dist-pages --project-name=data-canvas
```
