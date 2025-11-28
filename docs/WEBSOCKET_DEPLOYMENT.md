# WebSocket 生产环境部署方案

## 方案一：当前独立 WebSocket 服务器 (已实现)

### 部署步骤
1. 在服务器上运行 `npx tsx server/websocket-server.ts`
2. 使用 PM2 保持进程运行: `pm2 start server/websocket-server.ts --interpreter tsx`
3. 配置 Nginx 反向代理 WebSocket

### Nginx 配置示例
```nginx
location /ws {
    proxy_pass http://localhost:3001;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_set_header Host $host;
    proxy_read_timeout 86400;
}
```

### 环境变量
```env
NEXT_PUBLIC_WS_URL=wss://your-domain.com/ws
WS_PORT=3001
```

---

## 方案二：使用 Pusher (推荐，迁移成本最低)

### 优势
- 免费套餐：200k 消息/天，100 并发连接
- 无需维护 WebSocket 服务器
- 全球 CDN，低延迟
- 自动扩容

### 安装
```bash
npm install pusher pusher-js
```

### 迁移步骤
1. 注册 Pusher 账号 (https://pusher.com)
2. 创建 Channels 应用
3. 替换 collaborationManager.ts 中的 WebSocket 逻辑

---

## 方案三：使用 Supabase Realtime

### 优势
- 如果已使用 Supabase 数据库，直接集成
- 免费套餐较宽松
- 支持 Postgres 变更订阅

---

## 方案四：Cloudflare Workers + Durable Objects

### 优势
- 边缘计算，超低延迟
- 按使用量付费
- 与 Cloudflare Pages 无缝集成

---

## 建议

对于你的场景（多人协作编辑表格），推荐：

1. **开发/测试阶段**: 继续使用当前的独立 WebSocket 服务器
2. **小规模生产** (<50 并发): 当前方案 + VPS，月成本 ~$5
3. **中大规模生产** (>50 并发): 迁移到 Pusher/Ably，按量付费
