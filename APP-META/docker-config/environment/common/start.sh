#!/bin/sh
# 统一启动脚本 - 根据 SERVICE_TYPE 环境变量决定启动哪个服务

set -e

echo "=== Data Canvas 启动 ==="
echo "SERVICE_TYPE: ${SERVICE_TYPE:-app}"

case "${SERVICE_TYPE}" in
  ws|websocket)
    echo "启动 WebSocket 服务..."
    echo "端口: ${WS_PORT:-3001}"
    exec npx tsx server/websocket-server.ts
    ;;
  app|*)
    echo "启动主应用..."
    exec /entrypoint-app.sh
    ;;
esac
