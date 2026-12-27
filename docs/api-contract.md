# API Contract

This document defines the external evaluation contract for **Krikbuzz Live** and tracks the implementation status of every endpoint.

## Implemented Endpoints (Modules 1, 3, 4 & 5)

### `GET /api/health`

- **Status:** Implemented (Module 1)
- **Response (`200 OK`):** `{"status":"ok"}`

### `GET /api/ready`

- **Status:** Implemented (Module 1)
- **Response (`200 OK` / `503 Service Unavailable`):** PostgreSQL and Redis connectivity status.

### `POST /api/auth/signup`

- **Status:** Implemented (Module 3)
- **Body:** `{ "name": "...", "email": "...", "password": "..." }`
- **Response (`201 Created`):** `{ "token": "<jwt>", "user": { "id", "name", "email", "role": "fan", "createdAt" } }`

### `POST /api/auth/login`

- **Status:** Implemented (Module 3)
- **Body:** `{ "email": "...", "password": "..." }`
- **Response (`200 OK`):** `{ "token": "<jwt>", "user": { "id", "name", "email", "role", "createdAt" } }`

### `GET /api/auth/me`

- **Status:** Implemented (Module 3)
- **Header:** `Authorization: Bearer <token>`
- **Response (`200 OK`):** `{ "user": { ... } }`

### `POST /api/auth/logout`

- **Status:** Implemented (Module 3)
- **Header:** `Authorization: Bearer <token>`
- **Response (`200 OK`):** `{ "message": "Logged out successfully" }`

### `GET /api/matches`

- **Status:** Implemented (Module 4)
- **Response (`200 OK`):** `{ "matches": [ { "id": "demo", "title": "India vs Australia", "status": "live", "format": "T20", "cycle": 1, "innings": 1, "currentSeq": 121, "teamA": { ... }, "teamB": { ... }, "score": { "runs", "wickets", "overs", "runRate" } } ] }`

### `GET /api/matches/:id`

- **Status:** Implemented (Module 4)
- **Response (`200 OK`):** Consistent live match snapshot including active teams, score, target/chase metrics, `matchPhase`, `striker`, `nonStriker`, `bowler`, `partnership`, `freeHitPending`, `currentOver`, `nextPredictionOver`, `recentBalls`, and `latestCompletedCycle`.

### `GET /api/matches/:id/balls?since=<seq>`

- **Status:** Implemented (Module 4)
- **Response (`200 OK`):** `{ "balls": [ { "type": "ball", "seq": 101, ... } ] }`
- **Errors:** `400 VALIDATION_ERROR` (negative/malformed cursor), `404 MATCH_NOT_FOUND`.

### `GET /api/matches/:id/scorecard`

- **Status:** Implemented (Module 4)
- **Query:** Optional `?cycle=<number>`
- **Response (`200 OK`):** Detailed batting, bowling, extras, partnership, and fall-of-wickets scorecard per innings.

### `GET /api/matches/:id/overs`

- **Status:** Implemented (Module 4)
- **Query:** Optional `?cycle=<number>&innings=<1|2>`
- **Response (`200 OK`):** Over-by-over totals, wickets, legal/physical counts, status, and `actualBucket`.

### `GET /api/matches/:id/innings`

- **Status:** Implemented (Module 4)
- **Query:** Optional `?cycle=<number>`
- **Response (`200 OK`):** Innings summaries, teams, score, overs, target, and completion time.

### `GET /api/matches/:id/history`

- **Status:** Implemented (Module 6; backward-compatible extension)
- **Query:** Optional `?before=<seq>&limit=30&filter=<all|boundaries|wickets|fours|sixes|extras>&cycle=<number>&innings=<1|2>`
- **Response (`200 OK`):** Keyset-paginated backwards delivery history (`{ matchId, filter, balls, nextBefore, hasMore }`).

### `GET /api/matches/:id/analytics`

- **Status:** Implemented (Module 6; backward-compatible extension)
- **Query:** Optional `?cycle=<number>`
- **Response (`200 OK`):** Aggregated per-innings Manhattan over stats, cumulative Worm progression, extras breakdown, and scoring distribution computed across all deliveries of the cycle.

### `GET /api/matches/:id/info`

- **Status:** Implemented (Module 6; backward-compatible extension)
- **Query:** Optional `?cycle=<number>`
- **Response (`200 OK`):** Verified match metadata, participating teams, Playing XI rosters (`MatchPlayer`), and recent cycle outcomes.

### `POST /api/matches/:id/simulate`

- **Status:** Implemented (Module 4; Admin only)
- **Header:** `Authorization: Bearer <admin-token>`
- **Response (`200 OK`):** `{ "ball": { "type": "ball", "matchId": "demo", "seq": 121, ... }, "score": { "runs", "wickets", "overs" } }`
- **Errors:** `401` (guest), `403` (fan), `404` (unknown match).

### `WebSocket /ws?matchId=<id>&since=<seq>`

- **Status:** Implemented (Module 5)
- **Protocol:** Native RFC 6455 WebSocket (`ws`) without authentication or subprotocol requirements.
- **Replay & Live Contract:** Replays committed deliveries where `seq > since` in strictly ascending integer `seq` order, then transitions atomically to live broadcasts. Every delivery arrives as an individual JSON text frame with `{ "type": "ball", "seq": <integer>, ... }`.
- **Upgrade Rejections:** `400` invalid query/cursor, `403` disallowed browser `Origin`, `404` unknown match, `409` future cursor (`since > Match.currentSeq`).

### `GET /api/admin/realtime/metrics`

- **Status:** Implemented (Module 5; Admin only)
- **Header:** `Authorization: Bearer <admin-token>`
- **Response (`200 OK`):** Active connections, replay/live counters, duplicate/gap recovery metrics, slow-client closures, and watermarks.

---

## Prediction & Leaderboard Endpoints (Module 7 — Implemented)

### `POST /api/matches/:id/predictions`

- **Auth:** `Authorization: Bearer <token>` required (`401 UNAUTHORIZED` for guests)
- **Body:** `{ "innings": 1, "over": 8, "bucket": "6-10" }`
  - Allowed `bucket` values: `"0-5"`, `"6-10"`, `"11+"`
  - Rejects client-supplied privileged/derived fields (`userId`, `points`, `status`, `actualBucket`, `scoredAt`) with HTTP `400`
- **Response (`201 Created`):**
  ```json
  {
    "prediction": {
      "id": "uuid",
      "matchId": "demo",
      "cycle": 1,
      "innings": 1,
      "over": 8,
      "bucket": "6-10",
      "status": "submitted",
      "points": null,
      "actualBucket": null,
      "actualRuns": null,
      "voidReason": null,
      "createdAt": "2026-12-23T10:00:00.000Z",
      "lockedAt": null,
      "scoredAt": null
    }
  }
  ```
- **Error Codes:**
  - `409 OVER_LOCKED` — target over has already started (`IN_PROGRESS` / `COMPLETED` / `ABANDONED`)
  - `409 PREDICTION_ALREADY_EXISTS` — user already predicted for this over
  - `409 PREDICTION_WINDOW_CLOSED` — innings or match cycle has no open prediction window (e.g., 20th over in progress)
  - `400 INVALID_PREDICTION_TARGET` — requested innings/over does not match the currently eligible prediction window

### `GET /api/matches/:id/predictions/available`

- **Auth:** Public (optional Bearer token; when authenticated includes `myPrediction` for the current eligible over or `lastPrediction` for personal status)
- **Response (`200 OK`):** `{ "available": true, "matchId": "demo", "cycle": 1, "innings": 1, "over": 8, "status": "upcoming", "reason": null, "myPrediction": null, "currentOver": 7, "currentOverStatus": "in_progress" }`

### `GET /api/matches/:id/predictions/me`

- **Auth:** `Authorization: Bearer <token>` required (`401`)
- **Query:** `scope=cycle|all_time` (default `cycle`), optional `cycle`, `page`, `limit`
- **Response (`200 OK`):** `{ "predictions": [...], "pagination": { "page": 1, "limit": 20, "total": 5, "totalPages": 1 } }`

### `GET /api/matches/:id/predictions/me/stats`

- **Auth:** `Authorization: Bearer <token>` required (`401`)
- **Query:** `scope=cycle|all_time` (default `cycle`), optional `cycle`
- **Response (`200 OK`):** `{ "stats": { "totalPredictions": 4, "scoredPredictions": 3, "exactHits": 2, "adjacentHits": 1, "zeroHits": 0, "voidCount": 0, "totalPoints": 23, "accuracyPct": 66.7, "currentStreak": 3, "bestStreak": 3 } }`

### `GET /api/matches/:id/leaderboard`

- **Auth:** Public (optional Bearer token; when authenticated returns `myRank` and marks `isCurrentUser: true`)
- **Query:** `scope=cycle|all_time` (default `cycle`), optional `cycle`, `page` (default `1`), `limit` (default `20`, max `50`)
- **Response (`200 OK`):** `{ "matchId": "demo", "scope": "cycle", "cycle": 1, "revision": 4, "updatedAt": "...", "entries": [...], "myRank": null, "pagination": { "page": 1, "limit": 20, "total": 12, "totalPages": 1 } }`

---

## Fan Chat Endpoints (Module 8 — Implemented)

### `POST /api/matches/:id/chat`

- **Auth:** `Authorization: Bearer <token>` required (`401` for guests)
- **Rate Limit:** 5 requests per rolling 10,000ms per authenticated user across tabs and matches (`429 CHAT_RATE_LIMIT_EXCEEDED` with `Retry-After`, `X-RateLimit-Limit: 5`, `X-RateLimit-Remaining: 0`)
- **Body:** `{ "text": "What an incredible six!" }` (optional `replyToId`, `clientMessageId`)
- **Response (`201 Created`):**
  ```json
  {
    "message": {
      "id": "message-uuid",
      "matchId": "demo",
      "chatSeq": 101,
      "user": {
        "id": "user-uuid",
        "name": "Uday"
      },
      "text": "What an incredible six!",
      "replyTo": null,
      "createdAt": "ISO-8601 timestamp"
    }
  }
  ```
- **Moderation Rejected (`422`):** `{ "error": { "code": "MESSAGE_BLOCKED", "message": "Your message violates the chat guidelines." } }`
- **Rate Limit Exceeded (`429`):** `{ "error": { "code": "CHAT_RATE_LIMIT_EXCEEDED", "message": "You can send up to 5 messages every 10 seconds.", "retryAfterSeconds": 6 } }`
- **Moderation / Redis Unavailable (`503`):** `{ "error": { "code": "MODERATION_UNAVAILABLE" | "CHAT_SERVICE_UNAVAILABLE", "message": "..." } }`

### `GET /api/matches/:id/chat`

- **Auth:** Public
- **Query:** optional `before=<chatSeq>` OR `since=<chatSeq>`, `limit` (`1..100`, default `50`)
- **Response (`200 OK`):** `{ "messages": [...], "hasMore": true, "latestChatSeq": 101 }`

---

## Commentary Endpoints (Module 9)

### `GET /api/matches/:id/commentary`

- **Auth:** Public
- **Query:** `fromSeq=<int>=1` (required), `toSeq=<int>=fromSeq` (required, max inclusive range `200`)
- **Response (`200 OK`):** `{ "matchId": "demo", "fromSeq": 101, "toSeq": 120, "commentaries": [{ "matchId": "demo", "seq": 101, "cycle": 1, "innings": 1, "over": 17, "ball": 1, "text": "...", "status": "completed", "source": "ai", "version": 1, "model": "llama-3.1-8b-instant", "generatedAt": "..." }] }`
- **Errors:** `400 VALIDATION_ERROR` (invalid/reversed/oversized range), `404 MATCH_NOT_FOUND`

### `GET /api/admin/ai/commentary/metrics`

- **Auth:** `Authorization: Bearer <admin-token>` (`role === "admin"`)
- **Query:** optional `matchId=<id>` (defaults to `demo`)
- **Response (`200 OK`):** `{ "matchId": "demo", "coverage": { "totalBalls": ..., "completed": ..., "fallback": ..., "pending": ..., "processing": ..., "failed": ..., "aiCoverageRatio": ... }, "runtime": ... }`
- **Errors:** `401 UNAUTHORIZED`, `403 FORBIDDEN`, `404 MATCH_NOT_FOUND`

### WebSocket Event (`commentary`)

- **Payload:** `{ "type": "commentary", "matchId": "demo", "seq": 101, "cycle": 1, "innings": 1, "text": "...", "status": "completed", "source": "ai", "version": 1, "model": "llama-3.1-8b-instant", "generatedAt": "..." }`

---

## Ask the Match Endpoints (Module 10)

### `POST /api/matches/:id/ask`

- **Auth:** Optional (`Authorization: Bearer <token>` gives higher `30/min` quota; guests allowed cleanly at `15/min` per IP)
- **Body:** `{ "question": "Who is the top scorer?" }` (optional `conversationId` UUID for first-party follow-up continuity)
- **Query:** optional `?includeEvidence=true`
- **Default Response (`200 OK`):** `{ "answer": "Virat Kohli is the top scorer with 47 runs from 19 balls." }`
- **Extended Evidence Response (`200 OK`, when `?includeEvidence=true`):** `{ "answer": "...", "conversationId": "...", "evidence": { "source": "Recorded match deliveries", "cycle": 2, "snapshotSeq": 51, "scope": "...", "statistic": "...", "intent": "TOP_SCORER", "answerType": "verified", "classificationSource": "groq", "updatedAt": "..." }, "followUpSuggestions": [...], "clarificationOptions": [...] }`
- **Unsupported Valid Questions (`200 OK`):** Returns grounded refusal inside `{ "answer": "..." }`
- **Errors:** `400 VALIDATION_ERROR` (empty/oversized/injected fields), `404 MATCH_NOT_FOUND`, `429 ASK_RATE_LIMIT_EXCEEDED` (with `Retry-After`), `503 ASK_PROVIDER_UNAVAILABLE` / `ASK_SERVICE_UNAVAILABLE`

### `GET /api/admin/ai/ask/metrics`

- **Auth:** `Authorization: Bearer <admin-token>` (`role === "admin"`)
- **Response (`200 OK`):** Usage, cache hits, fallback count, guardrail/classification/entity failure counters, average & P95 latency, token totals

---

## Innings Summary & Horizontal Scaling Endpoints (Module 11)

### `GET /api/matches/:id/summary`

- **Auth:** Public
- **Query:** Optional `cycle=<int>=1` and `innings=<1|2>` (defaults to most recently completed innings of the match)
- **Response (`200 OK` ready):** `InningsSummaryDto` with `{ "matchId", "cycle", "innings", "inningsId", "team", "score": { "runs", "wickets", "overs" }, "summary": "...", "highlights": ["...", "...", "..."], "source": "ai" | "template", "status": "COMPLETED" | "FALLBACK", "version": 1, "sourceSeq": ..., "model": "...", "generatedAt": "..." }`
- **Response (`202 Accepted` pending):** `{ "matchId", "cycle", "innings", "status": "PENDING", "message": "The innings summary is being prepared." }`
- **Response (`200 OK` none completed):** `{ "matchId", "status": "NONE_COMPLETED", "message": "..." }`
- **Errors:** `400 VALIDATION_ERROR`, `404 MATCH_NOT_FOUND`

### `GET /api/matches/:id/summaries`

- **Auth:** Public
- **Query:** Optional `limit=<1..50>` (default `10`), `offset=<int>=0`
- **Response (`200 OK`):** `{ "matchId", "summaries": [...], "total": ... }`
- **Errors:** `400 VALIDATION_ERROR`, `404 MATCH_NOT_FOUND`

### `GET /api/admin/ai/summary/metrics`

- **Auth:** `Authorization: Bearer <admin-token>` (`role === "admin"`)
- **Response (`200 OK`):** `{ "totalCompletedInnings", "totalSummaryRecords", "completedAiSummaries", "fallbackSummaries", "pendingSummaries", "processingSummaries", "failedSummaries", "threeHighlightComplianceRate", "aiCoverageRatio", "runtime": { ... } }`

### WebSocket Event (`summary`) & Instance Identity Header

- **WS Payload:** `{ "type": "summary", "matchId": "demo", "cycle": 1, "innings": 1, "inningsId": "...", "version": 1, "sourceSeq": 120, "team": "India", "score": { "runs": 192, "wickets": 5, "overs": "20.0" }, "summary": "...", "highlights": ["...", "...", "..."], "source": "ai" | "template", "status": "COMPLETED" | "FALLBACK", "model": "...", "generatedAt": "...", "timestamp": "..." }`
- **HTTP Header:** All backend HTTP responses include `X-Instance-Id` (`INSTANCE_ID`, e.g., `backend-a` or `backend-b`) for scaled load-balancing verification.

---

## Web Push Notification Endpoints (Module 12)

### `GET /api/notifications/public-key`

- **Auth:** Public
- **Response (`200 OK`):** `{ "publicKey": "<vapid-public-key>" | null, "enabled": true, "configured": true | false }` (never returns `VAPID_PRIVATE_KEY`)

### `POST /api/notifications/subscribe`

- **Auth:** `Authorization: Bearer <token>`
- **Body:** `{ "subscription": { "endpoint": "https://...", "expirationTime": null, "keys": { "p256dh": "...", "auth": "..." } }, "matchId": "demo", "currentMatchOnly": true }`
- **Response (`201 Created` / `200 OK`):** `{ "subscription": { "id", "endpointMasked", "enabled": true, "matchId", "currentMatchOnly", ... }, "created": true | false }`
- **Errors:** `400 INVALID_PUSH_ENDPOINT` / `INVALID_PUSH_KEYS`, `401 UNAUTHORIZED`, `404 MATCH_NOT_FOUND`, `503 PUSH_NOT_CONFIGURED`

### `GET /api/notifications/status`

- **Auth:** `Authorization: Bearer <token>`
- **Response (`200 OK`):** `{ "configured": true | false, "enabled": true, "subscriptions": [...] }` (masked endpoints, no private key material)

### `DELETE /api/notifications/subscriptions/:id`

- **Auth:** `Authorization: Bearer <token>` (subscription ownership verified)
- **Response (`200 OK`):** `{ "deleted": true, "id": "<uuid>" }`
- **Errors:** `401 UNAUTHORIZED`, `403 FORBIDDEN`, `404 SUBSCRIPTION_NOT_FOUND`

### `POST /api/notifications/test`

- **Auth:** `Authorization: Bearer <token>` (sliding-window rate-limited; targets only caller's own subscriptions)
- **Response (`200 OK`):** `{ "sent": true | false, "acceptedCount": ..., "failedCount": ..., "message": "..." }`
- **Errors:** `429 PUSH_TEST_RATE_LIMIT_EXCEEDED`, `503 PUSH_NOT_CONFIGURED`

### `GET /api/admin/push/metrics`

- **Auth:** `Authorization: Bearer <admin-token>` (`role === "admin"`)
- **Response (`200 OK`):** `{ "totalSubscriptions", "activeSubscriptions", "expiredSubscriptions", "sentDeliveries", "failedDeliveries", "configured", "enabled" }`

---

## Administrator Dashboard Endpoints (Module 13)

All endpoints below require `Authorization: Bearer <admin-token>` where the database user is active (`isActive === true`) and holds `ADMIN` role (`401` on missing/revoked/disabled token; `403` for non-admin roles):

- `GET /api/admin/overview?range=1h|24h|7d` — Platform KPIs, 6-service health checks, live match snapshot, Recharts time-series analytics, recent activity
- `GET /api/admin/matches` — All match summaries + continuous simulator lag/health
- `POST /api/matches/:id/simulate` — Audited manual delivery simulation (`MANUAL_SIMULATE`)
- `GET /api/admin/users?search=&role=all|fan|admin&status=all|active|suspended&sortBy=&sortDir=&page=&limit=` — Paginated user accounts + participation counts
- `GET /api/admin/users/:id` — User details, prediction accuracy, recent chats & audit trail
- `PATCH /api/admin/users/:id/status` — Transactional user suspension/reactivation (`{ "isActive": boolean, "reason"?: string }`, requires reason when suspending, blocks self-suspension & other-admin suspension)
- `GET /api/admin/chat/messages?matchId=&visibility=all|visible|hidden&search=&userId=&page=&limit=` — Moderated & soft-hidden chat stream
- `GET /api/admin/chat/moderation` — Cross-instance moderation KPIs & category breakdown
- `PATCH /api/admin/chat/messages/:id/hide` — Transactional soft-hide (`{ "reason": string }`) emitting `CHAT_MESSAGE_HIDDEN` outbox (`chat_hidden` WS event) + audit entry
- `GET /api/admin/predictions/overview?matchId=demo&cycle=` — Cycle prediction KPIs, `0-5`/`6-10`/`11+` distribution, top leaderboard
- `GET /api/admin/predictions?matchId=demo&cycle=&innings=&over=&status=&bucket=&search=&page=&limit=` — Filterable prediction settlement audit feed
- `GET /api/admin/predictions/overs?matchId=demo&cycle=` — Over lifecycle breakdown
- `GET /api/admin/realtime/metrics` — Multi-instance Redis-aggregated WebSocket metrics (`backend-a`, `backend-b`, `single-instance-fallback`)
- `GET /api/admin/audit-logs?action=&adminId=&targetType=&dateFrom=&dateTo=&page=&limit=` — Paginated read-only `AdminAuditLog` entries

---

## Standard Error Format

```json
{
  "error": {
    "code": "ERROR_CODE",
    "message": "Readable error message"
  }
}
```
