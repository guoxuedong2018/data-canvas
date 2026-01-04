#!/bin/bash
# ==================================================
# Data Canvas - 本地 Docker 部署脚本
# 一键构建和启动所有服务
# ==================================================

set -e

# 颜色定义
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m'

# 项目根目录
PROJECT_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$PROJECT_ROOT"

echo -e "${BLUE}"
echo "╔══════════════════════════════════════════╗"
echo "║     Data Canvas - Docker 部署工具        ║"
echo "╚══════════════════════════════════════════╝"
echo -e "${NC}"

# 解析参数
ACTION="${1:-start}"
SKIP_BUILD="${SKIP_BUILD:-false}"
MIGRATE_DATA="${MIGRATE_DATA:-false}"

show_help() {
    echo "用法: $0 [命令] [选项]"
    echo ""
    echo "命令:"
    echo "  start       启动所有服务 (默认)"
    echo "  stop        停止所有服务"
    echo "  restart     重启所有服务"
    echo "  rebuild     重新构建并启动"
    echo "  logs        查看服务日志"
    echo "  status      查看服务状态"
    echo "  clean       清理容器和镜像"
    echo "  migrate     迁移本地数据"
    echo "  help        显示帮助"
    echo ""
    echo "环境变量:"
    echo "  SKIP_BUILD=true     跳过构建步骤"
    echo "  MIGRATE_DATA=true   启动后自动迁移数据"
    echo ""
    echo "示例:"
    echo "  $0 start                    # 构建并启动"
    echo "  SKIP_BUILD=true $0 start    # 跳过构建，直接启动"
    echo "  $0 rebuild                  # 强制重新构建"
    echo "  $0 logs app                 # 查看主应用日志"
}

# 检查 Docker
check_docker() {
    if ! command -v docker &> /dev/null; then
        echo -e "${RED}错误: Docker 未安装${NC}"
        exit 1
    fi
    
    if ! docker info &> /dev/null; then
        echo -e "${RED}错误: Docker 服务未运行${NC}"
        exit 1
    fi
    
    if ! command -v docker-compose &> /dev/null && ! docker compose version &> /dev/null; then
        echo -e "${RED}错误: Docker Compose 未安装${NC}"
        exit 1
    fi
}

# Docker Compose 命令封装（兼容 v1 和 v2）
docker_compose() {
    if docker compose version &> /dev/null; then
        docker compose "$@"
    else
        docker-compose "$@"
    fi
}

# 检查环境配置
check_env() {
    if [ ! -f ".env" ]; then
        echo -e "${YELLOW}未找到 .env 文件，从模板创建...${NC}"
        if [ -f ".env.example" ]; then
            cp .env.example .env
            echo -e "${GREEN}✓ 已创建 .env 文件，请根据需要修改配置${NC}"
        else
            echo -e "${RED}错误: .env.example 不存在${NC}"
            exit 1
        fi
    fi
}

# 启动服务
start_services() {
    echo -e "${YELLOW}=== 启动 Data Canvas 服务 ===${NC}"
    echo ""
    
    if [ "$SKIP_BUILD" != "true" ]; then
        echo -e "${BLUE}[1/4] 构建 Docker 镜像...${NC}"
        docker_compose build
    else
        echo -e "${BLUE}[1/4] 跳过构建${NC}"
    fi
    
    echo -e "${BLUE}[2/4] 启动 PostgreSQL...${NC}"
    docker_compose up -d postgres
    
    # 等待数据库就绪
    echo "等待数据库就绪..."
    for i in {1..30}; do
        if docker_compose exec -T postgres pg_isready -U postgres > /dev/null 2>&1; then
            echo -e "${GREEN}✓ 数据库已就绪${NC}"
            break
        fi
        sleep 1
    done
    
    echo -e "${BLUE}[3/4] 启动应用服务...${NC}"
    docker_compose up -d app websocket
    
    echo -e "${BLUE}[4/4] 等待服务启动...${NC}"
    sleep 5
    
    # 检查服务状态
    echo ""
    echo -e "${GREEN}=== 服务状态 ===${NC}"
    docker_compose ps
    
    echo ""
    echo -e "${GREEN}=== 访问地址 ===${NC}"
    echo "主应用:    http://localhost:${APP_PORT:-3000}"
    echo "WebSocket: ws://localhost:${WS_PORT:-3001}"
    echo ""
    
    # 健康检查
    echo -e "${YELLOW}执行健康检查...${NC}"
    sleep 3
    if curl -s -f http://localhost:${APP_PORT:-3000}/api/health > /dev/null; then
        echo -e "${GREEN}✓ 主应用运行正常${NC}"
    else
        echo -e "${RED}✗ 主应用可能未完全启动，请检查日志${NC}"
    fi
    
    # 数据迁移
    if [ "$MIGRATE_DATA" = "true" ]; then
        echo ""
        echo -e "${YELLOW}执行数据迁移...${NC}"
        ./scripts/migrate-data.sh migrate
    fi
}

# 停止服务
stop_services() {
    echo -e "${YELLOW}=== 停止所有服务 ===${NC}"
    docker_compose down
    echo -e "${GREEN}✓ 服务已停止${NC}"
}

# 重启服务
restart_services() {
    echo -e "${YELLOW}=== 重启所有服务 ===${NC}"
    docker_compose restart
    echo -e "${GREEN}✓ 服务已重启${NC}"
}

# 重新构建
rebuild_services() {
    echo -e "${YELLOW}=== 重新构建并启动 ===${NC}"
    docker_compose down
    docker_compose build --no-cache
    SKIP_BUILD=true start_services
}

# 查看日志
view_logs() {
    local service="${2:-}"
    if [ -n "$service" ]; then
        docker_compose logs -f "$service"
    else
        docker_compose logs -f
    fi
}

# 查看状态
view_status() {
    echo -e "${BLUE}=== 容器状态 ===${NC}"
    docker_compose ps
    
    echo ""
    echo -e "${BLUE}=== 资源使用 ===${NC}"
    docker stats --no-stream --format "table {{.Name}}\t{{.CPUPerc}}\t{{.MemUsage}}" \
        data-canvas-postgres data-canvas-app data-canvas-ws 2>/dev/null || true
    
    echo ""
    echo -e "${BLUE}=== 数据卷 ===${NC}"
    docker volume ls --filter name=data-canvas
}

# 清理
clean_all() {
    echo -e "${YELLOW}=== 清理 Docker 资源 ===${NC}"
    echo -e "${RED}警告: 这将删除所有容器、镜像和数据！${NC}"
    read -p "确认继续? (y/N) " -n 1 -r
    echo
    
    if [[ $REPLY =~ ^[Yy]$ ]]; then
        docker_compose down -v --rmi local
        echo -e "${GREEN}✓ 清理完成${NC}"
    else
        echo "已取消"
    fi
}

# 主逻辑
check_docker
check_env

case "$ACTION" in
    start)
        start_services
        ;;
    stop)
        stop_services
        ;;
    restart)
        restart_services
        ;;
    rebuild)
        rebuild_services
        ;;
    logs)
        view_logs "$@"
        ;;
    status)
        view_status
        ;;
    clean)
        clean_all
        ;;
    migrate)
        ./scripts/migrate-data.sh migrate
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
