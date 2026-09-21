ARG NODE_IMAGE=node:24-bookworm-slim
FROM ${NODE_IMAGE}
WORKDIR /opt/mock-llm
COPY mock-llm/server.mjs ./
USER node
EXPOSE 9000
CMD ["node", "/opt/mock-llm/server.mjs"]
