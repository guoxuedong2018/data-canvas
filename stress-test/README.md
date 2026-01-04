# Data Canvas 压力测试套件

本目录包含用于测试多人并发在线协作能力的压力测试脚本。

## 快速开始

```bash
# 进入压测目录
cd stress-test

# 安装依赖
npm install

# 确保服务运行中
# - Next.js: http://localhost:3000
# - WebSocket: ws://localhost:3001
# - PostgreSQL: 运行中
```

## 测试工具

### 1. 🖥️ 9 宫格可视化监控 (推荐)

浏览器中打开 `monitor.html`，实时查看多用户协作状态。

```bash
# 方法1：直接在浏览器打开
open monitor.html

# 方法2：通过本地服务器（避免 CORS 问题）
npx serve .
# 然后访问 http://localhost:3000/monitor.html
```

**功能特点**:
- 9/12/16 宫格视图，每个用户一个面板
- 实时显示编辑操作和冲突
- 成功率、冲突次数、平均延迟统计
- 动画效果展示协作状态

### 2. 🧪 K6 多人协作测试

专门测试协作编辑场景的 K6 脚本。

```bash
# 安装 k6
brew install k6  # macOS

# 基础测试 (12 用户, 120 秒)
k6 run k6/collaboration-test.js

# 自定义参数
k6 run --env BASE_URL=http://localhost:3000 \
       --env PROJECT_ID=your-project-id \
       --env USER_COUNT=15 \
       --env DURATION_SEC=180 \
       k6/collaboration-test.js
```

**测试场景**:
| 操作类型 | 占比 | 说明 |
|---------|------|------|
| 编辑自己的单元格 | 40% | 正常协作 |
| 编辑共享热点单元格 | 15% | 冲突测试 |
| 快速连续编辑 | 10% | 防抖测试 |
| 下拉选择 | 20% | 单选/多选 |
| 数字编辑 | 10% | 数字字段 |
| 刷新数据 | 5% | 获取最新 |

**关键指标**:
- `cell_update_success`: 更新成功率（目标 > 95%）
- `conflict_rate`: 冲突率（目标 < 10%）
- `lock_denied_rate`: 锁拒绝率（目标 < 15%）

### 3. WebSocket 并发测试

测试 WebSocket 实时协作能力。

```bash
# 默认配置 (70用户, 60秒)
npm run test:ws

# 自定义配置
WS_URL=ws://your-server:3001 \
USER_COUNT=100 \
DURATION_SEC=120 \
npm run test:ws
```

**输出指标**:
- 连接成功/失败数
- 消息吞吐量 (msg/s)
- 延迟分布 (avg, p95, p99)

### 4. HTTP API 压测 (k6)

测试 API 端点在高并发下的响应性能。

```bash
# 运行测试
npm run test:api

# 自定义参数
k6 run --vus 100 --duration 120s k6/api-load-test.js

# 指定环境
k6 run -e BASE_URL=http://prod-server:3000 -e PROJECT_ID=real-project k6/api-load-test.js
```

### 5. Artillery 综合测试

同时测试 HTTP 和 WebSocket 的混合场景。

```bash
# 安装 artillery
npm install -g artillery

# 运行测试
npm run test:artillery

# 生成 HTML 报告
artillery run --output report.json artillery/full-scenario.yml
artillery report --output report.html report.json
```

## 性能基准

| 指标 | 目标值 | 说明 |
|------|--------|------|
| 单元格更新成功率 | > 95% | 包含重试后成功 |
| 版本冲突率 | < 10% | 同时编辑同一单元格 |
| 锁拒绝率 | < 15% | 尝试编辑被锁单元格 |
| API p95 响应 | < 500ms | 95% 请求响应时间 |
| API p99 响应 | < 1000ms | 99% 请求响应时间 |
| WebSocket 消息延迟 | < 200ms | 消息往返时间 |

## 故障排查

### 连接失败过多

```bash
# 检查文件描述符限制
ulimit -n

# 临时提升 (当前终端)
ulimit -n 65535

# 永久提升 (macOS)
sudo launchctl limit maxfiles 65535 200000
```

### WebSocket 服务器不可用

```bash
# 检查服务状态
curl http://localhost:3001/health

# 查看日志
# (在 data-canvas-app 目录)
npm run ws:dev
```

### 数据库连接耗尽

```bash
# 检查 PostgreSQL 连接数
psql -c "SELECT count(*) FROM pg_stat_activity;"

# 增加连接池
# 修改 .env: DATABASE_URL="...?connection_limit=100"
```

## 结果解读

### 压测通过标准

✅ **通过**:
- 所有连接成功建立
- 错误率 < 1%
- p95 延迟 < 500ms
- p99 延迟 < 2000ms

❌ **失败**:
- 连接失败 > 5%
- 错误率 > 5%
- p95 延迟 > 1000ms
- 系统资源耗尽 (CPU > 90%, 内存 > 90%)

### 优化建议

如果压测未通过，参考 `docs/SCALABILITY_ANALYSIS.md` 中的优化方案。
