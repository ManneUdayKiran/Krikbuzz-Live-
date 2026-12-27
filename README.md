# Krikbuzz Live

Krikbuzz Live is a production-oriented, mobile-first real-time cricket match centre featuring a continuous T20 simulator, native WebSocket broadcasting with sequence replay across horizontally scaled backends, over-based fan predictions, moderated live chat, grounded Groq AI features, and an operations admin dashboard.

---

## Feature Status

| Area                                           | Status      | Notes                                                                                                                                                                  |
| ---------------------------------------------- | ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Live Scoreboard & T20 Simulator (`demo`)       | Implemented | Continuous 2s deliveries, legal/wide/no-ball/bye/leg-bye/free-hit rules, automatic innings & cycle rollovers                                                           |
| Native WebSocket & Reconnection Replay         | Implemented | `/ws?matchId=demo&since=<seq>` with ascending catch-up replay and 50+ concurrent client fan-out `<1s`                                                                  |
| Horizontal Scaling (`backend-a` + `backend-b`) | Implemented | NGINX `least_conn` proxy, Redis Pub/Sub event bus, PostgreSQL transactional outbox, graceful failover                                                                  |
| Authentication, RBAC & Persistent Sessions     | Implemented | Argon2id passwords, `15m` in-memory JWTs, rotating 7-day HTTP-only `krikbuzz_rt` cookies (`refresh_sessions`), CSRF Origin checks, cross-tab `BroadcastChannel` logout |
| Over Predictions & Live Leaderboard            | Implemented | `0-5`, `6-10`, `11+` prediction locking on over start, idempotent `10`/`3`/`0` scoring & incomplete-over voiding                                                       |
| Real-Time Fan Chat & AI Moderation             | Implemented | Redis sliding-window `5/10s` rate limiting (`429`), local + Groq moderation (`422`), admin soft-hide + real-time WS removal                                            |
| Grounded AI Ball Commentary                    | Implemented | Asynchronous BullMQ `krikbuzz-commentary` worker with factual validation & deterministic template fallback                                                             |
| Grounded "Ask the Match" & Voice Assistant     | Implemented | 75 allowlisted intents computed strictly from PostgreSQL `REPEATABLE READ` snapshots + SpeechRecognition/TTS                                                           |
| AI Innings Summaries                           | Implemented | BullMQ `krikbuzz-innings-summary` producing exactly 3 verified factual highlights at innings end                                                                       |
| Wicket Push Alerts & Offline PWA               | Implemented | VAPID Web Push alerts (`notification_deliveries`) + Workbox `injectManifest` offline scorecard (`IndexedDB`)                                                           |
| Complete Admin Console (`/admin/*`)            | Implemented | Overview KPIs, Match & Manual Simulate, User Suspend/Reactivate, Chat Moderation, Predictions, Multi-Instance WS Metrics, AI Monitoring, Push & Audit Logs             |

---

## Architecture & Trade-Offs

See [ARCHITECTURE.md](./ARCHITECTURE.md) for the full system diagram, PostgreSQL/Redis data model, and engineering trade-offs. Detailed specifications live in [docs/api-contract.md](./docs/api-contract.md), [docs/admin-dashboard.md](./docs/admin-dashboard.md), and [docs/implementation-progress.md](./docs/implementation-progress.md).

---

## Prerequisites & Local Setup

- **Node.js:** v22 LTS (`>=22.0.0`)
- **npm:** v10+ (`>=10.0.0`)
- **Docker Desktop / Docker Engine** with Docker Compose (PostgreSQL 16 & Redis 7)

### Quick Start (Windows PowerShell)

```powershell
Copy-Item .env.example .env
# Edit .env to set a 32+ byte JWT_SECRET (and optional GROQ_API_KEY / ADMIN_* vars)
npm install
npm run docker:up
npm run db:deploy
npm run db:seed
npm run dev
```

Or launch everything with two terminals on Windows:

```powershell
# Terminal 1 — starts Docker Postgres & Redis, runs migrations/seed, starts backend + simulator + worker:
npm run backend

# Terminal 2 — starts React frontend on http://localhost:5173:
npm run frontend
```

### Environment Variables (`.env.example`)

Copy [`.env.example`](./.env.example) to `.env` (never commit `.env` or secret keys):

- **Database & Redis:** `DATABASE_URL`, `TEST_DATABASE_URL`, `REDIS_URL`, `DATABASE_POOL_LIMIT`
- **Authentication & Persistent Cookies:**
  - `JWT_SECRET` (required 32+ byte secret) & `JWT_EXPIRES_IN=15m`
  - `REFRESH_TOKEN_TTL_DAYS=7`, `COOKIE_SECURE` (`true` in production HTTPS, `false` in local HTTP dev), `COOKIE_SAME_SITE=lax`
  - `FRONTEND_URL` (e.g., `http://localhost:5173` locally or `https://kirkbuzz.duckdns.org` in production) & optional `TRUSTED_ORIGINS`
  - `TRUST_PROXY` (`0` locally, `1` behind NGINX/Caddy)
- **Admin Provisioning (never hardcoded):** `ADMIN_NAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` (used exclusively by `npm run db:seed:admin`)
- **Groq AI:** `GROQ_API_KEY`, `GROQ_COMMENTARY_MODEL`, `GROQ_MODERATION_MODEL`, `GROQ_QA_MODEL`
- **Web Push (optional):** `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (generate locally via `npm run push:generate-keys`)

---

## Test Logins & Provisioning

No default credentials are hardcoded in the repository or database seed:

- **Fan Account (`FAN` role):** Register any test user at `/signup` (or `POST /api/auth/signup`) using an 8+ character password in local/demo mode (`AUTH_PASSWORD_MIN_LENGTH=8`) or 15+ characters in strict mode (`AUTH_PASSWORD_MIN_LENGTH=15`).
- **Administrator Account (`ADMIN` role):** Configure `ADMIN_NAME`, `ADMIN_EMAIL`, and `ADMIN_PASSWORD` inside your local `.env` and run:
  ```bash
  npm run db:seed:admin
  ```
  Then sign in at `/login` — administrators are routed to `/admin` automatically and stay signed in across refreshes.

---

## Required API Endpoints & WebSocket Contract

- `GET /api/health` — Returns `200 {"status":"ok"}`
- `GET /api/ready` — Returns `200` when PostgreSQL & Redis are reachable (`503` while draining or degraded)
- `POST /api/auth/signup`, `POST /api/auth/login`, `POST /api/auth/refresh`, `GET /api/auth/me`, `POST /api/auth/logout`
- `GET /api/matches`, `GET /api/matches/:id`, `GET /api/matches/:id/balls?since=<seq>`, `GET /api/matches/:id/scorecard`, `GET /api/matches/:id/overs`, `GET /api/matches/:id/innings`, `POST /api/matches/:id/simulate` (Admin)
- `POST /api/matches/:id/predictions` & `GET /api/matches/:id/leaderboard`
- `POST /api/matches/:id/chat` & `GET /api/matches/:id/chat`
- `GET /api/matches/:id/commentary` & `GET /api/matches/:id/summary` / `GET /api/matches/:id/summaries`
- `POST /api/matches/:id/ask` (`{ "question": "..." }` -> `{ "answer": "..." }`)
- `GET /api/notifications/public-key`, `POST /api/notifications/subscribe`, `GET /api/notifications/status`, `DELETE /api/notifications/subscriptions/:id`, `POST /api/notifications/test`
- `GET /api/admin/*`, `PATCH /api/admin/users/:id/status`, `PATCH /api/admin/chat/messages/:id/hide`
- `WebSocket /ws?matchId=demo&since=<seq>` — Standard native WebSocket streaming `{ "type": "ball", "seq": <int>, ... }`

---

## Scaled Production Deployment (`docker-compose.scaled.yml`)

```bash
# Runs Postgres, Redis, one-shot Prisma migration, backend-a, backend-b, simulator, worker, and NGINX (:8080):
npm run scale:build
npm run scale:up
npm run scale:status
```

---

## Testing & Verification Commands

| Command                                                                               | Scope                                                                     |
| ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| `npm test`                                                                            | Build workspace packages & run Vitest (`backend-and-shared` + `frontend`) |
| `npm run test:auth`                                                                   | Run backend authentication unit, cookie, CSRF & rotation tests            |
| `npm run test:auth:integration`                                                       | Run PostgreSQL + Redis auth & refresh-session integration tests           |
| `npm run test:db`                                                                     | Run PostgreSQL database invariant integration tests (`TEST_DATABASE_URL`) |
| `npm run test:ws` / `test:predictions` / `test:chat` / `test:commentary` / `test:ask` | Run module-specific verification suites                                   |
| `npx playwright test -c tests/e2e/playwright.auth.config.ts`                          | Browser E2E auth persistence check across reload & multi-tab              |
| `npm run typecheck` / `npm run lint` / `npm run format:check` / `npm run build`       | Full strict TypeScript, ESLint, Prettier, and Vite/PWA builds             |

---

## AI Usage Log

### Runtime AI Models in Krikbuzz Live

| Feature                 | Default Groq Model        | Grounding & Fallback Design                                                                                                                                                                                                          |
| ----------------------- | ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Ball-by-Ball Commentary | `llama-3.1-8b-instant`    | BullMQ async worker grounded strictly on committed `Ball` row attributes (`shotType`, runs, wicket, players); validated against hallucinated players/runs; falls back deterministically to factual templates                         |
| Fan Chat Moderation     | `llama-3.1-8b-instant`    | Pre-checked with fast local abuse rules before Groq structured JSON moderation; blocked content returns `422 MESSAGE_BLOCKED` and provider outages fail closed (`503`)                                                               |
| Ask the Match Q&A       | `llama-3.3-70b-versatile` | LLM performs structured classification into 75 allowlisted intents (`ALLOWLISTED_TOOL_REGISTRY`); statistics are calculated deterministically from PostgreSQL `REPEATABLE READ` snapshots and verified numerically before responding |
| Innings Summary         | `llama-3.1-8b-instant`    | Produces strictly 3 verified numerical highlights upon innings completion using committed scorecard facts; template fallback guarantees completion                                                                                   |

### AI-Assisted Engineering Workflow Log

- Designed and implemented modularly across 13 structured milestones + authentication session persistence using AI coding assistance (Gemini/Antigravity agentic workflow):
  - **Code & Schema Architecture:** Generated Prisma schemas, additive forward migrations (`20261227120000_module13_admin_dashboard`, `20261227130000_module14_refresh_sessions`), repositories, Express services/controllers, React MUI dashboard pages, and Vitest/Playwright test suites, with every module verified via strict `tsc --noEmit`, ESLint, Prettier, Vite production builds, and Supertest/Vitest/Playwright assertions.
  - **Security & Secret Hygiene:** Zero production keys, `.env` values, or SSH `.pem` keys were committed to Git history; all LLM outputs in the application runtime are constrained behind Zod schemas, database transactions, and numerical verification guardrails.
