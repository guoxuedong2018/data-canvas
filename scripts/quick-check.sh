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

ENABLE_WS=1
TARGET_WS_PORT="${WS_PORT:-3001}"
for arg in "$@"; do
    case "$arg" in
        --no-ws|--ws=false)
            ENABLE_WS=0
            ;;
        --ws|--ws=true)
            ENABLE_WS=1
            ;;
        --ws-port=*)
            TARGET_WS_PORT="${arg#*=}"
            ;;
    esac
done

echo ""
echo -e "${BLUE}=== 快速检查 ===${NC}"
echo ""

if [ "$ENABLE_WS" -eq 1 ]; then
    echo -e "WebSocket 服务: ${GREEN}启用${NC} (端口: $TARGET_WS_PORT)"
else
    echo -e "WebSocket 服务: ${YELLOW}已跳过 (使用 --ws/--no-ws 控制)${NC}"
fi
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
lsof -ti :"$TARGET_WS_PORT" | xargs kill -9 2>/dev/null || true
sleep 1
echo -e "${GREEN}✓${NC}"

# 4. 启动开发服务器
DEV_LOG=/tmp/dev_server.log
echo -n "启动开发服务器... "
npm run dev > "$DEV_LOG" 2>&1 &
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
    tail -20 "$DEV_LOG"
fi

# 6. 启动 WebSocket 服务器（可选）
WS_PID=""
WS_LOG=/tmp/ws_server.log
if [ "$ENABLE_WS" -eq 1 ]; then
    echo -n "启动 WebSocket 服务器... "
    WS_PORT="$TARGET_WS_PORT" npm run dev:ws > "$WS_LOG" 2>&1 &
    WS_PID=$!
    sleep 3
    if nc -z localhost "$TARGET_WS_PORT" 2>/dev/null; then
        echo -e "${GREEN}✓${NC}"
    else
        echo -e "${RED}✗${NC}"
        ERRORS=$((ERRORS + 1))
        echo ""
        echo -e "${YELLOW}WebSocket 服务器日志:${NC}"
        tail -20 "$WS_LOG"
    fi
fi

echo ""
if [ $ERRORS -eq 0 ]; then
    echo -e "${GREEN}=== 检查通过！服务器运行在 http://localhost:3000 ===${NC}"
    echo -e "${YELLOW}提示: 服务器后台运行，停止命令 -> kill $DEV_PID${NC}"
    if [ -n "$WS_PID" ]; then
        echo -e "${YELLOW}提示: WebSocket 服务器后台运行，停止命令 -> kill $WS_PID${NC}"
    fi
else
    echo -e "${RED}=== 有 $ERRORS 项检查失败 ===${NC}"
    kill $DEV_PID 2>/dev/null || true
    if [ -n "$WS_PID" ]; then
        kill $WS_PID 2>/dev/null || true
    fi
    exit 1
fi
