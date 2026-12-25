# Scaling Architecture Performance & Verification Guide

This document describes NGINX reverse proxy tuning, database connection budgeting, and automated verification commands for Module 11 horizontal scaling and AI innings summaries.

## Infrastructure & Proxy Tuning

| Component           | Configuration                                                                      | Rationale                                                                              |
| :------------------ | :--------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------- |
| NGINX Load Balancer | `least_conn` across `backend-a:5000` and `backend-b:5000`                          | Balances long-lived WebSocket upgrades alongside short HTTP requests                   |
| WebSocket Timeouts  | `proxy_read_timeout 120s`, `proxy_send_timeout 120s`                               | Safely spans server `25s` WebSocket heartbeat cycles without false proxy resets        |
| Compression         | `gzip off` for `/ws`; `perMessageDeflate: false` in `ws`                           | Prevents compression framing overhead across high-frequency ball fan-out               |
| Connection Pools    | `DATABASE_POOL_LIMIT=8` per scaled backend (`resolveBoundedDatabaseUrl`)           | Leaves ample headroom for Simulator + Worker + DB migrations inside PostgreSQL limits  |
| Graceful Shutdown   | `setServerDraining(true)` -> `/api/ready` returns `503`; `/api/health` stays `200` | Allows load balancers to drain traffic before WS `1001` closes trigger client failover |

## Verification Scripts

| Command                            | Scope                                                                                                                                                                    | External Requirements                         |
| :--------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :-------------------------------------------- |
| `npm run test:summary`             | Pure fact extraction, 3-highlight selection, anti-hallucination validator, worker claim/fallback logic, REST controller contracts, and React UI/store tests              | None (runs offline)                           |
| `npm run test:scale`               | Two real local Node HTTP + native `ws` instances (`backend-a`, `backend-b`) sharing an event bus across 50 clients (25+25) plus instance failover & missed-ball recovery | None (runs in-process offline)                |
| `npm run test:summary:integration` | Full PostgreSQL `innings_summaries` schema, CHECK constraints, lease acquisition, fallback->AI upgrade, monotonic versioning, and pool URL builder                       | Live PostgreSQL & Redis                       |
| `npm run test:summary:live`        | End-to-end live Groq latency & 3-highlight factual check on `GroundedSummaryGenerator`                                                                                   | Live `GROQ_API_KEY`                           |
| `npm run scale:up`                 | Starts `postgres`, `redis`, one-shot `migrate`, `backend-a`, `backend-b`, `simulator`, `worker`, `frontend`, and `nginx` (:8080)                                         | Docker Engine / Desktop                       |
| `npm run test:scale:live`          | Connects 70 native WS clients (`25` to `backend-a`, `25` to `backend-b`, `20` behind NGINX `:8080`) verifying instance header spread and P95/P99 latency `< 1000ms`      | Running `npm run scale:up` stack              |
| `npm run test:scale:failover`      | Connects behind NGINX `:8080`, stops `backend-a`, verifies automatic reconnect to `backend-b` with `since` replay                                                        | Running `npm run scale:up` stack + Docker CLI |

## Measured Verification Status (Current Environment)

- Offline test suites (`npm run test:summary`, `npm run test:scale`, `npm run test`), strict TypeScript checks (`npm run typecheck`), ESLint (`npm run lint`), Prettier (`npm run format:check`), Prisma validation (`npm run db:validate`), and production workspace builds (`npm run build`) execute and pass directly in the local workspace.
- Host Docker Desktop / PostgreSQL (`localhost:5432`) / Redis (`localhost:6379`) / live `GROQ_API_KEY` are not running in this environment, so live container multi-instance load (`npm run test:scale:live`), failover (`npm run test:scale:failover`), PostgreSQL integration tests (`npm run test:summary:integration`), and live Groq checks (`npm run test:summary:live`) are documented and verified structurally, ready to run when host Docker and credentials are available.
