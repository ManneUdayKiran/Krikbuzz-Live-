# Krikbuzz Live — Architecture

Krikbuzz Live is an npm workspaces monorepo (`apps/*`, `packages/*`) built for deterministic continuous T20 match simulation, low-latency native WebSocket delivery across horizontally scaled backend instances, grounded Groq AI capabilities, and persistent HTTP-only cookie session restoration.

---

## 1. System Architecture Diagram

```mermaid
flowchart TB
    Browser["Browser / Installable PWA (React 18 + MUI + Zustand + IndexedDB)"]
    Caddy["Caddy TLS Reverse Proxy (HTTPS / WSS)"]
    Nginx["NGINX Load Balancer (:8080, least_conn)"]

    subgraph BackendCluster["Stateless Horizontally Scaled API & WS Tier"]
        BackendA["backend-a (Express + Native ws)"]
        BackendB["backend-b (Express + Native ws)"]
    end

    Simulator["T20 Match Simulator (apps/simulator)"]
    Worker["Async Outbox & BullMQ Worker (apps/worker)"]
    Postgres[("PostgreSQL 16 (Prisma ORM + Constraints)")]
    Redis[("Redis 7 (Pub/Sub, BullMQ, Rate Limits, JTI, Metrics)")]
    Groq["Groq LLM API (Moderation, Commentary, Ask QA, Summaries)"]
    WebPush["Browser Push Services (VAPID)"]

    Browser -->|HTTPS + HTTP-only krikbuzz_rt cookie + Bearer JWT| Caddy
    Caddy --> Nginx
    Nginx -->|HTTP /api/*| BackendA
    Nginx -->|HTTP /api/*| BackendB
    Nginx -->|WS /ws?matchId=demo&since=seq| BackendA
    Nginx -->|WS /ws?matchId=demo&since=seq| BackendB

    Simulator -->|Transactional Ball + Outbox| Postgres
    Worker -->|FOR UPDATE SKIP LOCKED Claim| Postgres
    Worker -->|Publish Events| Redis
    Redis -->|Pub/Sub Fan-out| BackendA
    Redis -->|Pub/Sub Fan-out| BackendB

    BackendA -->|Read/Write + Refresh Rotation| Postgres
    BackendB -->|Read/Write + Refresh Rotation| Postgres
    BackendA -->|Chat Moderation & Grounded Ask Intent| Groq
    Worker -->|AI Commentary & 3-Highlight Summaries| Groq
    Worker -->|Wicket Alerts| WebPush
```

---

## 2. Workspace Structure

| Workspace                                              | Purpose                                                                                                                             |
| ------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------- |
| `apps/frontend` (`@krikbuzz/frontend`)                 | React + Vite + MUI SPA, Fan Match Centre, Admin Console (`/admin/*`), Workbox PWA service worker, IndexedDB offline cache           |
| `apps/backend` (`@krikbuzz/backend`)                   | Express REST APIs, native `ws` server (`/ws`), Argon2id + JWT auth, HTTP-only cookie refresh rotation, admin & moderation APIs      |
| `apps/simulator` (`@krikbuzz/simulator`)               | Standalone 2s continuous T20 match engine driver for `demo`                                                                         |
| `apps/worker` (`@krikbuzz/worker`)                     | Transactional outbox dispatchers (`50ms` ball loop, prediction scoring, chat fan-out, AI commentary, innings summaries, web push)   |
| `packages/cricket-engine` (`@krikbuzz/cricket-engine`) | Pure deterministic T20 cricket rules engine, phase probabilities, batting/bowling/partnership calculators, prediction bucket scorer |
| `packages/ai` (`@krikbuzz/ai`)                         | Groq SDK adapters, strict Zod schema validation, timeouts, circuit breakers, factual commentary/summary verifiers                   |
| `packages/database` (`@krikbuzz/database`)             | Prisma schema (`17` models), SQL migrations (`CHECK`, partial unique indexes, triggers), seed & transactional repositories          |
| `packages/shared` (`@krikbuzz/shared`)                 | Canonical constants, API contracts, Zod schemas, WebSocket event parsers                                                            |

---

## 3. Data Model

### PostgreSQL Schema Highlights (`packages/database/prisma/schema.prisma`)

- **Authentication & RBAC:** `User` (`id`, `role` [`FAN` | `ADMIN`], `isActive`, `passwordHash` Argon2id), `RefreshSession` (`tokenHash` SHA-256 unique, `familyId` for multi-device isolation & reuse detection, `absoluteExpiresAt` 7-day ceiling, `replacedById`, `revokedAt`), `AdminAuditLog` (`admin_audit_logs`).
- **Cricket Domain:** `Team`, `Player`, `Match` (`id = "demo"`, `currentSeq` monotonically increasing BigInt, `currentCycleId`, `leaderboardRevision`), `MatchCycle`, `MatchPlayer`, `Innings`, `Over` (`status`: `UPCOMING` | `IN_PROGRESS` | `COMPLETED` | `ABANDONED`, `actualBucket`), `Ball` (unique `[matchId, seq]` never resetting across innings/cycles, delivery metadata + `commentaryStatus` / `commentarySource` / `commentaryVersion`).
- **Fan Engagement & AI:** `Prediction` (unique `[userId, overId]`, points `10`/`3`/`0` + `VOID`), `MatchChatCounter`, `ChatMessage` (`chatSeq`, soft-hide `deletedAt`, `hiddenByAdminId`, `hiddenReason`, `hiddenAt`), `InningsSummary` (strictly 3 grounded highlights), `ChatModerationLog` & `AskQueryLog` (non-PII AI latency/status telemetry).
- **Notifications & Reliable Messaging:** `PushSubscription` (`endpoint` unique, `p256dh`, `auth`), `NotificationDelivery` (unique `[subscriptionId, ballId, eventType]`), `OutboxEvent` (transactional outbox indexed by event type and lease expiration).

### Redis Responsibilities

- **Pub/Sub Channels (`krikbuzz:match:<id>:events`)**: Real-time fan-out of committed `ball`, `commentary`, `chat`, `chat_hidden`, `leaderboard`, `summary`, and lifecycle events across `backend-a` & `backend-b`.
- **BullMQ Queues**: Asynchronous AI commentary (`krikbuzz-commentary`), innings summaries (`krikbuzz-innings-summary`), and Web Push alerts (`krikbuzz-wicket-notifications`).
- **Rate Limits & Ephemeral State**: Lua atomic sliding-window limiters (chat `5/10s`, Ask, auth routes), JWT `jti` revocation keys (`EX`), Ask intent/answer caches, and backend/worker instance heartbeats (`krikbuzz:admin:instance:*`).

---

## 4. Key Architectural Trade-Offs

1. **Native `ws` vs. Socket.IO:**
   - _Choice:_ Native WebSocket (`ws`) on `/ws?matchId=demo&since=<seq>`.
   - _Trade-off:_ Slightly more custom plumbing (heartbeat, backpressure bounds, monotonic gap recovery, Redis Pub/Sub bridge), in exchange for zero proprietary framing overhead and direct compatibility with standard WebSocket clients and automated 50+ client evaluators.
2. **Transactional Outbox + Separate Simulator/Worker vs. Synchronous In-Request Side Effects:**
   - _Choice:_ Cricket deliveries commit `Ball` + `OutboxEvent` (`BALL_CREATED`, `COMMENTARY_REQUESTED`, etc.) atomically in PostgreSQL; the simulator never calls Groq or WebSocket send directly.
   - _Trade-off:_ Requires running a dedicated worker process and polling `outbox_events`, in exchange for guaranteeing `<1s` live ball broadcast latency even if Groq API is slow, rate-limited, or unavailable.
3. **Deterministic Grounded Statistics vs. Unconstrained LLM Generation (Ask the Match):**
   - _Choice:_ Groq (`llama-3.3-70b-versatile`) classifies natural-language questions into 75 typed intents; PostgreSQL `REPEATABLE READ` snapshots and allowlisted pure tools compute every number, and a deterministic validator checks every digit in the output before returning `{ answer }`.
   - _Trade-off:_ Unsupported or unrecorded statistical categories are refused rather than speculated upon, preventing hallucinated player stats or invented scores.
4. **In-Memory Access JWT + Rotating HTTP-Only Refresh Cookie vs. `localStorage` JWT:**
   - _Choice:_ Short-lived `15m` JWT held only in Zustand memory, paired with a SHA-256-hashed 7-day refresh session rotated via `httpOnly`, `SameSite=Lax`, host-only `/api/auth` cookie with CSRF Origin checks and single-flight Axios refresh.
   - _Trade-off:_ Slightly higher implementation complexity (refresh rotation, 10s concurrency grace window for multi-tab bursts, `BroadcastChannel` logout sync), in exchange for XSS immunity (no tokens in browser storage) while preserving seamless reload, hard-refresh, and multi-tab persistence.
5. **Stateless Multi-Instance Backends (`least_conn`) vs. Sticky Load Balancing:**
   - _Choice:_ Any NGINX backend (`backend-a` or `backend-b`) can serve any HTTP or WS request using shared PostgreSQL + Redis state.
   - _Trade-off:_ Cross-instance presence and WebSocket metrics require lightweight Redis aggregation (`EX 20` heartbeats), in exchange for zero single point of failure when restarting either backend node.
