#!/bin/bash

# ============================================
# 部署后自动化检查脚本
# Data Canvas App - Deploy Check Script
# ============================================

set -e

# 颜色定义
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# 项目目录
PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$PROJECT_DIR"

# 日志函数
log_info() {
    echo -e "${BLUE}[INFO]${NC} $1"
}

log_success() {
    echo -e "${GREEN}[✓]${NC} $1"
}

log_warning() {
    echo -e "${YELLOW}[⚠]${NC} $1"
}

log_error() {
    echo -e "${RED}[✗]${NC} $1"
}

# 检查结果统计
TOTAL_CHECKS=0
PASSED_CHECKS=0
FAILED_CHECKS=0

record_result() {
    TOTAL_CHECKS=$((TOTAL_CHECKS + 1))
    if [ "$1" = "pass" ]; then
        PASSED_CHECKS=$((PASSED_CHECKS + 1))
    else
        FAILED_CHECKS=$((FAILED_CHECKS + 1))
    fi
}

echo ""
echo "============================================"
echo "  Data Canvas App - 部署检查脚本"
echo "============================================"
echo ""

# 1. 检查 Node.js 版本
log_info "检查 Node.js 版本..."
NODE_VERSION=$(node -v 2>/dev/null || echo "not found")
if [[ "$NODE_VERSION" == "not found" ]]; then
    log_error "Node.js 未安装"
    record_result "fail"
else
    log_success "Node.js 版本: $NODE_VERSION"
    record_result "pass"
fi

# 2. 检查 npm 版本
log_info "检查 npm 版本..."
NPM_VERSION=$(npm -v 2>/dev/null || echo "not found")
if [[ "$NPM_VERSION" == "not found" ]]; then
    log_error "npm 未安装"
    record_result "fail"
else
    log_success "npm 版本: $NPM_VERSION"
    record_result "pass"
fi

# 3. 检查依赖是否安装
log_info "检查依赖安装状态..."
if [ -d "node_modules" ]; then
    log_success "node_modules 目录存在"
    record_result "pass"
else
    log_warning "node_modules 不存在，正在安装依赖..."
    npm install
    if [ $? -eq 0 ]; then
        log_success "依赖安装成功"
        record_result "pass"
    else
        log_error "依赖安装失败"
        record_result "fail"
    fi
fi

# 4. TypeScript 类型检查
log_info "运行 TypeScript 类型检查..."
if npx tsc --noEmit 2>/dev/null; then
    log_success "TypeScript 类型检查通过"
    record_result "pass"
else
    log_error "TypeScript 类型检查失败"
    record_result "fail"
fi

# 5. ESLint 检查
log_info "运行 ESLint 检查..."
if npx next lint 2>/dev/null; then
    log_success "ESLint 检查通过"
    record_result "pass"
else
    log_warning "ESLint 检查有警告或错误"
    record_result "fail"
fi

# 6. 构建检查
log_info "运行构建检查..."
if npm run build 2>&1 | tee /tmp/build_output.log | tail -20; then
    if grep -q "error" /tmp/build_output.log; then
        log_error "构建过程中有错误"
        record_result "fail"
    else
        log_success "构建成功"
        record_result "pass"
    fi
else
    log_error "构建失败"
    record_result "fail"
fi

# 7. 检查关键文件是否存在
log_info "检查关键文件..."
CRITICAL_FILES=(
    "src/app/page.tsx"
    "src/app/layout.tsx"
    "src/components/TableView.tsx"
    "src/components/Sidebar.tsx"
    "src/lib/store.ts"
    "package.json"
    "tsconfig.json"
    "next.config.js"
)

ALL_FILES_EXIST=true
for file in "${CRITICAL_FILES[@]}"; do
    if [ -f "$file" ]; then
        log_success "  $file 存在"
    else
        log_error "  $file 不存在"
        ALL_FILES_EXIST=false
    fi
done

if [ "$ALL_FILES_EXIST" = true ]; then
    record_result "pass"
else
    record_result "fail"
fi

# 8. 端口检查
log_info "检查端口占用情况..."
PORT_3000=$(lsof -ti :3000 2>/dev/null || echo "")
PORT_3010=$(lsof -ti :3010 2>/dev/null || echo "")

if [ -n "$PORT_3000" ]; then
    log_warning "端口 3000 被占用 (PID: $PORT_3000)"
else
    log_success "端口 3000 可用"
fi

if [ -n "$PORT_3010" ]; then
    log_warning "端口 3010 被占用 (PID: $PORT_3010)"
else
    log_success "端口 3010 可用"
fi
record_result "pass"

# 9. 启动开发服务器并检查
log_info "启动开发服务器进行健康检查..."

# 先停止可能运行的服务
lsof -ti :3000 | xargs kill -9 2>/dev/null || true
sleep 1

# 启动服务器
npm run dev &
DEV_PID=$!
sleep 8  # 等待服务器启动

# 检查服务器是否响应
log_info "检查服务器响应..."
HTTP_CODE=$(curl -s -o /dev/null -w "%{http_code}" http://localhost:3000 2>/dev/null || echo "000")

if [ "$HTTP_CODE" = "200" ]; then
    log_success "服务器响应正常 (HTTP $HTTP_CODE)"
    record_result "pass"
else
    log_error "服务器响应异常 (HTTP $HTTP_CODE)"
    record_result "fail"
fi

# 停止开发服务器
kill $DEV_PID 2>/dev/null || true
lsof -ti :3000 | xargs kill -9 2>/dev/null || true

# 10. 检查 .next 构建目录
log_info "检查构建输出..."
if [ -d ".next" ]; then
    BUILD_SIZE=$(du -sh .next 2>/dev/null | cut -f1)
    log_success ".next 目录存在 (大小: $BUILD_SIZE)"
    record_result "pass"
else
    log_warning ".next 目录不存在"
    record_result "pass"  # 开发环境可能没有
fi

# ============================================
# 输出检查结果摘要
# ============================================
echo ""
echo "============================================"
echo "  检查结果摘要"
echo "============================================"
echo ""
echo -e "总检查项: ${BLUE}$TOTAL_CHECKS${NC}"
echo -e "通过: ${GREEN}$PASSED_CHECKS${NC}"
echo -e "失败: ${RED}$FAILED_CHECKS${NC}"
echo ""

if [ $FAILED_CHECKS -eq 0 ]; then
    echo -e "${GREEN}============================================${NC}"
    echo -e "${GREEN}  ✓ 所有检查通过！可以安全部署${NC}"
    echo -e "${GREEN}============================================${NC}"
    exit 0
else
    echo -e "${RED}============================================${NC}"
    echo -e "${RED}  ✗ 有 $FAILED_CHECKS 项检查失败，请修复后再部署${NC}"
    echo -e "${RED}============================================${NC}"
    exit 1
fi
