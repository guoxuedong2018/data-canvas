# Contributing to DataCanvas

Thank you for your interest in contributing to **DataCanvas**!

## Local Setup

1. Fork and clone the repository:
   ```bash
   git clone https://github.com/guoxuedong2018/data-canvas.git
   cd data-canvas
   npm install
   ```
2. Copy `.env.example` to `.env`, configure `DATABASE_URL` (PostgreSQL 16+) and a random `JWT_SECRET`.
3. Initialize the database and start development servers:
   ```bash
   npx prisma migrate deploy
   npx prisma generate
   npm run dev:all
   ```

## Architecture & Coding Rules

- All mutations to `CellData` must go through the single write core under `src/lib/operations/**`.
- Field type definitions live in the registry at `src/entities/field-types/**`.
- Frontend realtime subscriptions go through `src/lib/realtimeClient.ts` and `src/hooks/useProjectRealtimeSync.ts` (avoid direct `new WebSocket` or `setInterval` in UI components).
- Schema changes require Prisma migrations (`prisma/migrations/**`); do not use `prisma db push`.

## Quality Gates Before Opening a PR

Run the fast verification suite locally before pushing:

```bash
npm run check
```

For changes affecting production builds, routes, visual layout, or API contracts, also run:

```bash
npm run gates
```

## Pull Request Process

1. Branch off `main` (`feat/...`, `fix/...`, `docs/...`, `chore/...`).
2. Keep PRs focused and include tests for behavior changes.
3. Read and accept the [Contributor License Agreement (CLA)](./CLA.md), fill out the Pull Request template, and make sure all CI checks pass.
