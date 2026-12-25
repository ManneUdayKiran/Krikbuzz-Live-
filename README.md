# Krikbuzz Live

Krikbuzz Live is a production-oriented, mobile-first real-time cricket match centre with AI-powered commentary, over-based predictions, live leaderboards, moderated fan chat, and grounded match Q&A.

## Planned Features

- Live cricket scoreboard with ball-by-ball simulation (delivery every 2 seconds)
- Native WebSocket (`ws`) broadcasting with reconnection and missed-ball recovery (`since=<seq>`)
- User authentication (JWT + Argon2) with `fan` and `admin` roles
- Over-based run predictions (`0-5`, `6-10`, `11+`) and live leaderboard
- Rate-limited real-time fan chat with AI-powered content moderation
- AI-generated ball commentary, grounded match Q&A, and innings summaries via Groq
- Redis pub/sub horizontal scaling and BullMQ background processing
- Offline PWA support, Web Push wicket notifications, and voice-based Q&A

## Technology Stack

- **Frontend:** React, Vite, TypeScript, Material UI, Emotion, Zustand, TanStack React Query, React Router, Axios, Recharts, Framer Motion, Lucide React
- **Backend:** Node.js, TypeScript, Express.js, Native WebSocket (`ws`), PostgreSQL, Prisma ORM, Redis (`ioredis`), BullMQ, Zod, JWT, Argon2, Pino, Helmet, CORS
- **AI:** Groq SDK (`groq-sdk`) with configurable model environment variables
- **Testing & Quality:** Vitest, Supertest, React Testing Library, Playwright, ESLint, Prettier
- **Infrastructure:** npm workspaces, Docker Compose, PostgreSQL 16, Redis 7, GitHub Actions

## Current Implementation Status

**Module 4 — Cricket Simulation Engine, Live Score Management & Match REST APIs (Implemented)**

Implemented across Modules 1–4:

- npm workspaces monorepo (`apps/frontend`, `apps/backend`, `apps/simulator`, `apps/worker`, `packages/shared`, `packages/cricket-engine`, `packages/database`)
- Complete PostgreSQL + Prisma schema (14 models, 18 enums), composite foreign keys, `CHECK` constraints, partial/functional unique indexes, triggers, and Module 4 simulation state migration
- Pure deterministic `@krikbuzz/cricket-engine` (weighted phase generation, legal/wide/no-ball/bye/leg-bye/free-hit rules, strike rotation, wicket handling, feasible T20 bowler selection, innings/match transitions, and batting/bowling/partnership statistics)
- Transactional simulation service (`executeTransactionalDelivery`), continuous multi-instance-safe simulator scheduler (`npm run dev:simulator`), and Match REST APIs (`/api/matches`, `/api/matches/:id`, `/api/matches/:id/balls`, `/scorecard`, `/overs`, `/innings`, `/simulate`)
- Complete Module 3 authentication & RBAC system and React frontend foundation

See [docs/implementation-progress.md](./docs/implementation-progress.md), [docs/cricket-engine.md](./docs/cricket-engine.md), and [docs/simulation-testing.md](./docs/simulation-testing.md) for details.

## Prerequisites

- **Node.js:** v22 LTS (`>=22.0.0`)
- **npm:** v10+ (`>=10.0.0`)
- **Docker Desktop / Docker Engine** with Docker Compose (for local PostgreSQL and Redis)

## Setup Instructions

### Windows 11 (PowerShell)

```powershell
git clone <repository-url>
cd case_study
Copy-Item .env.example .env
npm install
npm run docker:up
npm run dev
```

### Linux / macOS

```bash
git clone <repository-url>
cd case_study
cp .env.example .env
npm install
npm run docker:up
npm run dev
```

## Environment Variable Setup

Copy `.env.example` to `.env` at the repository root.

- `DATABASE_URL` and `REDIS_URL` are preconfigured for the local `docker-compose.yml` stack.
- `JWT_SECRET`, `GROQ_API_KEY`, and `VAPID_*` keys can remain blank during Module 1 local development.
- Frontend public variables (`VITE_API_BASE_URL=/api`, `VITE_WS_PATH=/ws`) must never contain secrets.

## Docker Setup

Start PostgreSQL and Redis in the background:

```bash
npm run docker:up
```

View container logs:

```bash
npm run docker:logs
```

Stop containers without removing persistent database/Redis volumes:

```bash
npm run docker:down
```

## Development Commands

| Command                 | Description                                                                           |
| ----------------------- | ------------------------------------------------------------------------------------- |
| `npm run dev`           | Build shared packages and start frontend, backend, simulator, and worker concurrently |
| `npm run dev:frontend`  | Start only the Vite frontend (`http://localhost:5173`)                                |
| `npm run dev:backend`   | Start only the Express backend (`http://localhost:5000`)                              |
| `npm run dev:simulator` | Start only the simulator process                                                      |
| `npm run dev:worker`    | Start only the background worker process                                              |

## Testing & Quality Commands

| Command                                | Description                                                                |
| -------------------------------------- | -------------------------------------------------------------------------- |
| `npm run test`                         | Build shared packages and execute Vitest unit/contract/component tests     |
| `npm run test:ws`                      | Execute WebSocket protocol, replay-race, outbox, & resilience tests        |
| `npm run test:ws:load`                 | Run live 50-client WebSocket load & latency test against running stack     |
| `npm run test:ws:reconnect`            | Run live 50-client reconnect & sequence-recovery test                      |
| `npm run test:ws:multi`                | Run 2-instance (`25+25` clients) WebSocket scaling & failover test         |
| `npm run test:predictions`             | Execute prediction domain, contract, WS revision, & frontend UI tests      |
| `npm run test:predictions:integration` | Execute PostgreSQL prediction locking, scoring, & voiding tests            |
| `npm run test:predictions:concurrency` | Execute concurrent prediction lock & duplicate-race DB tests               |
| `npm run test:predictions:load`        | Execute multi-user live prediction & leaderboard benchmark against stack   |
| `npm run test:chat`                    | Execute Module 8 moderation unit, chat contract, & WS chat tests           |
| `npm run test:moderation`              | Execute local & structured AI moderation provider unit tests               |
| `npm run test:moderation:live`         | Evaluate curated multilingual dataset against live Groq (`GROQ_API_KEY`)   |
| `npm run test:chat:integration`        | Execute PostgreSQL chat sequence, reply, & idempotency tests               |
| `npm run test:chat:rate-limit`         | Execute Redis Lua sliding-window concurrency integration tests             |
| `npm run test:chat:load`               | Execute 50-client live chat + ball latency load benchmark                  |
| `npm run test:commentary`              | Execute Module 9 commentary groundedness, validator, worker, & WS tests    |
| `npm run test:commentary:integration`  | Execute PostgreSQL commentary claim, fallback, & outbox DB tests           |
| `npm run test:commentary:live`         | Evaluate Module 9 commentary generation against live Groq (`GROQ_API_KEY`) |
| `npm run test:commentary:load`         | Execute 50-client live delivery + asynchronous commentary load benchmark   |
| `npm run commentary:backfill`          | Bounded CLI backfill for `PENDING`/`FALLBACK`/`FAILED` ball commentaries   |
| `npm run test:ask`                     | Execute Module 10 Ask intent, entity, tools, guardrail, & REST API tests   |
| `npm run test:ask:entities`            | Execute player, team, scope, & follow-up resolution unit tests             |
| `npm run test:ask:tools`               | Execute deterministic statistical tool & cricket math tests                |
| `npm run test:ask:grounding`           | Execute refusal, prompt-injection, & numerical guardrail unit tests        |
| `npm run test:ask:integration`         | Execute PostgreSQL Ask snapshot isolation integration tests                |
| `npm run test:ask:live`                | Evaluate grounded Ask Q&A accuracy against live Groq (`GROQ_API_KEY`)      |
| `npm run test:ask:load`                | Execute concurrent Ask + live WS ball delivery load benchmark              |
| `npm run test:simulation`              | Execute accelerated 120-cycle T20 cricket simulation tests                 |
| `npm run test:auth`                    | Execute backend authentication unit tests                                  |
| `npm run test:auth:integration`        | Execute backend auth PostgreSQL + Redis integration tests                  |
| `npm run test:db`                      | Execute PostgreSQL integration tests (requires `TEST_DATABASE_URL`)        |
| `npm run test:watch`                   | Run Vitest in watch mode                                                   |
| `npm run db:validate`                  | Validate the Prisma schema                                                 |
| `npm run db:format`                    | Format the Prisma schema                                                   |
| `npm run db:generate`                  | Generate Prisma Client                                                     |
| `npm run db:migrate`                   | Create/apply development Prisma migrations                                 |
| `npm run db:deploy`                    | Apply committed migrations (CI / test / production)                        |
| `npm run db:status`                    | Check Prisma migration status                                              |
| `npm run db:seed`                      | Run idempotent development database seed                                   |
| `npm run db:seed:admin`                | Explicitly provision an administrator user from `ADMIN_*` env vars         |
| `npm run db:studio`                    | Open Prisma Studio                                                         |
| `npm run typecheck`                    | Typecheck all workspaces with strict TypeScript                            |
| `npm run lint`                         | Run ESLint across the repository                                           |
| `npm run lint:fix`                     | Auto-fix ESLint issues                                                     |
| `npm run format`                       | Format files with Prettier                                                 |
| `npm run format:check`                 | Verify Prettier formatting                                                 |

## Production Build Commands

```bash
npm run build
```

Builds `@krikbuzz/shared`, `@krikbuzz/database`, `@krikbuzz/backend`, `@krikbuzz/simulator`, `@krikbuzz/worker`, and `@krikbuzz/frontend` in dependency order.

## Current API Endpoints

- `GET /api/health` — Returns HTTP `200` with `{"status":"ok"}`
- `GET /api/ready` — Returns HTTP `200` when PostgreSQL and Redis are reachable, or HTTP `503` otherwise
- `GET /api/matches` / `GET /api/matches/:id` / `GET /api/matches/:id/balls?since=<seq>` — Match snapshots & sequence-based replay
- `POST /api/matches/:id/predictions` & `GET /api/matches/:id/leaderboard` — Over-based prediction submission, personal history/stats, and live cycle/all-time leaderboard
- `POST /api/matches/:id/chat` & `GET /api/matches/:id/chat` — AI-moderated live fan chat with Redis sliding-window rate limiting and keyset history/recovery
- `WebSocket /ws?matchId=<id>&since=<seq>` — Native WebSocket live delivery stream & historical replay
- `GET /api/matches/:id/commentary?fromSeq=<n>&toSeq=<m>` — Sequence-ranged asynchronous AI/fallback commentary recovery
- `POST /api/matches/:id/ask` — Grounded Ask the Match AI natural-language cricket Q&A (`?includeEvidence=true` optional)
- `GET /api/admin/ai/commentary/metrics`, `GET /api/admin/ai/ask/metrics`, `GET /api/admin/ai/summary/metrics`, & `GET /api/admin/push/metrics` — Admin-only AI commentary, Ask Q&A, Innings Summary, and Web Push metrics
- `GET /api/matches/:id/summary` & `GET /api/matches/:id/summaries` — Completed innings AI/fallback recaps with strictly three verified highlights
- `GET /api/notifications/public-key`, `POST /api/notifications/subscribe`, `GET /api/notifications/status`, `DELETE /api/notifications/subscriptions/:id`, & `POST /api/notifications/test` — VAPID Web Push wicket alert subscriptions
- `GET /api/admin/realtime/metrics` — Admin-only realtime WebSocket & coordinator observability metrics (`X-Instance-Id` included across backend responses)

See [docs/api-contract.md](./docs/api-contract.md), [docs/websocket-architecture.md](./docs/websocket-architecture.md), [docs/realtime-performance.md](./docs/realtime-performance.md), [docs/horizontal-scaling.md](./docs/horizontal-scaling.md), [docs/scaling-performance.md](./docs/scaling-performance.md), [docs/innings-summary.md](./docs/innings-summary.md), [docs/push-notifications.md](./docs/push-notifications.md), [docs/pwa-offline.md](./docs/pwa-offline.md), [docs/voice-assistant.md](./voice-assistant.md), [docs/bonus-testing.md](./docs/bonus-testing.md), [docs/frontend-architecture.md](./docs/frontend-architecture.md), [docs/design-system.md](./docs/design-system.md), [docs/prediction-engine.md](./docs/prediction-engine.md), [docs/prediction-testing.md](./docs/prediction-testing.md), [docs/fan-chat.md](./docs/fan-chat.md), [docs/ai-moderation.md](./docs/ai-moderation.md), [docs/chat-testing.md](./docs/chat-testing.md), [docs/ai-commentary.md](./docs/ai-commentary.md), [docs/ai-commentary-evaluation.md](./docs/ai-commentary-evaluation.md), [docs/ask-the-match.md](./docs/ask-the-match.md), and [docs/ask-evaluation.md](./docs/ask-evaluation.md) for details.

### Bonus Features Setup (Module 12)

```powershell
# Generate VAPID keys cleanly into git-ignored .env.vapid.local (or pass --write-env):
npm run push:generate-keys

# Run automated bonus verification suites:
npm run test:bonus
npm run test:pwa:offline
```

### Scaled Multi-Instance Execution (Module 11)

```powershell
# Build & launch NGINX (:8080) + 2 Backend instances + Postgres + Redis + Simulator + Worker + Frontend:
npm run scale:build
npm run scale:up
npm run scale:status

# Verify horizontal WS fan-out & automated container failover:
npm run test:scale:live
npm run test:scale:failover
```

### Windows 11 Live Real-Time Startup (Two Commands)

```powershell
# Ensure Docker Desktop is running and .env has a 32+ byte JWT_SECRET (plus optional GROQ_API_KEY)

# Terminal 1 — starts Postgres & Redis via Docker, applies migrations, seeds match, and runs backend + simulator + worker:
npm run backend

# Terminal 2 — starts React Vite frontend on http://localhost:5173:
npm run frontend
```

## Troubleshooting

- **Backend shows `Backend unavailable` in the frontend:** Verify the backend is running on port `5000` (`npm run dev:backend`) and Vite proxy is serving `/api` on `http://localhost:5173`.
- **`GET /api/ready` returns `503`:** Ensure Docker Desktop is running and execute `npm run docker:up`, then check `npm run docker:logs`.
- **Workspace import errors after pulling changes:** Run `npm run build:packages` to regenerate `@krikbuzz/shared` and Prisma client artifacts.
