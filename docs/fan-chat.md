# Krikbuzz Live — Real-Time Fan Chat Architecture

This document covers the architecture, APIs, independent sequence persistence, sliding-window rate limiting, WebSocket publication/recovery, presence tracking, replies, and privacy boundaries introduced in **Module 8**.

---

## 1. Chat Submission Lifecycle

Every fan chat submission passes authentication, payload/target validation, idempotency check, atomic Redis sliding-window rate limiting, local + Groq AI moderation, and atomic PostgreSQL persistence before any WebSocket broadcast occurs.

```mermaid
flowchart TD
    REQ["POST /api/matches/:id/chat (Bearer JWT)"] --> AUTH["JWT Authenticate + Role Check"]
    AUTH --> VAL["Zod Schema + Match + Reply Target Check"]
    VAL --> IDEM{"clientMessageId already committed?"}
    IDEM -- "Yes (same payload)" --> RET["Return committed 201 Message"]
    IDEM -- "No" --> RL["Redis Lua Sliding Window (5 / 10000ms)"]
    RL -- "Exceeded" --> R429["HTTP 429 + Retry-After"]
    RL -- "Redis down" --> R503A["HTTP 503 CHAT_SERVICE_UNAVAILABLE"]
    RL -- "Allowed" --> MOD["Local Moderation -> Groq Structured Moderation"]
    MOD -- "Blocked" --> R422["HTTP 422 MESSAGE_BLOCKED (Not Persisted)"]
    MOD -- "Provider down" --> R503B["HTTP 503 MODERATION_UNAVAILABLE"]
    MOD -- "Approved (SAFE)" --> TX["PG TX: match_chat_counters++ -> INSERT chat_messages + CHAT_APPROVED outbox"]
    TX --> R201["HTTP 201 Committed Message"]
```

---

## 2. Database Persistence & Independent `chatSeq`

- Chat messages are persisted in `chat_messages` with a strictly monotonic per-match integer cursor `chat_seq`.
- Sequences are allocated inside the message transaction via `match_chat_counters` (`INSERT ... ON CONFLICT DO UPDATE SET last_chat_seq = last_chat_seq + 1`), completely decoupled from `matches.current_seq` and cricket simulator row locks.
- Approved messages also write an idempotent `CHAT_APPROVED` outbox event (`chat:<messageId>:approved`) inside the same database transaction with `seq = NULL`.
- Rejected/abusive text is NEVER persisted as a `ChatMessage` record.

---

## 3. Atomic Redis Sliding-Window Rate Limiting

- Global per-user Redis Sorted Set key: `krikbuzz:chat:rate:<userId>` (prevents bypassing the limit across tabs, backend instances, or matches).
- Executed inside a single atomic Redis Lua script reading server `TIME` (`nowMs`), pruning scores `<= nowMs - 10000`, checking `ZCARD >= 5`, and on acceptance inserting a unique `randomUUID()` member with score `nowMs` and `PEXPIRE 10000`.
- Rejected requests NEVER insert members or extend the window TTL and compute `Retry-After` from the oldest retained entry.

---

## 4. Chat Publication, Outbox Isolation & Reconnect Recovery

A dedicated worker processor (`ChatOutboxProcessor`) claims only `CHAT_APPROVED` outbox events via partial index `outbox_events_chat_worker_idx`, leaving `OutboxDispatcher`'s `BALL_CREATED` batches uncontended even during heavy chat bursts.

```mermaid
sequenceDiagram
    participant DB as "PostgreSQL (chat_messages + outbox)"
    participant ChatWorker as "ChatOutboxProcessor"
    participant Redis as "Redis Pub/Sub"
    participant Router as "MatchEventCoordinator (WS)"
    participant Client as "Frontend useChatStore"

    ChatWorker->>DB: "Claim CHAT_APPROVED (SKIP LOCKED)"
    ChatWorker->>Redis: "Publish { type: 'chat', matchId, message }"
    Redis->>Router: "Deliver to match subscribers"
    Router->>Router: "Suppress duplicate message.id"
    Router-->>Client: "WS chat event"
    Client->>Client: "Deduplicate by message.id & sort by chatSeq"
    Note over Client: "On WS reconnect -> GET /api/matches/:id/chat?since=latestChatSeq"
```

---

## 5. History Pagination, Replies, Presence & UI

- **History API (`GET /api/matches/:id/chat`)**: Keyset pagination (`before=<chatSeq>`, `since=<chatSeq>`, `limit` 1..100 default 50) returning only approved non-deleted messages in chronological display order without exposing user email addresses or moderation prompts.
- **Replies**: Optional `replyToId` validated to be an approved visible message in the same match; renders a non-recursive quoted summary or `"Original message unavailable."` if later removed.
- **Presence**: `PresenceService` aggregates real active WebSocket sessions across backend instances using expiring Redis hash leases (`PRESENCE_TTL_SECONDS`) and throttled `presence` broadcasts on connection open/close (never on ping heartbeats).
- **Privacy & Security**: Plain-text React rendering prevents stored XSS; only trimmed text and normalization metadata are sent to Groq (zero user IDs, emails, or tokens).
