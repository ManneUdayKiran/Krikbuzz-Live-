# Ask the Match — Evaluation Report (Module 10)

## 1. Deterministic Grounding Evaluation Dataset

The offline fixture ([tests/ask/fixture.ts](../tests/ask/fixture.ts)) establishes a consistent two-innings T20 scenario with verified ground truth:

- **Cycle #1 (Historical):** `India won by 14 runs` (`COMPLETED`)
- **Cycle #2 (Current Live):**
  - **1st Innings (India):** `64/2` across `7` completed overs (Powerplay: `56/1` in `6.0` overs, Over 4 highest completed over with `18` total including wide extras, Over 7 NB+4 + leg-byes + `RUN_OUT` of Rohit Sharma not credited to Adam Zampa).
  - **2nd Innings (Australia, LIVE):** `11/1` in `1.1` overs chasing target `65` (`54` runs required from `113` balls, required run rate `2.87`). Over 1 completed (`6/1`, Bumrah `1/6`); Over 2 opens with a wide (`1` run) followed by `4` off bat.
  - **Top Scorer:** Virat Kohli (`47` runs, `2` fours, `2` sixes).
  - **Top Wicket-Takers:** Mitchell Starc & Jasprit Bumrah (joint leaders with `1` bowler-credited wicket each; Zampa has `0` credited wickets despite Rohit's run-out).

---

## 2. Observed Test & Guardrail Measurements (Offline Verified)

| Suite                                      | Scope                                                                                                                                                                                | Status | Count / Verified Coverage                           |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------ | --------------------------------------------------- |
| `tests/ask/intent-classification.test.ts`  | Structured Zod schema + SQL/UUID rejection + 14 multilingual queries + single-flight coalescing + fallback recovery                                                                  | Passed | All cases deterministic (`100%` mock/fallback pass) |
| `tests/ask/entity-resolution.test.ts`      | Name/initial/alias matching, `"Mitchell"` ambiguity, typo suggestions, unrelated teams, premise mismatch, cycle rollover & joint-leader context rules                                | Passed | All entity & reference rules verified               |
| `tests/ask/tools.test.ts`                  | Match state, batting/bowling leaders & ties, run-out wicket exclusion, leg-bye exclusion, over-end snapshot isolation, extras counts vs runs, comparisons, head-to-head, projections | Passed | All statistical tool invariants verified            |
| `tests/ask/grounding.test.ts`              | 9 unsupported domain refusals, 6 prompt-injection/exfiltration blocks, false premise correction, numerical guardrail validation (`NaN`, negative, unauthorized numbers)              | Passed | `0` hallucinated claims                             |
| `tests/ask/ask-api.test.ts`                | Supertest `POST /api/matches/:id/ask`, exact `{ answer }`, `?includeEvidence=true`, 400/404/429/503, concurrent live-score `seq` snapshot consistency, cross-user context isolation  | Passed | Full HTTP contract & concurrency verified           |
| `apps/frontend/src/test/AskMatch.test.tsx` | React UI state-aware chips, Enter/Shift+Enter, loading/retry, clarification chips, collapsed-by-default evidence, account-switch reset                                               | Passed | All component flows verified                        |

---

## 3. Live Provider Evaluation (`npm run test:ask:live`)

- **Command:** `npm run test:ask:live` (`apps/backend/src/scripts/evaluate-ask.live.ts`)
- **Host Status:** `SKIPPED: GROQ_API_KEY is not configured. Live Groq Ask evaluation requires a valid server API key.`
- **PostgreSQL Integration Status (`npm run test:ask:integration`):** Blocked on host due to PostgreSQL (`localhost:5432`) and `TEST_DATABASE_URL` not being running/configured.
- Real Groq classification accuracy, token consumption, and live P95 latency must be measured once `GROQ_API_KEY`, PostgreSQL, and Redis are provisioned.
