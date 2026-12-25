# Krikbuzz Live — Asynchronous AI Cricket Commentary Architecture

This document explains the asynchronous BullMQ AI commentary pipeline, immutable delivery fact extraction, factual grounding & hallucination validation, circuit-breaker recovery, historical backfill, and real-time WebSocket/frontend updates introduced in **Module 9**.

---

## 1. Path A vs Path B: Non-Blocking Execution Architecture

Cricket scoring and delivery broadcasting (**Path A**) never await AI generation (**Path B**):

```mermaid
flowchart LR
    SIM["Simulator TX (Path A)"] --> DB["PG: Ball (PENDING) + BALL_CREATED + COMMENTARY_REQUESTED"]
    DB --> RT["OutboxDispatcher -> Redis -> /ws Ball Frame"]
    DB --> CREQ["CommentaryOutboxProcessor (COMMENTARY_REQUESTED)"]
    CREQ --> BULL["BullMQ Queue: krikbuzz-commentary"]
    BULL --> WORK["CommentaryJobProcessor (Path B)"]
    WORK --> GROQ["Groq LLM (Outside DB TX)"]
    GROQ --> VAL["validateAndRenderCommentary"]
    VAL --> PGUP["PG TX: UPDATE Ball + COMMENTARY_GENERATED Outbox"]
    PGUP --> CGEN["CommentaryGeneratedOutboxProcessor -> Redis -> /ws Commentary Update"]
```

---

## 2. BullMQ Processing Lifecycle & Ownership Safety

- Queue name: `krikbuzz-commentary`, using colon-free deterministic job IDs (`commentary-<ballId>` or `commentary-<ballId>-v<revision>`).
- Dedicated `ioredis` connections for BullMQ producer and worker (`maxRetriesPerRequest: null`, `enableReadyCheck: false`), concurrency `4`, `attempts: 3`, exponential backoff (`1000ms` base).
- Worker loads immutable delivery state via `loadAuthoritativeBallForCommentary()`, acquires a bounded conditional lease (`acquireBallCommentaryClaim`), runs Groq completely outside PostgreSQL transactions, and atomically writes `COMPLETED` (`AI`) + `COMMENTARY_GENERATED` outbox event (`commentary:<ballId>:version:<rev>`).

```mermaid
stateDiagram-v2
    [*] --> PENDING: "Ball committed"
    PENDING --> PROCESSING: "acquireBallCommentaryClaim(claimToken)"
    PROCESSING --> COMPLETED: "Validated AI (source=AI, version++)"
    PROCESSING --> FAILED: "Transient failure with retries remaining"
    FAILED --> PROCESSING: "BullMQ retry / recovery sweep"
    PROCESSING --> FALLBACK: "Exhausted / OPEN circuit (source=TEMPLATE)"
    FALLBACK --> COMPLETED: "Later recovery upgrades to AI (version++)"
    COMPLETED --> [*]
```

---

## 3. Authoritative Facts, Grounded Prompt, Validator & Fallback

- **Authoritative Fact Extraction** (`buildCommentaryFacts`): Reads only that delivery's historical striker, non-striker, bowler, fielder, run breakdown, extras, wicket type, shot metadata, and `inningsRunsAfter`/`inningsWicketsAfter` snapshot.
- **Validation & Fallback**:

```mermaid
flowchart TD
    AI["Groq JSON Response"] --> ZOD["Zod Strict Schema + Line/Length/XSS Check"]
    ZOD --> PH["Placeholder Whitelist & Null-Fact Check"]
    PH --> FACT["Factual Grounding Rules (Runs, Names, Wicket, Extras, Shots)"]
    FACT -- "Pass" --> SAVE["Save COMPLETED (source=AI)"]
    FACT -- "Fail & Retry Budget > 0" --> RETRY["1 Bounded Corrective Prompt Retry"]
    RETRY -- "Fail" --> FB["generateFallbackCommentary (source=TEMPLATE, status=FALLBACK)"]
```

- **Known Validation Boundaries**: Heuristic regex/dictionary checks enforce player identities, numerical/extra/wicket consistency, and absence of unverified shot/speed/crowd claims; subtle figurative phrasing outside pattern rules remains a known inherent limitation of unreviewed LLM generation.

---

## 4. Circuit Breaker, Capacity Budget & Reconnection Recovery

```mermaid
stateDiagram-v2
    [*] --> CLOSED
    CLOSED --> OPEN: "consecutiveProviderFailures >= threshold (default 5)"
    OPEN --> HALF_OPEN: "cooldownMs elapsed (default 30s)"
    HALF_OPEN --> CLOSED: "Probe request succeeds"
    HALF_OPEN --> OPEN: "Probe fails"
```

- Commentary capacity uses a dedicated `ProviderCapacityService` isolated from fan chat moderation so commentary provider issues never impact moderation.
- On WS reconnection or window focus, `useCommentaryRecovery` fetches updated revisions via `GET /api/matches/:id/commentary?fromSeq=<min>&toSeq=<max>` and merges strictly newer versions without moving the cricket cursor or forcing scroll jumps.

```mermaid
sequenceDiagram
    participant C as "Frontend Client"
    participant WS as "/ws Live Stream"
    participant API as "GET /api/matches/:id/commentary"

    C->>WS: "Reconnect ?since=121"
    WS-->>C: "Missed balls seq > 121"
    C->>API: "Fetch updates for visible PENDING/FALLBACK seqs"
    API-->>C: "{ commentaries: [{ seq, version, text, source, status }] }"
    C->>C: "Apply only if version > currentVersion"
```
