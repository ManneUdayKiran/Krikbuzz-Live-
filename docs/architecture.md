# System Architecture

Krikbuzz Live is structured as an npm workspaces monorepo separating client presentation, HTTP/WebSocket API gateway, continuous match simulation, asynchronous AI job processing, and shared domain/database packages.

## Architecture Diagram

```mermaid
flowchart LR
    Client["Frontend SPA (React + Vite + MUI)"] -->|HTTP /api/*| Backend["Backend API (Express + HTTP)"]
    Client -->|WS /ws?matchId=...&since=...| Backend
    Backend -->|Read / Write| Postgres[("PostgreSQL 16 (Prisma)")]
    Backend -->|Pub/Sub & Cache| Redis[("Redis 7 (ioredis)")]
    Backend -->|Enqueue Jobs| Queue["BullMQ Queues (Redis)"]
    Simulator["Cricket Simulator (Node.js)"] -->|Persist Deliveries| Postgres
    Simulator -->|Publish Ball Events| Redis
    Queue -->|Consume Jobs| Worker["AI & Push Worker (Node.js)"]
    Worker -->|Commentary / Moderation / Summary| Groq["Groq API"]
    Worker -->|Store Results & Notify| Postgres
    Worker -->|Publish Events| Redis
    Redis -->|Fan-out Events| Backend
```

## Responsibilities

### Backend (`apps/backend`)

- Serves REST API endpoints under `/api` (liveness, readiness, Module 3 authentication/RBAC endpoints, `/api/matches/:id/simulate` admin boundary, matches, predictions, leaderboard, fan chat, asynchronous commentary lookup/metrics, and grounded Ask the Match `POST /api/matches/:id/ask` + `/api/admin/ai/ask/metrics`).
- Enforces Argon2id password hashing, HS256 JWT verification, Redis token revocation (`jti`), Redis atomic auth rate limiting, and database-backed role authorization (`fan` / `admin`).
- Hosts the HTTP server and reserves upgrade handling for the native `ws` WebSocket server (Module 5).
- Enforces security headers (Helmet), CORS, JSON size limits, request ID propagation, structured Pino logging with credential redaction, and centralized error formatting.

### Frontend (`apps/frontend`)

- Mobile-first dark cricket match centre (`Krikbuzz Live — Every ball. Every moment.`) built with React, TypeScript, Material UI, TanStack React Query, Zustand, React Router, Recharts, Framer Motion, and Axios.
- Uses a persistent `MatchShell` sharing one native WebSocket connection across `/`, `/match/:matchId`, `/scorecard`, `/commentary`, `/analytics`, `/predictions`, `/leaderboard`, `/chat`, `/ask`, and `/info`.
- Connects to `/api` and `/ws` via Vite dev proxy in development and contains zero database credentials, JWT secrets, or AI provider keys.
- See [docs/frontend-architecture.md](./frontend-architecture.md), [docs/design-system.md](./design-system.md), [docs/prediction-engine.md](./prediction-engine.md), and [docs/fan-chat.md](./fan-chat.md) for full UI/UX, prediction, and fan chat details.

### Simulator (`apps/simulator`)

- Dedicated background process running `SimulationScheduler` using `@krikbuzz/cricket-engine` and transactional `executeTransactionalDelivery()` (`@krikbuzz/database`).
- Generates one delivery every 2 seconds across continuous match cycles using PostgreSQL `FOR UPDATE` locking and durable `nextDeliveryAt` scheduling to prevent multi-instance duplicate ticks.

### Worker (`apps/worker`)

- Executes the low-latency `OutboxDispatcher` (`50ms` indexed claim poll + lease recovery via PostgreSQL `FOR UPDATE SKIP LOCKED`) publishing `BALL_CREATED`, `LEADERBOARD_UPDATED`, and lifecycle events to Redis Pub/Sub (`ioredis`).
- Executes `PredictionOutboxProcessor` to transactionally score completed overs (`PREDICTION_SCORING_REQUESTED`) and void abandoned/unstarted overs (`PREDICTION_VOID_REQUESTED`), atomically incrementing `Match.leaderboardRevision` and emitting `LEADERBOARD_UPDATED`.
- Executes `ChatOutboxProcessor` via partial index `outbox_events_chat_worker_idx` to broadcast `CHAT_APPROVED` fan messages independently so chat bursts never delay `BALL_CREATED` dispatchers.
- Executes `CommentaryOutboxProcessor` (claiming `COMMENTARY_REQUESTED` events to enqueue BullMQ `krikbuzz-commentary` jobs and publishing `COMMENTARY_GENERATED` events asynchronously via `RedisRealtimeEventPublisher`), `CommentaryJobProcessor` (grounded Groq structured JSON generation outside DB transactions with factual validation & `TEMPLATE` fallback), and `CommentaryRecoveryService` (bounded sweep for stale/failed deliveries).
- Houses asynchronous BullMQ consumers for AI commentary (`CommentaryJobProcessor`), AI innings summaries (`SummaryJobProcessor`), `SummaryRecoveryService` (fallback upgrades), and Web Push wicket notifications (`WicketNotificationOutboxProcessor` + `WicketNotificationJobProcessor`), keeping slow external LLM and push provider calls isolated from request/WebSocket latency.
- See [docs/ai-commentary.md](./ai-commentary.md), [docs/ai-commentary-evaluation.md](./ai-commentary-evaluation.md), [docs/horizontal-scaling.md](./horizontal-scaling.md), [docs/innings-summary.md](./innings-summary.md), [docs/push-notifications.md](./push-notifications.md), [docs/pwa-offline.md](./pwa-offline.md), and [docs/voice-assistant.md](./voice-assistant.md) for full Path A / Path B isolation guarantees, multi-instance NGINX/Redis scaling, 3-highlight AI summary verification, Web Push, PWA offline storage, and Voice Ask architecture.

### PostgreSQL (`packages/database`)

- Primary relational store managed through Prisma ORM (`@krikbuzz/database`).
- Stores users, matches, innings, deliveries, predictions, chat messages, summaries, and push subscriptions (Module 2+).

### Redis (`ioredis`)

- Powers readiness verification in Module 1.
- Enables horizontal WebSocket event fan-out via Pub/Sub, BullMQ job queues, and chat rate-limiting state in later modules.

### WebSocket Design (Module 5 — Implemented)

- Native `ws` server (`RealtimeWebSocketRuntime`) attached directly to Node's `http.Server` on `/ws` (avoiding Socket.IO for evaluator protocol compatibility).
- Clients connect to `/ws?matchId=<id>&since=<seq>`.
- On connect, committed deliveries with `seq > since` are replayed in ascending keyset batches under a race-safe `replayHighWatermark` while queuing concurrent live events before atomically switching to `LIVE` fan-out via Redis Pub/Sub and continuous `300ms` PostgreSQL reconciliation.
- See [docs/websocket-architecture.md](./websocket-architecture.md) for complete diagrams and guarantees.
