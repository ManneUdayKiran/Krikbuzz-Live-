# Horizontal Scaling & Multi-Instance WebSocket Architecture (G1)

Krikbuzz Live supports horizontal scaling across two stateful-free backend instances behind NGINX with Redis Pub/Sub event distribution, PostgreSQL atomic coordination, and seamless client failover.

## Scaled Multi-Instance Topology

```mermaid
flowchart LR
    Clients["50+ Browsers & Evaluators"] -->|HTTP /api + WS /ws| Nginx["NGINX Reverse Proxy (:8080)"]
    Nginx -->|"least_conn / X-Instance-Id"| BackendA["Backend Instance A (:5000)"]
    Nginx -->|"least_conn / X-Instance-Id"| BackendB["Backend Instance B (:5000)"]
    BackendA -->|Read / Write| Postgres[("PostgreSQL 16 (Bounded Pool)")]
    BackendB -->|Read / Write| Postgres
    BackendA <-->|"Pub/Sub + Rate Limits + Presence + Revocation"| Redis[("Redis 7")]
    BackendB <-->|"Pub/Sub + Rate Limits + Presence + Revocation"| Redis
    Simulator["Cricket Simulator (FOR UPDATE Lock)"] -->|Transactional Commit + Outbox| Postgres
    Worker["Worker Process (Outbox + BullMQ)"] -->|Claim & Dispatch| Postgres
    Worker -->|Publish Events| Redis
```

## Multi-Instance WebSocket Pub/Sub & Replay Recovery

```mermaid
sequenceDiagram
    participant C1 as "Client (on Instance A)"
    participant C2 as "Client (on Instance B)"
    participant A as "Backend A"
    participant B as "Backend B"
    participant R as "Redis Pub/Sub"
    participant W as "Worker Outbox Dispatcher"
    participant PG as "PostgreSQL"

    W->>PG: "Claim outbox row (FOR UPDATE SKIP LOCKED)"
    W->>R: "PUBLISH krikbuzz:ws:match:demo (ball seq=101)"
    R-->>A: "Deliver message"
    R-->>B: "Deliver message"
    A-->>C1: "WS JSON { type: 'ball', seq: 101 }"
    B-->>C2: "WS JSON { type: 'ball', seq: 101 }"
```

## Backend Instance Shutdown & Client Failover

```mermaid
flowchart TD
    Stop["SIGTERM / SIGINT on Instance A"] --> Drain["Mark /api/ready -> 503 (Keep /api/health 200)"]
    Drain --> CloseWS["Close active WS sockets with 1001 Going Away"]
    CloseWS --> Cleanup["Clear Instance A presence hash key from Redis"]
    Cleanup --> Reconnect["Clients reconnect through NGINX with since=lastSeq"]
    Reconnect --> RouteB["NGINX routes handshake to healthy Instance B"]
    RouteB --> Replay["Instance B replays seq > lastSeq from PostgreSQL"]
    Replay --> Live["Continue live delivery stream via Redis Pub/Sub"]
```

## Shared vs Isolated State Boundaries

```mermaid
flowchart LR
    subgraph Shared["Shared Cross-Instance State"]
        JWT["Redis JWT Revocation (jti TTL)"]
        RL["Redis Sliding-Window Rate Limits (Auth / Chat / Ask)"]
        PS["Redis Match Room Event Bus (krikbuzz:ws:match:*)"]
        PR["Redis Process-Generation Presence Hash (expires 45s)"]
        DB["PostgreSQL Transactions & Outbox Leases"]
    end

    subgraph Local["Per-Instance Process State"]
        Sockets["Local ws WebSocket Sockets"]
        RoomMap["Local MatchRoomManager Subscriptions"]
        Dedup["Local EventRouter Monotonic Caches (seq / revision / version)"]
    end
```

## Configuration Summary

- **Docker Compose File:** `docker-compose.scaled.yml` (isolated project `krikbuzz-scaled`, distinct persistent volumes `krikbuzz_scaled_postgres_data` and `krikbuzz_scaled_redis_data`)
- **Upstream Proxy:** `infra/nginx/nginx.conf` and `infra/nginx/default.conf` (`least_conn`, HTTP/1.1 WebSocket Upgrade forwarding, `120s` read/send timeouts, non-buffering SSE/REST proxy, `X-Instance-Id` response headers preserved)
- **Migration Service:** Dedicated one-shot `migrate` service running `prisma migrate deploy` and idempotent `db:seed` before `backend-a`, `backend-b`, `simulator`, and `worker` start
- **PostgreSQL Pool Sizing:** `DATABASE_POOL_LIMIT` (default `8` in scaled backend containers via `resolveBoundedDatabaseUrl()`) prevents connection exhaustion across concurrent API, simulator, and worker processes
- **Distributed Presence:** Each backend runtime registers its process-generation presence entry (`${INSTANCE_ID}:${uuid}`) in Redis with a `45s` TTL and `15s` refresh heartbeat, removing its own field cleanly during shutdown
