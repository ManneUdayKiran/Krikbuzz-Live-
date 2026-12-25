# Automated AI Innings Summaries with Strictly Three Highlights (G2)

When an innings finishes (`OVERS_COMPLETED`, `ALL_OUT`, or `TARGET_CHASED`), Krikbuzz Live generates a grounded summary accompanied by **strictly three distinct factual highlights** without blocking live cricket simulation or second-innings startup.

## End-to-End Summary Generation Pipeline

```mermaid
sequenceDiagram
    participant Sim as "Cricket Simulator"
    participant PG as "PostgreSQL"
    participant Req as "SummaryOutboxProcessor"
    participant Q as "BullMQ (krikbuzz-innings-summary)"
    participant Job as "SummaryJobProcessor"
    participant AI as "Groq API"
    participant Gen as "SummaryGeneratedOutboxProcessor"
    participant WS as "WebSocket Hub (Backend A & B)"

    Sim->>PG: "Commit innings completion + SUMMARY_REQUESTED outbox"
    Req->>PG: "Claim SUMMARY_REQUESTED (FOR UPDATE SKIP LOCKED)"
    Req->>Q: "Enqueue idempotent job innings-summary:<inningsId>"
    Q->>Job: "Consume job"
    Job->>PG: "Acquire exclusive processing lease + freeze completed innings facts"
    Job->>AI: "Request grounded JSON summary + 3 highlights"
    AI-->>Job: "Structured JSON"
    Job->>Job: "Validate schema, entities, numbers & unsupported claims"
    Job->>PG: "Persist COMPLETED summary + SUMMARY_GENERATED outbox"
    Gen->>PG: "Claim SUMMARY_GENERATED"
    Gen->>WS: "Publish summary event to Redis Pub/Sub -> Clients"
```

## Grounding & Deterministic Validation Rules

1. **Frozen Snapshot Source:** `loadCompletedInningsForSummary()` loads only committed deliveries and completed overs belonging to the completed `Innings` (`innings.status === 'COMPLETED'`), plus the cycle `resultType`/`resultDescription`.
2. **Cricket Fact Extraction:** `buildInningsSummaryFacts()` computes batter runs/strike rates, bowler wickets (`creditedToBowler === true`, strictly excluding run-outs from bowler wicket tallies), highest completed overs, partnerships, and powerplay totals.
3. **Deterministic 3-Highlight Selection:** `selectThreeHighlights()` ranks verified candidates across batting, bowling, chasing/result, over peaks, partnerships, powerplay, boundaries, extras, final score, and innings completion milestones, handling edge cases cleanly:
   - `0`-run all-out innings
   - `0`-wicket completed innings
   - Single-delivery 2nd innings chase completion (`0.1` overs, fewer than 1 completed over)
   - Joint top-scorer or joint leading-bowler ties
4. **Anti-Hallucination Guardrails:** `validateAndRenderSummary()` enforces:
   - Exact length `3` highlight items with distinct valid `candidateId` values
   - Placeholder validation (`{battingTeam}`, `{finalScore}`, `{overs}`, etc.)
   - Numeric boundary check (only verified numbers from that candidate's facts may appear)
   - Entity verification (unassociated player surnames cannot appear in a candidate highlight)
   - Rejection of invented weather, pitch conditions, crowd narratives, ball speeds, career milestones, or predictions
   - Up to `1` corrective retry on validation errors before deterministic `TEMPLATE` fallback persistence
5. **Fallback Upgrade & Monotonic Protection:**
   - When Groq is unconfigured, timed out, rate-limited, or its circuit is open, `buildDeterministicSummary()` persists a valid `FALLBACK` (`source = 'TEMPLATE'`) summary with strictly `3` verified highlights so users immediately see an innings recap.
   - `SummaryRecoveryService` periodically scans completed innings missing a `COMPLETED` AI summary (`status = 'FALLBACK'` or stale `PENDING` / `PROCESSING` lease) and enqueues upgrades when healthy.
   - Repository SQL (`NOT (status = 'COMPLETED' AND source = 'AI')`) and WebSocket/Zustand monotonic version checks guarantee a `TEMPLATE` fallback can never overwrite or downgrade a `COMPLETED` AI summary.

## Endpoints & Operational Recovery

- `GET /api/matches/:id/summary?cycle=<n>&innings=<1|2>`: Returns `200 OK` with `InningsSummaryDto` (strictly 3 highlights), `202 Accepted` while background processing runs, or `200 OK` `{ status: 'NONE_COMPLETED' }` before any innings finishes.
- `GET /api/matches/:id/summaries?limit=10&offset=0`: Lists historical completed innings summaries across cycles.
- `GET /api/admin/ai/summary/metrics`: Admin-only operational coverage, AI vs fallback ratio, 3-highlight compliance rate, latency, and token metrics.
- `npm run summary:backfill`: CLI script in `apps/worker/src/scripts/summary-backfill.ts` to backfill missing or fallback innings summaries cleanly.
