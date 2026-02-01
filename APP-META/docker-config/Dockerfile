# ==================================================
# Data Canvas - 统一 Dockerfile
# 
# 通过环境变量 SERVICE_TYPE 决定启动哪个服务:
#   SERVICE_TYPE=app  启动主应用 (默认)
#   SERVICE_TYPE=ws   启动 WebSocket 服务
# ==================================================

FROM node:20-alpine AS base

RUN sed -i 's/dl-cdn.alpinelinux.org/mirrors.aliyun.com/g' /etc/apk/repositories
RUN npm config set registry https://registry.npmmirror.com

WORKDIR /app

# ==================== 依赖安装 ====================
FROM base AS deps

RUN apk add --no-cache libc6-compat

COPY package.json package-lock.json* ./
COPY prisma ./prisma/

RUN npm ci --legacy-peer-deps --ignore-scripts --omit=optional || npm ci --legacy-peer-deps --ignore-scripts

# Prisma generate with retry (网络不稳定时重试)
RUN npx prisma generate || (sleep 5 && npx prisma generate) || (sleep 10 && npx prisma generate)

# ==================== Next.js 构建 ====================
FROM base AS builder

COPY --from=deps /app/node_modules ./node_modules
COPY . .

ENV NEXT_TELEMETRY_DISABLED=1
ENV NODE_ENV=production

RUN npx prisma migrate diff \
    --from-empty \
    --to-schema-datamodel prisma/schema.prisma \
    --script > /app/prisma/generated-schema.sql

RUN npm run build

# ==================== 最终运行镜像 ====================
FROM base AS runner

# 安装所有可能需要的依赖
RUN apk add --no-cache \
    python3 \
    curl \
    tini \
    netcat-openbsd \
    postgresql-client

ENV PYTHON_PATH=/usr/bin/python3

# 创建用户
RUN addgroup --system --gid 1001 nodejs && \
    adduser --system --uid 1001 appuser

# 安装 tsx（用于 WebSocket 服务）
RUN npm install -g tsx

# 复制 Next.js 构建产物
COPY --from=builder /app/public ./public
COPY --from=builder /app/.next/standalone ./
COPY --from=builder /app/.next/static ./.next/static
COPY --from=builder /app/prisma ./prisma
COPY --from=builder /app/node_modules/.prisma ./node_modules/.prisma
COPY --from=builder /app/node_modules/@prisma ./node_modules/@prisma
COPY --from=builder /app/node_modules/prisma ./node_modules/prisma

# 复制 WebSocket 服务所需的运行时依赖
COPY --from=deps /app/node_modules/ws ./node_modules/ws
COPY --from=deps /app/node_modules/jsonwebtoken ./node_modules/jsonwebtoken
COPY --from=deps /app/node_modules/jws ./node_modules/jws
COPY --from=deps /app/node_modules/jwa ./node_modules/jwa
COPY --from=deps /app/node_modules/buffer-equal-constant-time ./node_modules/buffer-equal-constant-time
COPY --from=deps /app/node_modules/ecdsa-sig-formatter ./node_modules/ecdsa-sig-formatter
COPY --from=deps /app/node_modules/safe-buffer ./node_modules/safe-buffer
COPY --from=deps /app/node_modules/semver ./node_modules/semver
COPY --from=deps /app/node_modules/ms ./node_modules/ms
COPY --from=deps /app/node_modules/lodash.includes ./node_modules/lodash.includes
COPY --from=deps /app/node_modules/lodash.isboolean ./node_modules/lodash.isboolean
COPY --from=deps /app/node_modules/lodash.isinteger ./node_modules/lodash.isinteger
COPY --from=deps /app/node_modules/lodash.isnumber ./node_modules/lodash.isnumber
COPY --from=deps /app/node_modules/lodash.isplainobject ./node_modules/lodash.isplainobject
COPY --from=deps /app/node_modules/lodash.isstring ./node_modules/lodash.isstring
COPY --from=deps /app/node_modules/lodash.once ./node_modules/lodash.once

# 复制 WebSocket 服务代码
COPY --from=builder /app/server ./server
COPY --from=builder /app/tsconfig.json ./tsconfig.json

# 复制启动脚本
COPY APP-META/docker-config/environment/common/entrypoint.sh /entrypoint-app.sh
COPY APP-META/docker-config/environment/common/start.sh /start.sh
RUN chmod +x /entrypoint-app.sh /start.sh

RUN chown -R appuser:nodejs /app

# 默认环境变量
ENV NODE_ENV=production
ENV SERVICE_TYPE=app
ENV PORT=3000
ENV WS_PORT=3001

USER appuser

# 暴露两个端口
EXPOSE 3000 3001

ENTRYPOINT ["/sbin/tini", "--"]
CMD ["/start.sh"]

# ==================== App 服务（别名） ====================
FROM runner AS app
ENV SERVICE_TYPE=app
CMD ["/start.sh"]

# ==================== WebSocket 服务（别名） ====================
FROM runner AS ws
ENV SERVICE_TYPE=ws
CMD ["/start.sh"]
