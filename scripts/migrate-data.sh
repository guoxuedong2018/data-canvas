#!/bin/bash
# ==================================================
# Data Canvas - 数据库迁移脚本
# 从本地 PostgreSQL 导出数据并导入到 Docker 容器
# ==================================================
#
# 使用场景:
#   1. 本地开发转 Docker 部署 - 已有本地数据，想切换到 Docker 运行
#   2. 备份本地数据 - 定期备份开发环境的数据
#   3. 团队数据共享 - 导出测试数据分享给同事
#   4. 环境重置后恢复 - Docker 容器重建后恢复之前的数据
#
# 用法:
#   ./scripts/migrate-data.sh export    # 导出本地数据
#   ./scripts/migrate-data.sh import    # 导入到 Docker
#   ./scripts/migrate-data.sh migrate   # 完整迁移（export + import）
#   ./scripts/migrate-data.sh list      # 查看已有备份
#
# 注意事项:
#   - 导入前需确保 Docker 数据库为空，否则会有表冲突
#   - 如需清空 Docker 数据库，先执行: docker compose down -v
#   - 完整迁移流程: docker compose down -v && ./scripts/migrate-data.sh migrate && docker compose up -d
#
# ==================================================

set -e

# 颜色定义
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

# 配置
BACKUP_DIR="./docker/backups"
TIMESTAMP=$(date +%Y%m%d_%H%M%S)
BACKUP_FILE="${BACKUP_DIR}/data_canvas_${TIMESTAMP}.sql"

# 本地数据库配置（从 .env 读取或使用默认值）
LOCAL_DB_HOST="${LOCAL_DB_HOST:-localhost}"
LOCAL_DB_PORT="${LOCAL_DB_PORT:-5432}"
LOCAL_DB_NAME="${LOCAL_DB_NAME:-data_canvas}"
LOCAL_DB_USER="${LOCAL_DB_USER:-$(whoami)}"

# Docker 配置
DOCKER_CONTAINER="${DOCKER_CONTAINER:-data-canvas-postgres}"
DOCKER_DB_NAME="${POSTGRES_DB:-data_canvas}"
DOCKER_DB_USER="${POSTGRES_USER:-postgres}"

echo -e "${GREEN}=== Data Canvas 数据迁移工具 ===${NC}"
echo ""

# 检查参数
ACTION="${1:-help}"

show_help() {
    echo "用法: $0 <命令>"
    echo ""
    echo "命令:"
    echo "  export     从本地数据库导出数据"
    echo "  import     将备份导入到 Docker 容器"
    echo "  migrate    完整迁移 (export + import)"
    echo "  list       列出可用的备份文件"
    echo "  help       显示此帮助信息"
    echo ""
    echo "环境变量:"
    echo "  LOCAL_DB_HOST    本地数据库主机 (默认: localhost)"
    echo "  LOCAL_DB_PORT    本地数据库端口 (默认: 5432)"
    echo "  LOCAL_DB_NAME    本地数据库名称 (默认: data_canvas)"
    echo "  LOCAL_DB_USER    本地数据库用户 (默认: 当前用户)"
    echo "  DOCKER_CONTAINER Docker 容器名称 (默认: data-canvas-postgres)"
    echo ""
    echo "示例:"
    echo "  $0 export                    # 导出本地数据"
    echo "  $0 import backup.sql         # 导入指定备份"
    echo "  $0 migrate                   # 完整迁移"
}

# 创建备份目录
mkdir -p "$BACKUP_DIR"

export_data() {
    echo -e "${YELLOW}正在导出本地数据库...${NC}"
    echo "主机: $LOCAL_DB_HOST:$LOCAL_DB_PORT"
    echo "数据库: $LOCAL_DB_NAME"
    echo "用户: $LOCAL_DB_USER"
    echo ""
    
    # 检查 pg_dump 是否可用
    if ! command -v pg_dump &> /dev/null; then
        echo -e "${RED}错误: pg_dump 未安装${NC}"
        echo "请安装 PostgreSQL 客户端工具:"
        echo "  macOS: brew install postgresql"
        echo "  Ubuntu: sudo apt install postgresql-client"
        exit 1
    fi
    
    # 完整导出（含 schema 和数据，确保用户ID和关联关系完整）
    pg_dump \
        -h "$LOCAL_DB_HOST" \
        -p "$LOCAL_DB_PORT" \
        -U "$LOCAL_DB_USER" \
        -d "$LOCAL_DB_NAME" \
        --no-owner \
        --no-privileges \
        -f "$BACKUP_FILE"
    
    if [ $? -eq 0 ]; then
        echo -e "${GREEN}✓ 导出成功: $BACKUP_FILE${NC}"
        echo "文件大小: $(du -h "$BACKUP_FILE" | cut -f1)"
    else
        echo -e "${RED}✗ 导出失败${NC}"
        exit 1
    fi
}

import_data() {
    local FILE_TO_IMPORT="${1:-$BACKUP_FILE}"
    
    if [ ! -f "$FILE_TO_IMPORT" ]; then
        echo -e "${RED}错误: 备份文件不存在: $FILE_TO_IMPORT${NC}"
        echo "请先运行 export 命令或指定有效的备份文件"
        exit 1
    fi
    
    echo -e "${YELLOW}正在导入数据到 Docker 容器...${NC}"
    echo "容器: $DOCKER_CONTAINER"
    echo "文件: $FILE_TO_IMPORT"
    echo ""
    
    # 检查容器是否运行
    if ! docker ps --format '{{.Names}}' | grep -q "^${DOCKER_CONTAINER}$"; then
        echo -e "${RED}错误: Docker 容器未运行: $DOCKER_CONTAINER${NC}"
        echo "请先启动容器: docker-compose up -d postgres"
        exit 1
    fi
    
    # 等待数据库就绪
    echo "等待数据库就绪..."
    for i in {1..30}; do
        if docker exec "$DOCKER_CONTAINER" pg_isready -U "$DOCKER_DB_USER" -d "$DOCKER_DB_NAME" > /dev/null 2>&1; then
            break
        fi
        sleep 1
    done
    
    # 复制备份文件到容器
    docker cp "$FILE_TO_IMPORT" "${DOCKER_CONTAINER}:/tmp/import.sql"
    
    # 导入数据
    docker exec -i "$DOCKER_CONTAINER" psql \
        -U "$DOCKER_DB_USER" \
        -d "$DOCKER_DB_NAME" \
        -f /tmp/import.sql
    
    if [ $? -eq 0 ]; then
        echo -e "${GREEN}✓ 导入成功${NC}"
        # 清理临时文件
        docker exec "$DOCKER_CONTAINER" rm -f /tmp/import.sql
    else
        echo -e "${RED}✗ 导入失败${NC}"
        exit 1
    fi
}

list_backups() {
    echo -e "${YELLOW}可用的备份文件:${NC}"
    echo ""
    if [ -d "$BACKUP_DIR" ] && [ "$(ls -A $BACKUP_DIR 2>/dev/null)" ]; then
        ls -lh "$BACKUP_DIR"/*.sql 2>/dev/null | awk '{print $9, $5, $6, $7, $8}'
    else
        echo "暂无备份文件"
    fi
}

migrate_full() {
    echo -e "${GREEN}=== 开始完整数据迁移 ===${NC}"
    echo ""
    
    # 1. 导出本地数据（完整备份，含 schema）
    export_data
    echo ""
    
    # 2. 检查 Docker 容器
    echo -e "${YELLOW}检查 Docker 服务...${NC}"
    if ! docker compose ps 2>/dev/null | grep -q "postgres.*Up"; then
        echo "启动 PostgreSQL 容器..."
        docker compose up -d postgres
        echo "等待数据库就绪..."
        sleep 10
    fi
    
    # 3. 直接导入完整备份（含 schema 和数据）
    echo ""
    import_data "$BACKUP_FILE"
    
    echo ""
    echo -e "${GREEN}=== 迁移完成 ===${NC}"
    echo "备份文件: $BACKUP_FILE"
}

# 执行命令
case "$ACTION" in
    export)
        export_data
        ;;
    import)
        import_data "$2"
        ;;
    migrate)
        migrate_full
        ;;
    list)
        list_backups
        ;;
    help|--help|-h)
        show_help
        ;;
    *)
        echo -e "${RED}未知命令: $ACTION${NC}"
        echo ""
        show_help
        exit 1
        ;;
esac
