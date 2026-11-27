# Pi-agent Core 隔离验证 Spike

验证 `@earendil-works/pi-agent-core@1.6.1` + `@earendil-works/pi-ai@1.6.1` 作为 Data Canvas 内嵌多用户 Agent 运行时的核心契约（P1–P7）。

## 运行

```bash
cd spikes/pi-agent-core
npm install
npm run check
```

## 约束

- 仅使用 `.mjs`，与根目录 `package.json`、TypeScript 与 Biome 完全隔离。
- 使用 `@earendil-works/pi-ai` 内置的 `fauxProvider` 驱动离线验证，不访问外网、不连接数据库、不消耗真实模型额度。
