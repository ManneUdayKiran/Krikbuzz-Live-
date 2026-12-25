# Krikbuzz Live — AI Commentary Evaluation & Methodology

---

## 1. Evaluation Dataset & Methodology

- Curated synthetic fixture suite ([evaluate-commentary.live.ts](file:///c:/Users/udayk/OneDrive/Desktop/case_study/apps/worker/src/scripts/evaluate-commentary.live.ts)) containing **30 deliveries**:
  - 5 dot balls
  - 5 singles, doubles, and triples
  - 5 boundary deliveries (fours and sixes, with and without shot metadata)
  - 5 wicket dismissals (`BOWLED`, `CAUGHT`, `LBW`, `RUN_OUT`, `STUMPED`)
  - 5 extras & compound deliveries (`WIDE`, `NO_BALL + 4`, `FREE_HIT + 6`, `LEG_BYE`, `BYE`)
  - 5 edge/compound deliveries (4 running runs without boundary, `RUN_OUT` with run & null fielder, `HIT_WICKET`, 5 wides, `NO_BALL + 2 byes`)
- Automated unit/contract verification ([commentary.test.ts](file:///c:/Users/udayk/OneDrive/Desktop/case_study/packages/ai/src/commentary/__tests__/commentary.test.ts), [commentary-worker.test.ts](file:///c:/Users/udayk/OneDrive/Desktop/case_study/tests/commentary/commentary-worker.test.ts), [commentary-realtime.test.ts](file:///c:/Users/udayk/OneDrive/Desktop/case_study/tests/websocket/commentary-realtime.test.ts), [Commentary.test.tsx](file:///c:/Users/udayk/OneDrive/Desktop/case_study/apps/frontend/src/test/Commentary.test.tsx)) runs deterministically with controlled synthetic provider doubles.
- Live Groq evaluation (`npm run test:commentary:live`) requires `GROQ_API_KEY` and is reported separately from mocked tests.

---

## 2. Commands

```bash
npm run test:commentary
npm run test:commentary:integration
npm run test:commentary:live
npm run test:commentary:load
npm run commentary:backfill -- --matchId=demo --limit=100 --dry-run
```

---

## 3. Quota, Cost & Non-Blocking Delivery Notes

- Default demo cadence is `1 delivery / 2s` (`30 req/min`, `1,800 req/hr`, `43,200 req/day`).
- Optional server budget caps (`COMMENTARY_REQUESTS_PER_MINUTE`, `COMMENTARY_DAILY_REQUEST_BUDGET`) reserve headroom for Module 8 chat moderation (`5 msg / 10s` per user) and gracefully shift excess deliveries to factual `TEMPLATE` (`FALLBACK`) until capacity resumes.
- Simulator scoring and WebSocket `BALL_CREATED` broadcasting remain strictly decoupled and unblocked under all AI latency or provider-outage scenarios.
