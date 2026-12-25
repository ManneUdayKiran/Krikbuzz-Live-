# Krikbuzz Live — Prediction & Leaderboard Testing Guide

This guide documents the test suites, commands, and environment requirements for verifying **Module 7** (Prediction Engine, Concurrency-Safe Locking, Scoring, Voiding, Leaderboard Aggregation, WebSocket Updates, and Frontend UI).

---

## 1. Test Pyramid & Coverage Scope

| Layer                                    | Suite / File                                                                                                                                                | Environment Required                  | What Is Verified                                                                                                                                                                                                                                                                |
| :--------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------ | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Pure Domain Unit**                     | [prediction-domain.test.ts](file:///c:/Users/udayk/OneDrive/Desktop/case_study/packages/cricket-engine/src/predictions/__tests__/prediction-domain.test.ts) | Node.js / Vitest                      | Bucket classification (`0-5`, `6-10`, `11+`), scoring matrix (`10`, `3`, `0`), over eligibility across `UPCOMING`/`IN_PROGRESS`/`WIDE` start/20th over/`INNINGS`/`COMPLETED`, personal stats & streak ordering.                                                                 |
| **Backend Contract**                     | [predictions.test.ts](file:///c:/Users/udayk/OneDrive/Desktop/case_study/tests/contract/predictions.test.ts)                                                | Node.js / Supertest                   | Auth boundary (`401`), Zod body/field validation (`400`, rejects `userId`/`points`/`status`), `409 OVER_LOCKED` & `409 PREDICTION_ALREADY_EXISTS`, public `GET /leaderboard`, `400` invalid pagination.                                                                         |
| **WebSocket Revision**                   | [leaderboard-realtime.test.ts](file:///c:/Users/udayk/OneDrive/Desktop/case_study/tests/websocket/leaderboard-realtime.test.ts)                             | Node.js / In-process WS               | `LEADERBOARD_UPDATED` outbox serialization, `EventRouter` monotonic `revision` guard dropping stale/duplicate updates, fan-out delivery to live WS subscribers.                                                                                                                 |
| **Frontend UI**                          | [Predictions.test.tsx](file:///c:/Users/udayk/OneDrive/Desktop/case_study/apps/frontend/src/test/Predictions.test.tsx)                                      | Node.js / jsdom / RTL                 | Guest CTA rendering, bucket radio selection (`0-5`, `6-10`, `11+`), submit call, locked-window state, scored result feedback (`+10` / `+3`), leaderboard podium, `"You"` highlight, and out-of-top rank card.                                                                   |
| **PostgreSQL Integration & Concurrency** | [predictions.integration.test.ts](file:///c:/Users/udayk/OneDrive/Desktop/case_study/packages/database/tests/predictions.integration.test.ts)               | PostgreSQL (`DATABASE_URL`)           | Concurrent duplicate `POST` submissions (`1` succeeds, `N-1` `409`), race between `submit` and simulator first-ball lock (no deadlocks), idempotent double scoring (`leaderboard_revision` increments once), voiding unstarted/abandoned overs, tie-break leaderboard accuracy. |
| **Load / Latency Benchmark**             | [predictions-load-test.ts](file:///c:/Users/udayk/OneDrive/Desktop/case_study/tests/load/predictions-load-test.ts)                                          | PostgreSQL + Redis + Backend + Worker | Concurrent multi-user prediction submissions across an over boundary + over completion scoring + leaderboard broadcast latency measurement.                                                                                                                                     |

---

## 2. Commands

Run unit, contract, WebSocket, and frontend UI suites offline without PostgreSQL or Redis:

```bash
npm run test:predictions
```

Run individual workspace suites:

```bash
npx vitest run packages/cricket-engine/src/predictions/__tests__/prediction-domain.test.ts
npx vitest run tests/contract/predictions.test.ts
npx vitest run tests/websocket/leaderboard-realtime.test.ts
npx vitest run --project frontend apps/frontend/src/test/Predictions.test.tsx
```

Run PostgreSQL concurrency & integration tests (requires running PostgreSQL with migrations applied):

```bash
npm run docker:up
npm run db:migrate:deploy
npm run test:predictions:integration
```

Run end-to-end load & concurrency benchmark against a running full stack (`backend` + `worker` + PostgreSQL + Redis):

```bash
npm run test:predictions:load
```

---

## 3. Regression & Quality Gates

Before committing or shipping Module 7 changes, verify all cross-workspace gates pass:

```bash
npm run db:validate
npm run db:generate
npm run typecheck
npm run lint
npm run format:check
npm run test
npm run test:predictions
npm run test:ws
npm run test:auth
npm run test:simulation
npm run build
```
