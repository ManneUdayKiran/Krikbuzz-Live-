# Krikbuzz Live — Prediction Engine & Leaderboard Architecture

This document describes the architecture, concurrency guarantees, scoring rules, asynchronous outbox processing, and real-time frontend reconciliation introduced in **Module 7**.

---

## 1. Prediction Lifecycle & Window Eligibility

Predictions apply to a specific physical `Over` row belonging to an `Innings` of a `MatchCycle`. Window resolution uses persisted over/innings/cycle state via `resolvePredictionEligibility(...)` in `@krikbuzz/cricket-engine` rather than floating-point `legalBalls` arithmetic alone (so an over whose very first delivery is a `WIDE` or `NO_BALL` is immediately `IN_PROGRESS` and locked).

```mermaid
stateDiagram-v2
    [*] --> SUBMITTED: "POST /api/matches/:id/predictions (UPCOMING over)"
    SUBMITTED --> LOCKED: "First physical delivery (legal or extra) on that over"
    LOCKED --> SCORED: "Over completes 6 legal deliveries (Outbox scoring)"
    SUBMITTED --> VOID: "Innings or cycle ends before over starts"
    LOCKED --> VOID: "Over abandoned before 6 legal balls"
    SCORED --> [*]
    VOID --> [*]
```

### Eligibility Rules (One-Based Over Numbers)

- If an `IN_PROGRESS` over exists in the active `INNINGS`, the next `UPCOMING` over in that innings (`overNumber + 1`) is eligible.
- If no `IN_PROGRESS` over exists (e.g., `0.0` before ball 1 or right after an over completes at `6.0`), the earliest `UPCOMING` over in the active innings is eligible.
- If the active innings has no remaining `UPCOMING` overs (e.g., over `20` is `IN_PROGRESS` or completed), no prediction is available until the next innings or match cycle opens.

---

## 2. Concurrency & Deadlock-Free Lock Coordination

Both the simulator and user prediction submission run against PostgreSQL transactions using an identical lock acquisition order (`matches -> overs`) to prevent deadlocks:

```mermaid
flowchart LR
    P["Fan Prediction TX"] --> MS["Lock Match Row (FOR SHARE)"]
    MS --> OU1["Lock Target Over Row (FOR UPDATE)"]
    OU1 --> CHK{"Over status == UPCOMING?"}
    CHK -- "Yes" --> INS["INSERT prediction UNIQUE(user_id, over_id)"]
    CHK -- "No" --> REJ["Reject 409 OVER_LOCKED"]

    S["Simulator Delivery TX"] --> MU["Lock Match Row (FOR UPDATE)"]
    MU --> OU2["Lock Current Over Row (FOR UPDATE)"]
    OU2 --> LCK["Update SUBMITTED -> LOCKED on first ball"]
```

- Multiple fan prediction transactions can acquire `FOR SHARE` on `matches` concurrently and only serialize per `over_id` when checking/updating the target over window.
- Simulator transactions acquire `FOR UPDATE` on `matches` before `FOR UPDATE` on `overs`, matching the parent-to-child order and ensuring deterministic lock exclusion when the first delivery arrives simultaneously with a late submission.
- Database `UNIQUE(user_id, over_id)` prevents duplicate submissions per over even under concurrent identical requests (`409 PREDICTION_ALREADY_EXISTS`).

---

## 3. Scoring Matrix & Automatic Over Completion Pipeline

When a delivery completes an over (6 legal balls), the simulator transactionally writes `PREDICTION_SCORING_REQUESTED` to `outbox_events`. When an over is abandoned or an innings finishes with unstarted overs remaining, the simulator writes `PREDICTION_VOID_REQUESTED`.

```mermaid
sequenceDiagram
    participant Sim as "Simulator TX"
    participant DB as "PostgreSQL"
    participant Worker as "PredictionOutboxProcessor"
    participant Dispatcher as "OutboxDispatcher (Worker)"
    participant Redis as "Redis Pub/Sub"
    participant WS as "Backend WebSocket Server"

    Sim->>DB: "Persist Ball + Over COMPLETED + PREDICTION_SCORING_REQUESTED"
    Worker->>DB: "Claim PREDICTION_SCORING_REQUESTED (SKIP LOCKED)"
    Worker->>DB: "Bulk CASE WHEN score LOCKED/SUBMITTED -> SCORED + Match.leaderboardRevision++"
    Worker->>DB: "Enqueue LEADERBOARD_UPDATED (Top 20 + revision + match context)"
    Dispatcher->>DB: "Claim LEADERBOARD_UPDATED"
    Dispatcher->>Redis: "Publish leaderboard event"
    Redis->>WS: "Route if revision > lastLeaderboardRevision"
    WS-->>Clients: "Broadcast { type: 'leaderboard', cycle, revision, entries }"
```

### Point Rules

- **0-5 runs**: `0 <= totalRuns <= 5`
- **6-10 runs**: `6 <= totalRuns <= 10`
- **11+ runs**: `totalRuns >= 11`
- **Exact match**: `10` points
- **Adjacent bucket** (`0-5` vs `6-10`, or `6-10` vs `11+`): `3` points
- **Opposite bucket** (`0-5` vs `11+`): `0` points
- **Void predictions** (`VOID`): `null` points; excluded from scored totals, accuracy denominator, and streaks.

---

## 4. Leaderboard Scope & Monotonic Revision Ordering

- **Cycle Leaderboard (default `scope=cycle`)**: Aggregates `SCORED` predictions scoped to the active `MatchCycle` (or a caller-specified `cycle` query parameter for historical cycles).
- **All-Time Match Leaderboard (`scope=all_time`)**: Aggregates across all `MatchCycle` records for the match.
- **Tie-Break Order**:
  1. `totalPoints DESC`
  2. `exactHits DESC`
  3. `accuracyPct DESC`
  4. `scoredPredictions ASC`
  5. `earliestScoredAt ASC`
  6. `userId ASC`
- **Monotonic Revisions**: Each scored over atomically increments `matches.leaderboard_revision` in PostgreSQL. Both the backend `EventRouter` (`lastLeaderboardRevision` per match) and the frontend `useMatchStore` ignore stale out-of-order `leaderboard` frames whose `revision <= currentRevision` (for the active cycle).

```mermaid
flowchart TD
    Q["GET /api/matches/:id/leaderboard"] --> S{"Scope?"}
    S -- "cycle (default)" --> C["Filter over -> innings -> matchCycleId"]
    S -- "all_time" --> A["Filter over -> innings -> cycle.matchId"]
    C --> AGG["SQL CTE Aggregate (FILTER status = SCORED)"]
    A --> AGG
    AGG --> RNK["DENSE_RANK / ROW_NUMBER tie-break"]
    RNK --> RES["Paginated entries + caller rank if authenticated"]
```

---

## 5. Frontend Integration & Cache Reconciliation

- Guests can view live `Over Predictions` window details and the public `Leaderboard` panel (`Sign in to predict` CTA triggers `/login`).
- Authenticated fans/admins submit predictions with optimistic pending status, lock feedback when the first ball arrives, and automatic scored feedback when `leaderboard` events or cycle changes arrive.
- `MatchShell` clears `['predictions', 'me']` cached queries on logout/user switch and invalidates prediction and leaderboard queries on WebSocket `leaderboard`, `innings_change`, `match_cycle_start`, and socket reconnect transitions.

```mermaid
flowchart LR
    WS["WS Event (ball / leaderboard / cycle)"] --> MS["useMatchStore"]
    MS --> RE{"revision > leaderboardRevision?"}
    RE -- "Yes" --> UPD["Update leaderboardEntries + leaderboardRevision"]
    UPD --> INV["Invalidate ['predictions'] & ['leaderboard'] queries"]
    AUTH["Auth token cleared / logout"] --> CLR["Remove ['predictions', 'me'] cache"]
```
