# Data Canvas 压力测试套件

本目录包含用于测试 70 人并发在线作业能力的压力测试脚本。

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

## 测试类型

### 1. WebSocket 并发测试

测试 70 个用户同时通过 WebSocket 进行实时协作。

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

### 2. HTTP API 压测 (k6)

测试 API 端点在高并发下的响应性能。

```bash
# 安装 k6
brew install k6  # macOS
# 或 https://k6.io/docs/getting-started/installation/

# 运行测试
npm run test:api

# 自定义参数
k6 run --vus 100 --duration 120s k6/api-load-test.js

# 指定环境
k6 run -e BASE_URL=http://prod-server:3000 -e PROJECT_ID=real-project k6/api-load-test.js
```

**输出指标**:
- 请求吞吐量 (req/s)
- 响应时间 (p95, p99)
- 错误率

### 3. Artillery 综合测试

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

## 测试场景说明

| 场景 | 占比 | 描述 |
|------|------|------|
| 只读用户 | 20% | 仅查看数据，不编辑 |
| 活跃编辑 | 60% | 频繁编辑单元格 |
| 实时协作 | 20% | WebSocket 实时同步 |

## 性能基准

| 指标 | 目标值 | 说明 |
|------|--------|------|
| WebSocket 连接 | < 100ms | 连接建立时间 |
| API p95 响应 | < 500ms | 95% 请求响应时间 |
| API p99 响应 | < 1000ms | 99% 请求响应时间 |
| 错误率 | < 1% | 请求失败比例 |
| 消息延迟 p99 | < 2000ms | WebSocket 消息往返 |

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
