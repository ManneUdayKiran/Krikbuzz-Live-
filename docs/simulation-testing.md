# Simulation Engine Testing & Verification

## Architecture & Lifecycle Diagrams

### 1. Delivery Processing Flow

```mermaid
flowchart LR
    State["Load MatchState (DB / Memory)"] --> Gen["generateDeliveryOutcome(state, rng)"]
    Gen --> Val["validateDeliveryOutcome"]
    Val --> Apply["applyDelivery(previousState, delivery)"]
    Apply --> Seq["Atomic Match.currentSeq + 1"]
    Seq --> Persist["Persist Ball, Over, Innings, Outbox"]
```

### 2. Match State Transitions

```mermaid
stateDiagram-v2
    [*] --> Innings1_LIVE
    Innings1_LIVE --> Innings2_LIVE: 10 wickets OR 120 legal balls
    Innings2_LIVE --> Cycle_COMPLETED: Target reached OR 10 wickets OR 120 legal balls
    Cycle_COMPLETED --> Next_Cycle_Innings1_LIVE: Immediate cycle rollover (seq preserved)
```

### 3. Transactional Persistence

```mermaid
sequenceDiagram
    participant Sched as Simulator / Admin API
    participant DB as PostgreSQL
    participant Engine as @krikbuzz/cricket-engine

    Sched->>DB: BEGIN + SELECT matches FOR UPDATE
    DB-->>Sched: Match row + DB NOW()
    alt Scheduled tick not due
        Sched-->>DB: COMMIT (skip)
    else Due or manual
        Sched->>DB: Lock Over + load XI/Innings
        Sched->>Engine: applyDelivery(state, outcome)
        Engine-->>Sched: DeliveryResult + Events
        Sched->>DB: UPDATE current_seq + INSERT Ball + UPDATE Over/Innings + INSERT Outbox
        Sched-->>DB: COMMIT
    end
```

### 4. Continuous Match Looping

```mermaid
flowchart LR
    C1["Cycle 1 (seq 1..N)"] -->|Match Completed| Roll["Create Cycle 2 + Swap First Batting + 40 Overs"]
    Roll --> C2["Cycle 2 (seq N+1..M)"]
    C2 -->|Match Completed| C3["Cycle 3 (seq M+1...)"]
```

---

## Test Strategy & Coverage

1. **Deterministic Cricket Rules (`packages/cricket-engine/src/engine/__tests__/cricket-rules.test.ts`):** 54 rule checks covering legal balls, strike rotation, wides, no-balls, byes/leg-byes, free hits, wickets, bowler quota feasibility, and scorecard calculations.
2. **Match Transitions (`packages/cricket-engine/src/engine/__tests__/match-transitions.test.ts`):** 20 deterministic checks covering 120-ball / 10-wicket innings completion, target chasing, winning extras/boundaries, abandoned partial overs, tie results, and cycle transitions.
3. **Accelerated Simulation (`packages/cricket-engine/src/engine/__tests__/accelerated-simulation.test.ts`):** Run via `npm run test:simulation`; executes **120 full T20 match cycles** (>10,000 deliveries) with seeded PRNG and checks every cricket invariant on every delivery.
4. **PostgreSQL Integration & API Contract Tests (`packages/database/tests/simulation.integration.test.ts`, `tests/contract/matches.integration.test.ts`):** Atomic transactions, sequence rollback injection, multi-instance `nextDeliveryAt` locking, restart recovery, replay cursors, scorecard/overs/innings, and admin simulation RBAC.

---

## Execution Status on This Host

- **Unit, Rules, Transitions & Accelerated Simulation (`npm run test` & `npm run test:simulation`):** Executed and passing.
- **PostgreSQL Integration, API Contract Integration, Real-Time 30-Delivery Cadence, Crash Restart & Multi-Instance Live Runs:** Implemented, **blocked from live runtime execution** on this host because Docker Desktop is stopped and no local PostgreSQL/Redis server is running (`localhost:5432` and `localhost:6379` closed). Run `npm run docker:up`, `npm run db:deploy`, `npm run db:seed`, `npm run test:db`, and `npm run dev:simulator` to record live cadence metrics on a host with Docker running.
