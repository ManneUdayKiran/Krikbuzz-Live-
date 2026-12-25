# Development Guide

## Monorepo Layout

- `apps/frontend`: React + Vite + MUI client application
- `apps/backend`: Express HTTP server (and future `ws` gateway)
- `apps/simulator`: Ball-by-ball cricket simulator process
- `apps/worker`: BullMQ background AI and notification worker
- `packages/shared`: Shared constants, TypeScript types, and Zod schemas
- `packages/database`: Prisma schema and database client singleton

## Workspace Dependency Rules

- `@krikbuzz/shared` has no server-only dependencies and can be imported safely by all apps.
- `@krikbuzz/database` must only be imported by server-side workspaces (`backend`, `simulator`, `worker`), never by `frontend`.
- Always run `npm run build:packages` (automatically executed by `npm run dev`, `npm run typecheck`, `npm run test`, and `npm run build`) after modifying `packages/shared` or `packages/database`.

## Environment Loading

All Node.js workspaces locate and load the root `.env` file automatically without duplicating `.env` files across `apps/*`. Values already present in the OS process environment take precedence over `.env`.

## Cross-Platform Scripts

All root `package.json` scripts avoid POSIX-only shell utilities so they run identically on Windows 11 PowerShell/CMD and Linux/macOS shells.
