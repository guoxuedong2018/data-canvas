ARG NODE_IMAGE=node:24-bookworm-slim
FROM ${NODE_IMAGE}
WORKDIR /opt/gateway
COPY gateway/server.mjs gateway/probe.mjs ./
RUN mkdir -p /launch/alice /launch/bob /provision/alice /provision/bob \
 && chown -R node:node /launch /provision
USER node
EXPOSE 8080 8081
CMD ["node", "/opt/gateway/server.mjs"]
