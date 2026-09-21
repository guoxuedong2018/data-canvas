# dsh runtime image for the DC_P2_00 co-deploy spike. Build context: spikes/dsh-codeploy.
# NODE_IMAGE and NPM_REGISTRY only change where bytes come from; package-lock.json pins versions and integrity.
ARG NODE_IMAGE=node:24-bookworm-slim
FROM ${NODE_IMAGE} AS install
ARG NPM_REGISTRY=https://registry.npmjs.org/
WORKDIR /opt/dsh
# The manifest is stored as runtime.package.json because the repository .gitignore ignores untracked package.json files.
COPY dsh-runtime/runtime.package.json ./package.json
COPY dsh-runtime/package-lock.json ./
RUN npm ci --no-audit --no-fund --registry="${NPM_REGISTRY}"

FROM ${NODE_IMAGE}
ENV NODE_ENV=production \
    DSH_HOME=/home/node/.dsh \
    DSH_TELEMETRY_DISABLED=1 \
    DSH_TELEMETRY_MODE=DISABLED
COPY --from=install /opt/dsh /opt/dsh
COPY dsh-runtime/entrypoint.mjs dsh-runtime/runtime.patch.yml /opt/dsh/spike/
COPY plugin /opt/dsh/spike/plugin
# dsh's plugin package inventory needs a manifest with name and version next to every mounted plugin;
# it is stored as plugin.package.json for the same .gitignore reason as runtime.package.json.
COPY plugin/plugin.package.json /opt/dsh/spike/plugin/package.json
RUN mkdir -p /launch /provision /home/node/workspace \
 && chown -R node:node /launch /provision /home/node
USER node
WORKDIR /home/node/workspace
EXPOSE 3080
ENTRYPOINT ["node", "/opt/dsh/spike/entrypoint.mjs"]
