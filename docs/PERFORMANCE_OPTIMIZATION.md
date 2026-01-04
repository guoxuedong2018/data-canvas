# Build 模块性能优化方案

## 问题诊断

从网络请求分析：
- 300行 × 60列 = 18,000 个单元格
- 数据传输量：262 MB（严重异常！）
- Content Download 耗时：58.92秒

### 根本原因

1. **数据库查询低效**
   - `include: { cells: true }` 导致 Prisma 生成低效查询
   - 每个 cell 记录包含冗余的关联字段

2. **数据结构冗余**
   - 当前格式：每个单元格单独存储，包含 id, rowId, fieldId, value, metadata, version, updatedAt
   - 实际需要：只需要 fieldId -> value 的映射

3. **JSON 序列化开销**
   - 大量重复的字段名和结构
   - 没有启用 gzip 压缩

4. **导入时批量插入效率低**
   - 一次性插入 18,000 个单元格可能导致事务超时

## 已实施的优化

### 1. 启用 HTTP 压缩 ✅

```js
// next.config.js
const nextConfig = {
  compress: true,  // 启用 gzip 压缩
  // ...
}
```

预期效果：减少 80%+ 传输量

### 2. 原生 SQL 聚合查询 ✅

替换 Prisma `include` 为原生 SQL：

```sql
SELECT 
  r.id, r."order",
  json_object_agg(c."fieldId", c.value) as cells,
  json_object_agg(c."fieldId", c.metadata) as metadata
FROM "Row" r
LEFT JOIN "CellData" c ON c."rowId" = r.id
WHERE r."projectId" = $1
GROUP BY r.id, r."order"
ORDER BY r."order" ASC
```

优势：
- 单次查询返回所有数据
- 自动聚合为 JSON 对象
- 避免 N+1 问题

### 3. 导入批量优化 ✅

分批插入，避免单次事务过大：
- 行数据：每批 500 行
- 单元格：每批 5000 个

### 4. 响应格式精简 ✅

优化前（每行 ~5KB）：
```json
{
  "id": "row1",
  "cells": [
    { "id": "cell1", "rowId": "row1", "fieldId": "f1", "value": "v1", ... },
    ...
  ]
}
```

优化后（每行 ~500B）：
```json
{
  "id": "row1",
  "f1": "v1",
  "f2": "v2"
}
```

## 预期效果

| 指标 | 优化前 | 优化后 |
|------|--------|--------|
| 数据大小 | 262 MB | ~2 MB |
| 压缩后 | 262 MB | ~200 KB |
| 加载时间 | 60秒 | <2秒 |
| 导入时间 | 60秒+ | <10秒 |

## 验证方法

1. 清除浏览器缓存
2. 重启开发服务器 (`npm run dev:all`)
3. 切换到测试项目
4. 在 DevTools Network 面板查看：
   - `rows` 请求的响应大小
   - Content Download 时间
   - 是否启用 gzip（检查 `Content-Encoding: gzip`）

## 后续优化建议

1. **增量加载**：首屏只加载 50 行，滚动加载更多
2. **WebSocket 推送**：数据变更实时同步，避免全量刷新
3. **客户端缓存**：使用 IndexedDB 缓存项目数据
4. **分片存储**：超大单元格内容使用分片存储
