# Krikbuzz Live — Database Architecture

## 1. Database Architecture Overview

Krikbuzz Live uses **PostgreSQL 16** managed through **Prisma ORM (`@krikbuzz/database`)** with versioned SQL migrations. The schema models a continuously running public match identity (`Match`, e.g., `"demo"`), discrete game cycles (`MatchCycle`), team/player rosters (`Team`, `Player`, `MatchPlayer`), transactional match scoring (`Innings`, `Over`, `Ball`), fan engagement (`User`, `Prediction`, `ChatMessage`), asynchronous AI outputs (`InningsSummary`, `Ball.commentary`), push notifications (`PushSubscription`), and reliable event dispatch (`OutboxEvent`).

All timestamps use `TIMESTAMPTZ(3)`, all cricket overs/ball counts use integer arithmetic (`legalBalls`, `ballsPerOver`) rather than floating-point numbers, and `@krikbuzz/database` is restricted strictly to server-side workspaces (`backend`, `simulator`, `worker`).

---

## 2. Entity Relationship Diagram

```mermaid
erDiagram
    User ||--o{ Prediction : submits
    User ||--o{ ChatMessage : posts
    User ||--o{ PushSubscription : registers

    Team ||--o{ Player : employs
    Team ||--o{ Match : teamA
    Team ||--o{ Match : teamB
    Team ||--o{ MatchPlayer : fields
    Team ||--o{ MatchCycle : firstBats
    Team ||--o{ MatchCycle : winsToss
    Team ||--o{ MatchCycle : winsCycle
    Team ||--o{ Innings : bats
    Team ||--o{ Innings : bowls

    Match ||--o{ MatchCycle : contains
    Match ||--o| MatchCycle : currentCycle
    Match ||--o{ Ball : records
    Match ||--o{ ChatMessage : hosts
    Match ||--o{ OutboxEvent : emits

    MatchCycle ||--o{ MatchPlayer : selectsXI
    MatchCycle ||--o{ Innings : contains

    Player ||--o{ MatchPlayer : selectedIn
    Player ||--o{ Ball : strikes
    Player ||--o{ Ball : nonStrikes
    Player ||--o{ Ball : bowls
    Player ||--o{ Ball : dismissed
    Player ||--o{ Ball : fields

    Innings ||--o{ Over : contains
    Innings ||--o{ Ball : contains
    Innings ||--o| InningsSummary : summarizes

    Over ||--o{ Ball : contains
    Over ||--o{ Prediction : locksAndScores
```

---

## 3. Model Catalog

| Model              | Table                | Purpose                                                                                                     |
| ------------------ | -------------------- | ----------------------------------------------------------------------------------------------------------- |
| `User`             | `users`              | Authenticated fan/admin accounts (`passwordHash`, role, active status).                                     |
| `Team`             | `teams`              | Cricket teams (`India`, `Australia`) with branding colors and short names.                                  |
| `Player`           | `players`            | Squad roster linked to a team with role, batting style, and bowling style.                                  |
| `Match`            | `matches`            | Permanent public match identity (`"demo"`), config, and atomic `currentSeq` allocator.                      |
| `MatchCycle`       | `match_cycles`       | One complete two-innings T20 game inside a continuous match.                                                |
| `MatchPlayer`      | `match_players`      | Playing XI snapshot for a specific cycle (positions 1–11).                                                  |
| `Innings`          | `innings`            | Mutable transactional score state for innings 1 and 2 + active crease pointers.                             |
| `Over`             | `overs`              | 1-based over state (`UPCOMING`, `IN_PROGRESS`, `COMPLETED`, `ABANDONED`) and prediction coordination point. |
| `Ball`             | `balls`              | Immutable delivery ledger (legal deliveries, wides, no-balls, wickets, AI commentary status).               |
| `Prediction`       | `predictions`        | User run-bucket prediction per over (`0-5`, `6-10`, `11+`), status, and awarded points.                     |
| `ChatMessage`      | `chat_messages`      | Fan chat messages with AI moderation status and soft-deletion timestamp.                                    |
| `InningsSummary`   | `innings_summaries`  | Grounded AI innings summary with exactly 3 highlights and `sourceFacts`.                                    |
| `PushSubscription` | `push_subscriptions` | Web Push subscription keys (`endpoint`, `p256dh`, `auth`) per user device.                                  |
| `OutboxEvent`      | `outbox_events`      | Transactional outbox for reliable Redis/BullMQ event delivery.                                              |

---

## 4. Key Relationships & Referential Integrity

- **Historical preservation (`ON DELETE RESTRICT`):** Matches, cycles, teams, players, innings, overs, balls, predictions, and chat messages use `RESTRICT` so historical cricket data cannot be accidentally cascade-deleted.
- **Dependent device cleanup (`ON DELETE CASCADE`):** `PushSubscription` cascades when a `User` is deleted; normal user deactivation uses `User.isActive = false` and chat moderation uses `ChatMessage.deletedAt` soft deletion.
- **Hierarchy enforcement via composite FKs:**
  - `Match.(currentCycleId, id) -> MatchCycle.(id, matchId)` prevents pointing `currentCycleId` to another match's cycle.
  - `MatchPlayer.(playerId, teamId) -> Player.(id, teamId)` prevents assigning a player to the wrong team.
  - `Innings.(cycleId, matchId) -> MatchCycle.(id, matchId)` and `Over.(inningsId, matchId) -> Innings.(id, matchId)` keep match hierarchy aligned.
  - `Ball.(overId, inningsId, matchId) -> Over.(id, inningsId, matchId)` guarantees every delivery belongs to a consistent match, innings, and over.

---

## 5. Primary Keys & Foreign Keys

- **String public ID:** `Match.id` (`VARCHAR(64)`) so public identifiers like `"demo"` remain human-readable and stable across restarts.
- **UUID internal PKs:** All other models use `UUID` primary keys (`@default(uuid()) @db.Uuid`).
- Every foreign key references an indexed PK or unique composite key.

---

## 6. Unique Constraints

- `users_email_key` (`email`) + functional index `users_email_lower_uq` (`LOWER(email)`)
- `teams_name_key`, `teams_short_name_key`
- `players_team_id_name_key` (`team_id, name`), `players_id_team_id_key` (`id, team_id`)
- `matches_current_cycle_id_key`, `matches_current_cycle_id_id_key`
- `match_cycles_match_id_cycle_number_key`, `match_cycles_one_live_per_match_uq` (partial: `WHERE status = 'LIVE'`)
- `match_players_cycle_id_player_id_key`, `match_players_cycle_id_team_id_batting_position_key`
- `innings_cycle_id_innings_number_key`, `innings_one_live_per_cycle_uq` (partial: `WHERE status = 'LIVE'`)
- `overs_innings_id_over_number_key`, `overs_one_in_progress_per_innings_uq` (partial: `WHERE status = 'IN_PROGRESS'`)
- `balls_match_id_seq_key`, `balls_over_id_delivery_number_key`, `balls_over_legal_ball_uq` (partial: `WHERE legal_ball_number IS NOT NULL`)
- `predictions_user_id_over_id_key`
- `innings_summaries_innings_id_key`
- `push_subscriptions_endpoint_key`
- `outbox_events_idempotency_key_key`

---

## 7. PostgreSQL-Specific `CHECK` Constraints & Triggers

Represented in the initial SQL migration ([migration.sql](file:///c:/Users/udayk/OneDrive/Desktop/case_study/packages/database/prisma/migrations/20261222171000_init_cricket_database/migration.sql)):

- **Users:** non-blank `name` and `email`.
- **Matches:** `team_a_id <> team_b_id`, `current_seq >= 0`, positive `overs_per_innings`, `balls_per_over`, `simulation_interval_ms`, and `NOT is_demo OR simulation_interval_ms <= 3000`.
- **MatchCycles:** `cycle_number > 0`, `current_innings_number IN (1, 2)`, `start_seq > 0`, `end_seq >= start_seq`.
- **MatchPlayers:** `batting_position BETWEEN 1 AND 11` + trigger `trg_validate_match_player_team` ensuring `team_id` is `team_a_id` or `team_b_id` of the cycle's match.
- **Innings:** `innings_number IN (1, 2)`, non-negative runs/extras/legalBalls, `wickets BETWEEN 0 AND 10`, `total_deliveries >= legal_balls`, `batting_team_id <> bowling_team_id`, `striker_id <> non_striker_id`, `target` positive only in innings 2 + trigger `trg_validate_innings_players` ensuring striker/non-striker/bowler belong to the cycle's playing XI for their respective teams.
- **Overs:** `over_number > 0`, `total_runs >= 0`, `legal_balls BETWEEN 0 AND 6`, `total_deliveries >= legal_balls`, `wickets >= 0`.
- **Balls:** `seq > 0`, `delivery_number > 0`, `legal_ball_number BETWEEN 1 AND 6` (only on legal deliveries), non-negative run components, `total_runs = runs_off_bat + wide_runs + no_ball_runs + bye_runs + leg_bye_runs`, mutual exclusion rules (no wide + no-ball, no wide + bat runs, no byes + leg-byes, no bat runs + byes/leg-byes), `is_legal`/`legal_ball_number` consistency, wicket/dismissal consistency (allowing run-outs on no-balls/wides), `striker_id <> non_striker_id`, non-negative snapshots.
- **Predictions:** `points IS NULL OR points IN (0, 3, 10)` and `SCORED` consistency (`points` + `scored_at` required iff `status = 'SCORED'`).
- **ChatMessages:** `LENGTH(BTRIM(text)) > 0` and `CHAR_LENGTH(text) <= 500`.
- **InningsSummaries:** when `status = 'COMPLETED'`, `summary` is non-blank and `highlights` is a 3-element JSONB array of non-blank strings.
- **OutboxEvents:** `attempts >= 0`, `seq > 0`, and `published_at IS NOT NULL` when `status = 'PUBLISHED'`.

_Rules enforced by future application engine (Module 4+):_ striker rotation on odd runs/end of over, 10-wicket innings termination, target chase completion, bowler over-quota limits, and prediction window locking before first delivery.

---

## 8. Composite & Partial Indexes

| Index                                                             | Query Supported                                     | Benefit / Write Cost                                                              |
| ----------------------------------------------------------------- | --------------------------------------------------- | --------------------------------------------------------------------------------- |
| `balls_match_id_seq_key` (`match_id, seq`)                        | `WHERE match_id = $1 AND seq > $2 ORDER BY seq ASC` | Index-only/range scan for WS replay; unique PK-style B-tree maintenance per ball. |
| `balls_innings_id_seq_idx` (`innings_id, seq DESC`)               | Latest deliveries of an innings                     | Fast reverse-chronological scoreboard ball feed.                                  |
| `balls_over_id_delivery_number_key` (`over_id, delivery_number`)  | Deliveries within an over                           | Ordered ball-by-ball over breakdown.                                              |
| `balls_innings_id_striker_id_idx`                                 | Batter innings scorecard                            | Avoids full match scan per batter.                                                |
| `balls_innings_id_bowler_id_idx`                                  | Bowler innings figures                              | Avoids full match scan per bowler.                                                |
| `balls_commentary_pending_idx` (partial `PENDING`/`FAILED`)       | Worker commentary queue lookup                      | Tiny index covering only ungenerated balls.                                       |
| `match_cycles_one_live_per_match_uq` (partial `LIVE`)             | Current live match cycle                            | O(1) lookup + enforces single active cycle.                                       |
| `innings_one_live_per_cycle_uq` (partial `LIVE`)                  | Current live innings                                | O(1) lookup + enforces single active innings.                                     |
| `overs_innings_id_status_over_number_idx`                         | Upcoming/in-progress over lookup                    | Fast resolution of next predictable over.                                         |
| `predictions_over_id_status_idx`                                  | Predictions for an over                             | Fast batch scoring on over completion.                                            |
| `predictions_user_id_created_at_idx`                              | User prediction history                             | Paginated user profile predictions.                                               |
| `predictions_scored_agg_idx` (partial `SCORED`)                   | Leaderboard aggregation                             | Scans only scored rows; excludes `SUBMITTED`/`LOCKED`/`VOID`.                     |
| `chat_messages_approved_latest_idx` (partial `APPROVED` & active) | Latest approved fan chat                            | Avoids scanning rejected/deleted rows.                                            |
| `outbox_events_pending_idx` (partial `PENDING`/`FAILED`)          | Outbox dispatcher scan                              | Keeps dispatcher queries tiny regardless of published history.                    |
| `push_subscriptions_active_idx` (partial `enabled = TRUE`)        | Active wicket push targets                          | Skips disabled subscriptions.                                                     |

---

## 9. Continuous Match Cycle Strategy

`Match` (`"demo"`) stays permanently alive while individual T20 games run as `MatchCycle` rows (`cycleNumber = 1, 2, 3...`). Each cycle stores `startSeq` and `endSeq` ranges, winner, and result summary, while `Match.currentSeq` never resets—preserving all historical deliveries, predictions, chat messages, and innings summaries across cycle boundaries.

---

## 10. Delivery Sequencing Strategy

`allocateNextSequence(matchId, tx)` executes:

```sql
UPDATE matches
SET current_seq = current_seq + 1,
    updated_at = NOW()
WHERE id = $1
RETURNING current_seq;
```

inside the same PostgreSQL transaction that inserts `Ball` and updates `Innings`, `Over`, and `OutboxEvent`. Row-level locking on `matches` serializes concurrent allocations cleanly, and transaction rollback restores `current_seq` without leaving contiguous replay gaps.

**BigInt & JSON Contract:** Sequences are stored as PostgreSQL `BIGINT` and converted to JSON integers via `toSafeSeqNumber()` for `0 <= seq <= Number.MAX_SAFE_INTEGER` (`9,007,199,254,740,991` — over 571 million years at 1 delivery per 2 seconds). Unsafe conversions and invalid cursors throw explicitly without mutating `BigInt.prototype`.

---

## 11. Legal & Illegal Delivery Representation

Every physical delivery receives a unique `deliveryNumber` (1, 2, 3...) within its over and a unique `seq` within the match. Legal deliveries receive `isLegal = true` and `legalBallNumber` (`1..6`), whereas wides and no-balls set `isLegal = false` and `legalBallNumber = NULL`, allowing multiple illegal deliveries before the next legal ball while supporting combinations such as `no-ball + bye/leg-bye` or `no-ball + run-out`.

---

## 12. Prediction Locking Strategy

`Over` rows (`1..20`) are pre-created per innings in `UPCOMING` status. `Prediction` rows reference `overId` with `UNIQUE(userId, overId)`. When the simulator commits the first delivery of an over (even a wide or no-ball), it transitions `Over.status` from `UPCOMING` to `IN_PROGRESS` inside the delivery transaction and locks `SUBMITTED` predictions (`status = 'LOCKED'`, `lockedAt = NOW()`).

---

## 13. Exactly-Once Prediction Scoring Strategy

When an over finishes (`COMPLETED` or `ABANDONED`), scoring runs inside a single transaction that atomically checks `Over.predictionsScoredAt IS NULL`, sets `Over.predictionsScoredAt = NOW()` and `actualBucket`, and conditionally updates `Prediction` rows (`WHERE over_id = $1 AND status IN ('SUBMITTED', 'LOCKED') AND scored_at IS NULL`) to `SCORED` with `points IN (0, 3, 10)` and `scoredAt = NOW()`. Incomplete/abandoned overs with 0 deliveries or cancelled states transition un-scored predictions to `VOID`.

---

## 14. Leaderboard Aggregation Strategy

`getLeaderboard()` aggregates directly from scored `predictions` (no stale mutable leaderboard table), defaulting to `scope = 'cycle'` (current cycle) and supporting `scope = 'match'` (all cycles). `VOID` and unscored predictions are excluded, private fields (`passwordHash`, `email`) are never selected, and ties break deterministically by `totalPoints DESC, correctPredictions DESC, userId ASC`.

---

## 15. Transactional Outbox Strategy

`OutboxEvent` records are inserted inside the same transaction as `Ball`, `ChatMessage`, or `InningsSummary` updates with unique `idempotencyKey` values (e.g., `demo:121:BALL_CREATED`, `demo:121:COMMENTARY_REQUESTED`). Future Module 5/9 dispatchers claim rows using `FOR UPDATE SKIP LOCKED` or event-driven triggers after commit to publish to Redis Pub/Sub and BullMQ without multi-second polling bottlenecks.

---

## 16. WebSocket Replay Query Design

`findBallsSince(matchId, sinceSeq)` executes cursor-batched `WHERE match_id = $1 AND seq > $2 ORDER BY seq ASC LIMIT 1000` queries utilizing `balls_match_id_seq_key`, returning all missed deliveries strictly after `sinceSeq` in ascending order without silently truncating large replays.

---

## 17. AI Commentary Persistence

`Ball` stores `shotType`, `shotDirection`, `commentary`, `commentaryStatus` (`PENDING` → `PROCESSING` → `COMPLETED` | `FALLBACK` | `FAILED`), `commentaryGeneratedAt`, and `commentaryModel`. `balls_commentary_pending_idx` isolates ungenerated rows for background retries.

---

## 18. AI Innings Summary Storage

`InningsSummary` has a 1-to-1 relation (`inningsId` unique) with `Innings`, storing `summary`, `highlights` (JSONB array constrained in PostgreSQL to exactly 3 non-empty strings when `COMPLETED`), `sourceSeq`, `sourceFacts` (JSONB verified match facts), `modelName`, and `generatedAt`.

---

## 19. Database Recovery After Restart

Because `Match.currentSeq`, `Match.currentCycleId`, `Innings` (`totalRuns`, `wickets`, `legalBalls`, `strikerId`, `nonStrikerId`, `currentBowlerId`, `nextBatterPosition`), and `Over` (`status`, `legalBalls`, `totalDeliveries`, `totalRuns`, `bowlerId`) are persisted transactionally on every delivery, `findCurrentMatchState()` reconstructs full live simulation state immediately on restart.

---

## 20–24. Setup, Seeding, Migrations & Prisma Studio

- **Start local PostgreSQL & Redis:** `npm run docker:up`
- **Validate & format schema:** `npm run db:validate` and `npm run db:format`
- **Generate Prisma Client:** `npm run db:generate`
- **Apply migrations (dev):** `npm run db:migrate` (or `npm run db:deploy` in CI/test/prod)
- **Check migration status:** `npm run db:status`
- **Seed demo match (`India vs Australia`, 22 players, 2 innings, 40 overs):** `npm run db:seed`
- **Test database setup:** Set `TEST_DATABASE_URL` (database name must contain `test` and differ from `DATABASE_URL`), run `DATABASE_URL=$TEST_DATABASE_URL npm run db:deploy`, then run `npm run test:db`.
- **Inspect data visually:** `npm run db:studio`

---

## 25. Scalability, Partitioning & Known Limitations

At 1 delivery per 2 seconds, `"demo"` produces ~43,200 rows/day (~1.3M/month, ~15.8M/year). Maintaining transactional aggregates on `Innings` and `Over` prevents expensive `SUM()` scans over `balls` on live score requests, while `(match_id, seq)` keeps replay queries `O(log N + K)`. For multi-year deployments, `balls` and `outbox_events` can later be range-partitioned by `occurred_at`/`created_at` (or archived by completed `cycle_number`) without changing application queries.

**Module 4 forward migration (`20261222180000_module4_cricket_simulation_state`):** Added `Match.nextDeliveryAt` (`next_delivery_at` + partial `matches_sim_schedule_idx`), `Innings.freeHitPending` (`free_hit_pending`), `Ball.isFreeHit`/`completedRunningRuns`/`boundaryType`/`matchPhase` with `CHECK` constraints, and `MATCH_STARTED` / `OVER_ABANDONED` values on `OutboxEventType`.

**Deferred to future modules:** Outbox-to-Redis WebSocket fan-out (Module 5), prediction submission & scoring workers (Module 7), Groq AI moderation/commentary/summaries (Modules 8–11), and Web Push dispatch (Module 12).
