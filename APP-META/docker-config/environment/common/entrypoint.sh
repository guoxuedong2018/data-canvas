#!/bin/sh
# Data Canvas 主应用启动脚本

set -e

echo "=== Data Canvas 应用启动 ==="
echo "环境: ${NODE_ENV}"
echo "端口: ${PORT:-3000}"

# 从 DATABASE_URL 解析连接信息
DB_HOST=$(echo $DATABASE_URL | sed -n 's/.*@\([^:]*\):.*/\1/p')
DB_PORT=$(echo $DATABASE_URL | sed -n 's/.*:\([0-9]*\)\/.*/\1/p')
DB_NAME=$(echo $DATABASE_URL | sed -n 's/.*\/\([^?]*\).*/\1/p')
DB_USER=$(echo $DATABASE_URL | sed -n 's/.*:\/\/\([^:]*\):.*/\1/p')
DB_PASS=$(echo $DATABASE_URL | sed -n 's/.*:\/\/[^:]*:\([^@]*\)@.*/\1/p')

echo "数据库主机: $DB_HOST:$DB_PORT"
echo "数据库名称: $DB_NAME"

# 等待数据库就绪
echo "检查数据库连接..."
MAX_RETRIES=30
RETRY_COUNT=0

while ! nc -z "$DB_HOST" "$DB_PORT" 2>/dev/null; do
    RETRY_COUNT=$((RETRY_COUNT + 1))
    if [ $RETRY_COUNT -ge $MAX_RETRIES ]; then
        echo "错误: 数据库连接超时"
        exit 1
    fi
    echo "等待数据库就绪... ($RETRY_COUNT/$MAX_RETRIES)"
    sleep 2
done

echo "数据库连接成功"

# 数据库初始化控制
# SKIP_DB_INIT=true  - 跳过所有数据库初始化（生产环境推荐）
# FORCE_DB_INIT=true - 强制重新初始化（危险！会清空数据）
# 默认行为：只在表不存在时初始化

if [ "$SKIP_DB_INIT" = "true" ]; then
    echo "SKIP_DB_INIT=true，跳过数据库初始化检查"
else
    echo "检查数据库表..."
    export PGPASSWORD="$DB_PASS"

    # 检查 User 表是否存在
    TABLE_EXISTS=$(psql -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" -d "$DB_NAME" -tAc \
        "SELECT EXISTS (SELECT FROM information_schema.tables WHERE table_name = 'User');" 2>/dev/null || echo "false")

    if [ "$TABLE_EXISTS" = "t" ] || [ "$TABLE_EXISTS" = "true" ]; then
        echo "✓ 数据库表已存在，跳过初始化"
        
        # 统计现有数据
        USER_COUNT=$(psql -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" -d "$DB_NAME" -tAc \
            "SELECT COUNT(*) FROM \"User\";" 2>/dev/null || echo "0")
        PROJECT_COUNT=$(psql -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" -d "$DB_NAME" -tAc \
            "SELECT COUNT(*) FROM \"Project\";" 2>/dev/null || echo "0")
        echo "  - 用户数: $USER_COUNT"
        echo "  - 项目数: $PROJECT_COUNT"
        
        if [ "$FORCE_DB_INIT" = "true" ]; then
            echo ""
            echo "⚠️  警告: FORCE_DB_INIT=true，但数据库已有数据！"
            echo "⚠️  如果确实要重置数据库，请先手动清空表。"
            echo "⚠️  忽略 FORCE_DB_INIT，保留现有数据。"
            echo ""
        fi
    else
        echo "数据库表不存在，执行初始化..."
        
        # 执行构建时生成的 schema SQL
        if [ -f "/app/prisma/generated-schema.sql" ]; then
            echo "执行 schema SQL..."
            psql -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" -d "$DB_NAME" \
                -f /app/prisma/generated-schema.sql
            echo "✓ Schema 初始化完成"
        else
            echo "警告: 未找到 generated-schema.sql，尝试使用 prisma db push..."
            npx prisma db push --skip-generate 2>/dev/null || echo "prisma db push 失败，请手动初始化"
        fi
        
        # 执行初始化数据 SQL (测试账号等) - 仅首次初始化
        if [ -f "/app/prisma/init-data.sql" ]; then
            echo "执行初始化数据（测试账号）..."
            psql -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" -d "$DB_NAME" \
                -f /app/prisma/init-data.sql 2>/dev/null || echo "初始化数据执行失败（可能数据已存在）"
            echo "✓ 数据初始化完成"
        fi
    fi

    unset PGPASSWORD
fi

# 启动应用
echo ""
echo "启动 Next.js 服务..."
exec node server.js
