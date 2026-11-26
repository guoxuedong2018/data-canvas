FROM node:24-bookworm-slim AS dependencies
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl openssl netcat-openbsd \
    && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
COPY prisma ./prisma
RUN npm ci && ./node_modules/.bin/prisma generate

FROM dependencies AS builder
COPY . .
# Leave NEXT_PUBLIC_WS_URL empty by default so production bundles derive ws/wss from window.location.
ARG NEXT_PUBLIC_WS_URL=
ARG NEXT_PUBLIC_WS_PORT=3001
ENV NEXT_PUBLIC_WS_URL=$NEXT_PUBLIC_WS_URL NEXT_PUBLIC_WS_PORT=$NEXT_PUBLIC_WS_PORT NEXT_TELEMETRY_DISABLED=1
# The build needs configuration to evaluate server modules, but never production secrets.
RUN mkdir -p public \
    && DATABASE_URL=postgresql://build:build@127.0.0.1:5432/build JWT_SECRET=build-only-placeholder npm run build

FROM node:24-bookworm-slim AS runtime-base
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl openssl netcat-openbsd \
    && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1
COPY --chown=node:node prisma ./prisma
COPY --chown=node:node APP-META/docker-config/entrypoint.sh ./entrypoint.sh
RUN chmod +x ./entrypoint.sh && mkdir -p /app/uploads && chown node:node /app/uploads
USER node
ENTRYPOINT ["/app/entrypoint.sh"]

FROM runtime-base AS app
ENV HOSTNAME=0.0.0.0 PORT=3000 LOCAL_STORAGE_DIR=/app/uploads
COPY --from=builder --chown=node:node /app/.next/standalone ./
COPY --from=builder --chown=node:node /app/.next/static ./.next/static
COPY --from=builder --chown=node:node /app/public ./public
# Include only the Prisma CLI + engines needed when MIGRATE_ON_START=true; devDependencies stay out.
COPY --from=dependencies --chown=node:node /app/node_modules/prisma ./node_modules/prisma
COPY --from=dependencies --chown=node:node /app/node_modules/@prisma ./node_modules/@prisma
COPY --from=dependencies --chown=node:node /app/node_modules/.bin/prisma ./node_modules/.bin/prisma
EXPOSE 3000
CMD ["node", "server.js"]

FROM dependencies AS ws
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1
COPY --chown=node:node prisma ./prisma
COPY --chown=node:node APP-META/docker-config/entrypoint.sh ./entrypoint.sh
RUN chmod +x ./entrypoint.sh
USER node
ENTRYPOINT ["/app/entrypoint.sh"]
COPY --chown=node:node tsconfig.json ./
COPY --chown=node:node server ./server
COPY --chown=node:node src ./src
EXPOSE 3001
CMD ["./node_modules/.bin/tsx", "server/websocket-server.ts"]
