# 数据画布应用 (Data Canvas App)

一个功能完整的数据管理应用，支持表格视图和画布视图的自由切换。

## 🎯 核心功能

### 1. 表格视图 (Build模式)
- ✅ 可编辑的数据表格
- ✅ 支持多种字段类型（文本、URL、图片等）
- ✅ 多视图支持（Main、check、A）
- ✅ 添加新行功能
- ✅ 排序和筛选功能
- ✅ 字段统计显示

### 2. 画布视图 (Review模式)
- ✅ 左侧内容展示区
- ✅ 右侧字段属性编辑面板
- ✅ 字段类型配置
- ✅ 工具选择（GPT-5、GPT-4、Claude）
- ✅ 推理力度设置（Low、Mid、High）
- ✅ AI引用开关
- ✅ 提示词输入

### 3. 数据管理
- ✅ 实时数据编辑
- ✅ 字段定义系统
- ✅ 组件类型映射
- ✅ Zustand状态管理

## 🚀 使用方法

### 切换视图模式

1. **Build模式（表格视图）**
   - 点击顶部导航栏的 "Build" 按钮
   - 查看和编辑所有数据
   - 可直接在单元格中输入内容

2. **Review模式（画布视图）**
   - 在Build模式下，点击任意单元格
   - 自动切换到Review模式
   - 左侧显示内容，右侧显示字段属性

3. **Visualize模式**
   - 点击顶部导航栏的 "Visualize" 按钮
   - （待开发）

### 编辑数据

**在表格视图中：**
- 直接点击单元格输入文本
- URL字段显示为蓝色链接，可点击打开
- 点击底部 "New entity" 添加新行

**在画布视图中：**
- 左侧编辑内容
- 右侧配置字段属性：
  - 字段类型
  - AI工具选择
  - 推理力度
  - 提示词

### 字段配置

在Review模式的右侧面板中，可以配置：

1. **Type（类型）**
   - Text - 文本
   - URL - 链接
   - Image - 图片
   - Number - 数字
   - Date - 日期

2. **Tool（工具）**
   - GPT-5
   - GPT-4
   - Claude

3. **Reasoning Effort（推理力度）**
   - Low - 快速响应
   - Mid - 平衡
   - High - 深度思考

4. **AI Citations（AI引用）**
   - 开启/关闭AI引用功能

5. **Prompt（提示词）**
   - 输入自定义提示词
   - 使用 @ 提及输入

## 📁 项目结构

```
src/
├── app/              # Next.js应用
│   ├── page.tsx      # 主页面
│   └── layout.tsx    # 布局
├── components/       # React组件
│   ├── Sidebar.tsx   # 左侧导航栏
│   ├── TopBar.tsx    # 顶部导航栏
│   ├── TableView.tsx # 表格视图
│   └── CanvasView.tsx # 画布视图
├── lib/             # 工具和状态管理
│   ├── store.ts     # Zustand状态管理
│   ├── mockData.ts  # 示例数据
│   └── utils.ts     # 工具函数
└── types/           # TypeScript类型定义
    └── index.ts     # 类型定义
```

## 🛠️ 技术栈

- **框架**: Next.js 15 (App Router)
- **UI库**: shadcn/ui + Tailwind CSS
- **状态管理**: Zustand
- **语言**: TypeScript
- **包管理**: Bun
- **图标**: Lucide React

## 🎨 设计特点

- 现代化的UI设计
- 流畅的过渡动画
- 响应式布局
- 清晰的视觉层次
- 专业的配色方案

## 📝 开发说明

### 安装依赖
```bash
cd data-canvas-app
bun install
```

### 启动开发服务器
```bash
bun run dev
```

### 构建生产版本
```bash
bun run build
```

## 🔮 未来规划

- [ ] 添加拖拽排序功能
- [ ] 实现Visualize模式
- [ ] 支持批量操作
- [ ] 添加数据导入/导出
- [ ] 支持协作功能
- [ ] 添加撤销/重做
- [ ] 实现数据搜索和过滤
- [ ] 支持自定义主题

## 📄 License

MIT
