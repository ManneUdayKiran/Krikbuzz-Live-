# WebSocket & Realtime Fan-Out Architecture

Krikbuzz Live implements a native RFC 6455 WebSocket transport (`ws`) backed by PostgreSQL transactional persistence, an atomic outbox dispatcher (`apps/worker`), Redis Pub/Sub (`ioredis`), per-match ordered sequence coordination, and race-safe historical replay.

## Native WebSocket Handshake & Query Contract

- **Endpoint**: `/ws` on the existing backend HTTP server (default port `5000`, proxied in Vite dev at `/ws`).
- **Required Query Parameter**: `matchId` (non-empty string referencing an existing match).
- **Optional Query Parameter**: `since` (defaults to `0`; must be a single non-negative safe integer `0 .. Number.MAX_SAFE_INTEGER`).
- **Upgrade Rejection Codes**:
  - `400 Bad Request`: missing/invalid/duplicate `matchId`, negative/decimal/scientific/nonnumeric/duplicate `since`.
  - `403 Forbidden`: disallowed browser `Origin` (non-browser clients omitting `Origin` are permitted).
  - `404 Not Found`: unsupported path or unknown `matchId`.
  - `409 Conflict`: impossible future cursor `since > Match.currentSeq` so clients refresh their authoritative snapshot first.

## 1. Complete Delivery Lifecycle

```mermaid
sequenceDiagram
    participant Sim as Simulator / Admin API
    participant PG as PostgreSQL (Tx + Outbox)
    participant Wk as Worker OutboxDispatcher
    participant Red as Redis Pub/Sub
    participant BE as Backend Coordinator
    participant WS as 50+ Native WS Clients

    Sim->>PG: COMMIT Ball(seq=121) + OutboxEvent(BALL_CREATED)
    Wk->>PG: Claim due batch (FOR UPDATE SKIP LOCKED + Lease)
    Wk->>Red: PUBLISH krikbuzz:match:demo:events
    Wk->>PG: UPDATE outbox_events SET status='PUBLISHED' (locked_by check)
    Red-->>BE: pmessage (single shared pattern sub)
    BE->>BE: Order check (seq == contiguous + 1) & serialize once
    BE-->>WS: Send JSON text frame {"type":"ball","seq":121,...}
```

## 2. Reconnection & Race-Free Replay Algorithm

1. Validate `matchId`, `since <= currentSeq`, and `Origin` during HTTP upgrade.
2. Register `ClientConnection` in `REPLAYING` state BEFORE reading `replayHighWatermark`. Any live event arriving during/after watermark lookup is queued into `client.pendingLiveEvents`.
3. Read authoritative `Match.currentSeq` (`replayHighWatermark`).
4. Stream missed deliveries `since < seq <= replayHighWatermark` via bounded ascending keyset batches (`WS_REPLAY_BATCH_SIZE`, default `100`), pausing briefly if `socket.bufferedAmount > WS_MAX_BUFFERED_BYTES`.
5. Drain `pendingLiveEvents`: sort ascending, discard `seq <= lastEnqueuedSeq`, fill any gap between `replayHighWatermark` and the earliest buffered event from PostgreSQL, then atomically flip `replayState = 'LIVE'` inside a synchronous JavaScript turn when the queue is empty.

```mermaid
flowchart TD
    A["Client Upgrade Validated"] --> B["Register Client in REPLAYING State"]
    B --> C["Read replayHighWatermark = Match.currentSeq"]
    C --> D["Keyset Replay Batches (seq > since AND seq <= watermark)"]
    D -->|"New live ball arrives"| E["Append to pendingLiveEvents"]
    D -->|"Replay reaches watermark"| F{"pendingLiveEvents empty?"}
    F -->|No| G["Sort, Dedupe, Recover Gap & Flush"]
    G --> F
    F -->|Yes| H["Atomic Switch REPLAYING -> LIVE"]
```

## 3. Multiple Backend Instances

```mermaid
flowchart LR
    DB[(PostgreSQL)] -->|FOR UPDATE SKIP LOCKED| Worker[Worker OutboxDispatcher]
    Worker -->|PUBLISH| Redis[(Redis Pub/Sub)]
    Redis -->|pmessage| BE1[Backend Instance A :5000]
    Redis -->|pmessage| BE2[Backend Instance B :5001]
    BE1 --> C1[25 WS Clients]
    BE2 --> C2[25 WS Clients]
    BE1 -.->|300ms Reconciliation| DB
    BE2 -.->|300ms Reconciliation| DB
```

- Zero sticky sessions required: clients disconnecting from Instance A with `lastProcessedSeq` reconnect cleanly to Instance B with `/ws?matchId=demo&since=<seq>`.

## 4. Outbox Failure Recovery & Database Reconciliation

```mermaid
stateDiagram-v2
    [*] --> PENDING: Commit inside Simulation Tx
    PENDING --> PROCESSING: Claim batch (locked_by + locked_at)
    PROCESSING --> PUBLISHED: Redis PUBLISH ok (locked_by matches)
    PROCESSING --> FAILED: Redis PUBLISH error -> available_at backoff
    PROCESSING --> PROCESSING: Lease expired (> OUTBOX_LEASE_MS) -> Reclaim
    FAILED --> PROCESSING: available_at <= NOW() retry
```

- `OutboxDispatcher` never holds PostgreSQL locks open during Redis `PUBLISH` network calls.
- Only realtime event types (`BALL_CREATED`, `OVER_COMPLETED`, `OVER_ABANDONED`, `INNINGS_COMPLETED`, `MATCH_COMPLETED`, `MATCH_STARTED`) are consumed here; future AI/scoring/push events remain untouched for their dedicated processors.
- Even if a Redis message is lost or Redis is temporarily offline, `MatchEventCoordinator` runs a single-flight batched `Match.currentSeq` reconciliation sweep per active match every `300ms` (`WS_RECONCILIATION_INTERVAL_MS`).

## 5. Client-Side Sequence Processing

```mermaid
flowchart TD
    M["Inbound WS JSON Message"] --> T{"type === 'ball'?"}
    T -->|No| NB["Apply commentary/lifecycle independently"]
    T -->|Yes| Cmp{"Compare seq vs lastProcessedSeq"}
    Cmp -->|"seq <= lastProcessedSeq"| Ign["Ignore duplicate"]
    Cmp -->|"seq == lastProcessedSeq + 1"| Apply["Apply atomically & drain contiguous buffer"]
    Cmp -->|"seq > lastProcessedSeq + 1"| Gap["Buffer event + GET /api/matches/:id/balls?since=last"]
```

## Heartbeat & Slow Client Backpressure

- Protocol `PING` frames run every `25000ms` (`WS_HEARTBEAT_INTERVAL_MS`); sockets missing a prior `PONG` are terminated and pruned from empty match rooms.
- Live fan-out serializes each `BallEvent` JSON once per match room. Sockets exceeding `WS_MAX_BUFFERED_BYTES` (`1 MiB`) are closed with retryable code `1013` so healthy clients never stall and slow consumers reconnect from their last applied `seq`.
- Admin metrics are exposed at `GET /api/admin/realtime/metrics`.

## Known Limitations

- Realtime outbox dispatch uses indexed `50ms` polling (`OUTBOX_POLL_INTERVAL_MS=50`) with partial indexes rather than PostgreSQL `LISTEN/NOTIFY` (`pg` is not an additional runtime dependency), trading ~0–50ms average claim delay for simpler connection resilience.
- Live load verification against real PostgreSQL and Redis containers remains blocked on this workstation while Docker Desktop is unavailable.
