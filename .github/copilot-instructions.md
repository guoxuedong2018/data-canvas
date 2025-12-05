# Copilot Instructions for Data Canvas

## 协作流程 / Prompt 要求
- **指令拆解优先**：回复前先梳理需要执行的步骤、涉及的模块和潜在影响，尤其是跨 `src/types`, `TableView.tsx`, `FilterPopover.tsx`, `lib/**` 等相互依赖的场景。
- **先计划再改动**：把计划中的修改点、可能风险简要写明（复杂任务请用 `manage_todo_list`）；确认方案后再开始编辑。
- **过程中自检**：修改时持续思考是否破坏 Build/Review/Visualize 三个视图、协作逻辑或 API/WS 契约；若涉及 Prisma schema 或 WebSocket 事件，务必同步 server/client。
- **结果说明**：改动完成后说明修改了哪些文件、为何这么做，以及推荐的验证命令（常用 `npm run check`）。
- **稳定性优先**：凡是能触发编译/类型/运行错误的改动，至少运行一次 `npm run check` 或 `npx tsc --noEmit`；脚本若启动后台进程，注意根据日志中的 PID 手动 `kill`。

## Architecture Snapshot
- Next.js 15 App Router project under `src/app`; API routes in `src/app/api/**` talk to Prisma models from `prisma/schema.prisma` via helpers in `src/lib/prisma.ts`.
- Client state lives in `src/lib/store.ts` (Zustand) and is hydrated by fetchers in `src/lib/api.ts`; collaboration side effects (presence, cell locks) are centralized in `src/lib/collaborationManager.ts`.
- UI has three primary surfaces: `TableView.tsx` (Build mode grid + field editors), `CanvasView.tsx` (record detail), and `VisualizeView.tsx` (dashboard widgets in `components/visualize/**`).
- Realtime updates go through `server/websocket-server.ts`; the browser connects via `src/lib/serverEvents.ts`/`uiBus.ts`. Match any new events in both places to avoid silent failures.

## Domain Patterns
- Fields are described by `FieldDefinition`/`FieldType` in `src/types/index.ts`; adding a field usually means updating AddFieldDialog, FieldConfigPanel, TableView renderers, and filter logic (`FilterPopover.tsx`, `lib/filterRules.ts`).
- Table data rows are generic dictionaries (`DataRow`) and many components defensively `String(...)` values—follow that pattern to keep filters, exports, and widgets consistent.
- Filters expect `WidgetFilter` contracts from `src/types/visualize.ts`; keep operators aligned with `getFilterInputType` decisions in `src/lib/filterRules.ts`.
- Reuse design system components from `src/components/ui/**` (shadcn + Radix). When dealing with Select, never emit empty string values—use the sentinel approach already in `FilterPopover.tsx`.
- For visual widgets, compose via `components/visualize/WidgetRenderer.tsx`; each widget owns a config panel (`WidgetConfigPanel`) plus a render component.

## Backend & Data Access
- Use Prisma client wrappers in `src/lib/prisma.ts`; API routes often import typed include/return args (see `src/app/api/projects/route.ts`) to sync server/client types.
- Any change to schema requires `npx prisma migrate dev` and `npx prisma generate`. Keep migrations inside `prisma/migrations/**`.
- WebSocket payloads mirror `ServerEvent` definitions in `src/lib/serverEvents.ts`; extend both server and client enums together.

## Developer Workflow
- Preferred quick sanity check: `npm run check` → calls `scripts/quick-check.sh` (tsc, cache cleanup, dev server + websocket smoke test). 该脚本成功后会打印 Next.js 与 WebSocket 的 PID，退出时需要手动 `kill`。
- Local dev options: `npm run dev` (Next only), `npm run dev:ws` (WebSocket only), `npm run dev:all` (both). Use `npm run lint` before commits; formatting handled via Biome config (`biome.json`).
- Environment: copy `.env.example`, set `DATABASE_URL` plus `NEXT_PUBLIC_WS_URL`. WebSocket defaults to port 3001 (see `docs/WEBSOCKET_DEPLOYMENT.md`).
- 输出语言：默认使用中文与用户沟通，除非用户另行说明。

## Conventions & Gotchas
- Keep imports aliasing `@/` (see `tsconfig.json` paths). Absolute imports from outside `src` will break.
- TableView uses memoized column configs and virtualization; respect existing hooks (`useMemo`, `useVirtualizer`) to avoid re-render storms.
- Multi-user write flows emit optimistic updates through Zustand before server ack; ensure mutations update both `store` and broadcast events when necessary.
- Scripts in `scripts/*.sh` assume macOS with zsh; when adding new automation, follow their logging style (`=== section ===`).

Let me know if any section needs more detail or if other workflows should be documented.