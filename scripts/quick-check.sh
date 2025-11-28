#!/bin/bash

# ============================================
# 快速检查脚本 - 用于开发过程中的快速验证
# ============================================

set -e

# 颜色定义
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m'

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$PROJECT_DIR"

echo ""
echo -e "${BLUE}=== 快速检查 ===${NC}"
echo ""

ERRORS=0

# 1. TypeScript 检查
echo -n "TypeScript 类型检查... "
if npx tsc --noEmit 2>/dev/null; then
    echo -e "${GREEN}✓${NC}"
else
    echo -e "${RED}✗${NC}"
    ERRORS=$((ERRORS + 1))
fi

# 2. 清除缓存并重启
echo -n "清除 .next 缓存... "
rm -rf .next 2>/dev/null || true
echo -e "${GREEN}✓${NC}"

# 3. 停止占用端口的进程
echo -n "释放端口... "
lsof -ti :3000 | xargs kill -9 2>/dev/null || true
lsof -ti :3010 | xargs kill -9 2>/dev/null || true
sleep 1
echo -e "${GREEN}✓${NC}"

# 4. 启动开发服务器
echo -n "启动开发服务器... "
npm run dev > /tmp/dev_server.log 2>&1 &
DEV_PID=$!
sleep 6

# 5. 检查服务器响应
echo -n "检查服务器响应... "
HTTP_CODE=$(curl -s -o /dev/null -w "%{http_code}" http://localhost:3000 2>/dev/null || echo "000")

if [ "$HTTP_CODE" = "200" ]; then
    echo -e "${GREEN}✓ (HTTP $HTTP_CODE)${NC}"
else
    echo -e "${RED}✗ (HTTP $HTTP_CODE)${NC}"
    ERRORS=$((ERRORS + 1))
    echo ""
    echo -e "${YELLOW}服务器日志:${NC}"
    tail -20 /tmp/dev_server.log
fi

echo ""
if [ $ERRORS -eq 0 ]; then
    echo -e "${GREEN}=== 检查通过！服务器运行在 http://localhost:3000 ===${NC}"
    echo -e "${YELLOW}提示: 服务器正在后台运行 (PID: $DEV_PID)${NC}"
else
    echo -e "${RED}=== 有 $ERRORS 项检查失败 ===${NC}"
    kill $DEV_PID 2>/dev/null || true
    exit 1
fi
