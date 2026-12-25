# Ask the Match — Grounded AI Architecture (Module 10)

**Ask the Match** is Krikbuzz Live's natural-language cricket assistant powered by Groq structured intent classification combined with deterministic, snapshot-consistent PostgreSQL statistics and strict numerical verification guardrails.

---

## 1. End-to-End Question Answering Pipeline

```mermaid
flowchart TD
    Q["User Question (POST /api/matches/:id/ask)"] --> VAL["Zod Strict Input Validation (1..500 code points, reject privileged fields)"]
    VAL --> NORM["Normalize Abbreviations, Language Hints & Pronouns"]
    NORM --> GUARD{"Prompt Injection or Unsupported Precheck?"}
    GUARD -- Yes --> REF["RefusalBuilder (HTTP 200 safe refusal)"]
    GUARD -- No --> ICACHE{"Intent Cache Hit?"}
    ICACHE -- Yes --> SNAP
    ICACHE -- No --> GROQ["Groq Structured Intent Classifier (GROQ_QA_MODEL)"]
    GROQ -- Success --> ZODOUT["Zod Structured Schema Validation (No UUIDs, No SQL)"]
    GROQ -- Outage / Timeout --> FB{"Deterministic Fallback Match?"}
    FB -- Yes --> SNAP
    FB -- No --> ERR503["HTTP 503 ASK_PROVIDER_UNAVAILABLE"]
    ZODOUT --> SNAP["PostgreSQL REPEATABLE READ Snapshot (seq <= capturedSeq)"]
    SNAP --> REF_RES["Resolve Entities (Player, Team, Scope, Context)"]
    REF_RES --> TOOL["Allowlisted Statistical Tool Registry"]
    TOOL --> FACT["Typed VerifiedFactPayload (allowedNumbers, allowedEntities)"]
    FACT --> ANS["Deterministic AnswerBuilder"]
    ANS --> GUARDRAIL["Numerical Guardrail Validator (NaN / Unauthorized Number Check)"]
    GUARDRAIL -- Pass --> RES["HTTP 200 { answer } (+ optional ?includeEvidence=true)"]
    GUARDRAIL -- Reject --> SAFE["Safe Error Classification (HTTP 200 safe unavailable message)"]
```

---

## 2. Intent Classification & Allowlisted Tool Routing

```mermaid
flowchart LR
    INTENT["AskStructuredIntent (75 Allowlisted Intents)"] --> CAT{"Intent Family"}
    CAT -->|Match Info| MTOOLS["match-tools.ts (Score, CRR, RRR, Target, Result)"]
    CAT -->|Batting| BTOOLS["batting-tools.ts (Top Scorer, Runs, 4s/6s, SR, Verification)"]
    CAT -->|Bowling| BOWLTOOLS["bowling-tools.ts (Top Wicket Taker, Economy, Dots, Wicket Details)"]
    CAT -->|Overs & Analytics| OTOOLS["over-tools.ts + analytics-tools.ts (Overs, Powerplay, Partnership, Extras, FOW)"]
    CAT -->|Comparisons| CTOOLS["comparison-tools.ts (Batters, Bowlers, Teams, Head-to-Head)"]
    CAT -->|Ambiguous / Refusal| SPECIAL["Clarification / Grounded Refusal Builders"]
```

---

## 3. Consistent PostgreSQL Snapshot Isolation

The cricket simulator writes deliveries continuously every 2 seconds while Groq classification executes over HTTP. **PostgreSQL transactions never span Groq inference**:

```mermaid
sequenceDiagram
    participant C as Client
    participant S as AskMatchService
    participant G as Groq API
    participant DB as PostgreSQL (REPEATABLE READ)

    C->>S: POST /api/matches/demo/ask
    S->>DB: Verify match exists
    S->>G: Classify natural-language intent (outside DB tx)
    Note over DB: Simulator commits seq 101 & 102 concurrently
    G-->>S: { intent: "TOP_SCORER", ... }
    S->>DB: BEGIN ISOLATION LEVEL REPEATABLE READ
    DB-->>S: Capture currentSeq=102, cycle innings, overs, matchPlayers, balls (seq <= 102)
    S->>DB: COMMIT
    S->>S: Compute pure cricket-engine metrics & build VerifiedFactPayload
    S-->>C: HTTP 200 { answer }
```

---

## 4. Grounding, Verification & Numerical Guardrails

```mermaid
flowchart TD
    TOOL["VerifiedFactPayload"] --> CHECK_STATUS{"Status"}
    CHECK_STATUS -- UNSUPPORTED --> REF["RefusalBuilder (No invented weather/speed/career)"]
    CHECK_STATUS -- AMBIGUOUS --> CLAR["ClarificationBuilder (Candidate choices only)"]
    CHECK_STATUS -- NO_DATA --> ND["Honest Absence (DNB / Did not bowl / No wickets yet)"]
    CHECK_STATUS -- SUCCESS --> TMPL["Typed AnswerBuilder Templates"]
    TMPL --> VNUM["validateRenderedAnswer(): Verify every number in prose matches allowedNumbers"]
    VNUM -- Valid --> OUT["Return Grounded Answer"]
    VNUM -- Invalid Number / NaN --> BLOCK["Suppress Output & Record Guardrail Failure Metric"]
```

1. **Zero LLM Arithmetic:** All runs, overs, balls faced, strike rates, bowling economies, partnerships, boundary percentages, and chase targets are computed from persisted deliveries via `@krikbuzz/cricket-engine`.
2. **Cricket Rules Accuracy:**
   - Run-outs do **not** increment bowler wickets (`creditedToBowler === false`).
   - Byes and leg-byes are **excluded** from bowler runs conceded.
   - Wides and no-balls do not count as batter `ballsFaced` under the project's documented scorecard convention, while bat runs off a no-ball count for the batter.
   - Score-after-N-overs filters strictly through completed over `N` so opening wides in over `N+1` never leak into completed over snapshots.
   - Ties and joint leaders (e.g., joint top scorers or joint wicket-takers) always list all tied players rather than hiding a tie.

---

## 5. Entity Resolution & Conversational Follow-Up Context

```mermaid
flowchart TD
    FOLLOW["Question with Pronoun ('he', 'his', 'him')"] --> HAS_ID{"Valid conversationId + Same Owner + Same Cycle?"}
    HAS_ID -- No --> CLAR1["Ask Clarification ('Which player would you like to know about?')"]
    HAS_ID -- Yes --> JOINT{"Did prior turn return Joint Leaders?"}
    JOINT -- Yes --> CLAR2["Ask Clarification (Name specific player)"]
    JOINT -- No --> INJECT["Bind structured lastPlayerName (Never reuse stale numbers!)"]
    INJECT --> REQUERY["Run Fresh PostgreSQL Snapshot & Statistical Tools"]
```

- **Player Resolution Order:** Exact normalized full name -> exact `shortName` -> verified alias (`SKY`, `Surya`) strictly validated against the active cycle XI -> initial + surname (`V Kohli`) -> unambiguous surname/first name -> bounded Levenshtein typo suggestions (clarification only).
- **Team Resolution & Premise Checks:** Matches `India`/`IND`/`Team India` and `Australia`/`AUS`/`Aussies`. Rejects unrelated teams and catches mistaken premises (`"How many runs did Kohli score for Australia?"`).
- **Context Isolation:** Context keys in Redis (`ASK_CONTEXT_TTL_SECONDS`, default `900s`) are strictly bound to authenticated `userId` or client IP owner keys and invalidated on account switch or match cycle rollover.

---

## 6. Redis Caching, Rate Limiting & Fallback Recovery

```mermaid
flowchart TD
    REQ["Request Arrives"] --> RL["AskSlidingWindowRateLimiter (Auth: 30/min, Guest: 15/min)"]
    RL -- Exceeded --> HTTP429["HTTP 429 + Retry-After"]
    RL -- Allowed --> IC["Check Intent Cache (promptVersion + model + normalized question)"]
    IC -- Miss --> CL["Groq / Circuit Breaker / Deterministic Fallback"]
    IC -- Hit --> DB["Load Fresh Snapshot (seq)"]
    CL --> DB
    DB --> AC["Check Answer Cache (matchId + cycle + seq + intent + entities + lang)"]
    AC -- Hit --> RET["Return Cached Verified Answer"]
    AC -- Miss --> COMP["Compute Tool + Build Answer + Cache with ASK_ANSWER_CACHE_TTL_SECONDS"]
```

---

## 7. API Contract & Environment Variables

- **Default Evaluator Contract (`POST /api/matches/:id/ask`):** Accepts `{ "question": "..." }` and returns `{ "answer": "..." }` (`HTTP 200`). Guests supported with zero auth required.
- **First-Party Evidence Mode (`POST /api/matches/:id/ask?includeEvidence=true`):** Returns `{ answer, conversationId, evidence, followUpSuggestions, clarificationOptions }`.
- **Admin Observability (`GET /api/admin/ai/ask/metrics`):** Admin-only counters for total questions, LLM vs fallback vs cache hits, classification/entity/guardrail failures, latency, and token totals.
- **Multilingual Coverage:** English, Hindi (Devanagari), Hinglish, Telugu (Telugu script), and Romanized Telugu (`TOP_SCORER`, `RUNS_REQUIRED`, and fallback English accuracy for complex metrics).
- **Known Limitations:** Real-world live accuracy metrics require `GROQ_API_KEY` + running PostgreSQL/Redis. Spoken voice Q&A belongs to Module 12.
