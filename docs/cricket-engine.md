# Cricket Simulation Engine & Match Architecture

## 1. Cricket Engine Architecture

Module 4 separates pure cricket rules from database persistence and scheduling:

- **`@krikbuzz/cricket-engine` (`packages/cricket-engine`):** Pure, deterministic TypeScript domain engine with zero dependencies on Prisma, Express, Redis, HTTP, Groq, or browsers.
- **`@krikbuzz/database` (`packages/database/src/services/simulation.service.ts`):** Shared transactional persistence layer (`executeTransactionalDelivery`) and canonical `toBallEventPayload` mapper used by both the background simulator and the admin manual simulation endpoint.
- **`@krikbuzz/simulator` (`apps/simulator`):** Standalone continuous process that recovers `simulationEnabled` matches and runs a self-scheduling deadline loop every `SIMULATION_INTERVAL_MS` (`2000ms` default).
- **`@krikbuzz/backend` (`apps/backend/src/modules/matches`):** Exposes public match, replay, scorecard, over, and innings endpoints plus the admin-protected `POST /api/matches/:id/simulate` endpoint.

---

## 2–3. Delivery Generation Algorithm & Probability Distributions

`generateDeliveryOutcome(state, rng)` uses cumulative weighted sampling (`sampleWeighted`) with injectable PRNG (`createSeededRng` in tests, `Math.random` in live simulation).

| Outcome          | Powerplay (Overs 1–6) | Middle (Overs 7–15) | Death (Overs 16–20) |
| ---------------- | --------------------: | ------------------: | ------------------: |
| `DOT`            |                    29 |                  28 |                  18 |
| `SINGLE`         |                    28 |                  36 |                  24 |
| `DOUBLE`         |                    10 |                  13 |                  10 |
| `TRIPLE`         |                     2 |                   2 |                   2 |
| `FOUR`           |                    16 |                  10 |                  18 |
| `SIX`            |                     7 |                   4 |                  16 |
| `WICKET`         |                     4 |                   3 |                   7 |
| `WIDE`           |                     2 |                   2 |                   2 |
| `NO_BALL`        |                     1 |                   1 |                   2 |
| `BYE_OR_LEG_BYE` |                     1 |                   1 |                   1 |

Contextual adjustments boost boundary/wicket aggressiveness when second-innings required run rate exceeds 11, and fold conventional wicket weight into boundaries during active free hits.

---

## 4. Match Phase Detection

`getMatchPhase(completedLegalBalls)`:

- `0..35` legal balls → `POWERPLAY` (Overs 1–6)
- `36..89` legal balls → `MIDDLE` (Overs 7–15)
- `90..119` legal balls → `DEATH` (Overs 16–20)

---

## 5–10. Delivery, Extras, Free-Hit, and Strike Rotation Rules

- **Legal deliveries:** Increment physical deliveries, innings/over `legalBalls`, score, stats, and rotate strike on odd `completedRunningRuns` (boundaries pass `completedRunningRuns = 0`). Six legal balls complete an over and swap ends.
- **Wides:** `wideRuns >= 1`, `isLegal = false`, `legalBallNumber = null`. Do not increment batter balls faced; automatic 1-run penalty never rotates strike, while additional running runs rotate normally.
- **No-balls:** `noBallRuns = 1` + optional bat runs or byes/leg-byes, `isLegal = false`, charges runs to bowler, sets `freeHitPending = true`. Conventional dismissals are disallowed; run-outs remain allowed.
- **Byes & Leg-byes:** Added to team total and excluded from batter runs and bowler runs conceded.
- **Free hits:** Persisted on `Innings.freeHitPending` and `Ball.isFreeHit`. Survives wides, subsequent no-balls, and process restarts; consumed by the next legal delivery; cleared on innings completion; suppresses conventional dismissals while allowing run-outs.

---

## 11. Wicket Handling

Supports `BOWLED`, `CAUGHT`, `LBW`, `RUN_OUT`, `STUMPED`, and `HIT_WICKET`:

- Conventional wickets dismiss the striker and credit the bowler; `CAUGHT` leaves the surviving batter at their original end before any end-of-over swap.
- `RUN_OUT` supports `striker` or `nonStriker` ends, does not credit the bowler, applies completed running runs first, and replaces the dismissed slot with the next playing XI batter.
- On the 10th wicket, innings terminates immediately with `strikerId = null`, `nonStrikerId = null`, `currentBowlerId = null`.

---

## 12. Bowling Allocation

`selectNextBowler()` selects eligible `BOWLER` / `ALL_ROUNDER` players from the bowling XI with phase affinity (fast in Powerplay/Death, spin/all-rounders in Middle), enforcing:

- No bowler bowls consecutive completed overs.
- No bowler exceeds 4 overs per T20 innings.
- Mathematical feasibility lookahead (`isBowlerSelectionFeasible`) guarantees remaining overs never deadlock due to quota exhaustion.

---

## 13–16. Over, Innings, Match Cycle & Target Chasing

- **Overs:** Pre-created (`1..20`) as `UPCOMING`; first delivery (even wide/no-ball) locks prediction window (`IN_PROGRESS`); 6th legal ball sets `COMPLETED` + `actualBucket` (`0-5`, `6-10`, `11+`); incomplete final overs when an innings ends become `ABANDONED`.
- **Innings:** End at 10 wickets, 120 legal balls, or target reached. Innings 1 completion atomically activates Innings 2 with `target = innings1Runs + 1`, swapped teams, opening batters, opening bowler, and `freeHitPending = false`.
- **Chase & Result:** Target reached terminates immediately (keeping full winning boundary/extra runs). Outcomes persist `WIN` (by runs or wickets) or `TIE` (no Super Over), then immediately create `cycleNumber + 1` with alternating first-batting team while preserving all history and `Match.currentSeq`.

---

## 17–19. Scorecard Statistics & Partnerships

- `overs = floor(legalBalls / 6) + "." + (legalBalls % 6)` (never floating-point).
- Current run rate (`(runs * 6) / legalBalls`), required run rate (`(remainingRuns * 6) / remainingBalls`), batter strike rate, bowler economy, maidens, extras, fall of wickets, and partnerships are computed consistently from stored `Ball` history (`computeBattingStats`, `computeBowlingStats`, `computePartnerships`, `buildInningsScorecard`).

---

## 20–25. Transactions, Sequence Allocation, Multi-Instance & Outbox

- `executeTransactionalDelivery` locks `matches` (`FOR UPDATE`) and `overs` (`FOR UPDATE`), checks `next_delivery_at <= NOW()` for scheduled ticks, runs `applyDelivery`, atomically increments `matches.current_seq`, inserts `Ball`, updates `Over`/`Innings`/`MatchCycle`, creates `OutboxEvent`s (`BALL_CREATED`, `COMMENTARY_REQUESTED`, `OVER_COMPLETED`, `OVER_ABANDONED`, `PREDICTION_SCORING_REQUESTED`, `INNINGS_COMPLETED`, `SUMMARY_REQUESTED`, `MATCH_COMPLETED`, `MATCH_STARTED`, `WICKET_NOTIFICATION_REQUESTED`) with deterministic idempotency keys, and updates `next_delivery_at`.
- Unprocessed `OutboxEvent` rows remain `PENDING` until Module 5/9 dispatches them to Redis Pub/Sub and BullMQ.
- `SimulationScheduler` uses self-scheduling `setTimeout` deadlines (no overlapping ticks, no burst catch-up) and graceful `SIGINT`/`SIGTERM` shutdown.

---

## 26–27. REST API Endpoints & Testing Commands

- `GET /api/matches` — Public match summaries
- `GET /api/matches/:id` — Consistent live match snapshot
- `GET /api/matches/:id/balls?since=<seq>` — Streaming keyset cursor replay
- `GET /api/matches/:id/scorecard` — Detailed batting, bowling, extras, partnership, FoW
- `GET /api/matches/:id/overs` — Over-level stats and buckets
- `GET /api/matches/:id/innings` — Innings-level stats
- `POST /api/matches/:id/simulate` — Admin-only manual delivery trigger

Commands:

- `npm run dev:simulator` (Windows 11 / Linux)
- `npm run test` (unit + rules + transitions + accelerated simulation)
- `npm run test:simulation` (120 full T20 cycles)
- `npm run test:db` (PostgreSQL + contract integration tests)

---

## 28. Known Cricket-Rule Simplifications

- Weighted delivery outcome probabilities are simulation heuristics rather than player-specific career ratings.
- Super Overs are omitted in continuous demo mode (`TIE` starts the next cycle directly).
- `caught` dismissals preserve original batter ends; `run out` uses explicit `dismissedEnd` and `completedRunningRuns`.
- Retired hurt / concussion substitutes and DLS rain adjustments are out of scope for the automated T20 simulator.
