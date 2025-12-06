#!/bin/sh
set -e

echo "=== Running Prisma migrations ==="
# 使用 node 直接调用 prisma CLI（standalone 镜像没有 npx）
node ./node_modules/prisma/build/index.js migrate deploy || echo "Migration failed or already up to date"

echo "=== Starting Next.js server ==="
exec node server.js
