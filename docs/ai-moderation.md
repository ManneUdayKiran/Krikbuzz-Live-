# Krikbuzz Live — AI Content Moderation Guide

This document explains the two-tier moderation architecture (**local heuristics + Groq LLM structured classification**), language handling, failure safety, and operational boundaries.

---

## 1. Two-Tier Moderation Pipeline

```mermaid
flowchart LR
    TXT["Trimmed Display Text"] --> NORM["Unicode NFC + Obfuscation Normalization"]
    NORM --> LOC{"Local High-Confidence Rules"}
    LOC -- "Explicit Threat / Slur / Flood" --> B1["HTTP 422 MESSAGE_BLOCKED (No LLM Call)"]
    LOC -- "Cricket Phrases / Review Needed" --> GATE["ConcurrencyGate + SimpleCircuitBreaker"]
    GATE -- "Busy / Open" --> E503["HTTP 503 MODERATION_UNAVAILABLE"]
    GATE -- "Permit" --> GROQ["Groq Chat Completion (json_object + Bounded Retry)"]
    GROQ --> ZOD{"Zod Strict Decision Check"}
    ZOD -- "allowed=false, category!=SAFE" --> B2["HTTP 422 MESSAGE_BLOCKED"]
    ZOD -- "allowed=true, category=SAFE" --> OK["Approve & Persist"]
    ZOD -- "Malformed / Timeout / 5xx" --> E503
```

---

## 2. Rate-Limit & Moderation Interaction Order

```mermaid
flowchart TD
    R["Authenticated POST /api/matches/:id/chat"] --> V{"Valid Body + Match + Reply?"}
    V -- "No" --> R400["400 / 404 (No RL Slot Used)"]
    V -- "Yes" --> ID{"Committed clientMessageId?"}
    ID -- "Yes" --> R201A["201 Existing Message"]
    ID -- "No" --> RL{"Redis Window < 5 in 10s?"}
    RL -- "No" --> R429["429 CHAT_RATE_LIMIT_EXCEEDED (No Groq Call)"]
    RL -- "Yes" --> MOD["Consume 1 Slot -> Local + Groq Moderation"]
```

---

## 3. Multilingual & Cricket Domain Handling

- **Preserved Scripts**: Unicode `NFC` normalization preserves Telugu (`చాలా బాగా ఆడుతున్నాడు!`), Devanagari Hindi (`क्या शानदार छक्का है!`), Hinglish, Romanized Telugu (`Super batting chestunnadu!`), and emoji sequences while isolating leetspeak/zero-width obfuscation (`f.u.c.k`) into a separate inspection representation.
- **Cricket Context Awareness**: Ordinary idioms (`"Kill the chase"`, `"What a killer yorker"`, `"Destroyed that bowling attack"`, `"Terrible shot"`, `"GOOOOOAL"`, `"SIIIIX"`) are routed safely instead of tripped by naive keyword blacklists.

---

## 4. Provider Configuration, Failure Modes & Privacy

- **Server-only Credentials**: `GROQ_API_KEY`, `GROQ_MODERATION_MODEL` (default `llama-3.1-8b-instant`), `MODERATION_TIMEOUT_MS` (default `4000`), `MODERATION_MAX_RETRIES` (default `1`), `MODERATION_MAX_CONCURRENCY` (default `10`). Never exposed to `apps/frontend`.
- **Prompt Injection Defense**: Untrusted fan text is serialized as JSON data in the `user` message role, strictly separated from the `system` policy instructions.
- **Strict Output Validation**: `structuredModerationDecisionSchema` validates `{ allowed: boolean, category: "SAFE" | "HARASSMENT" | "HATE" | "THREAT" | "SEXUAL_ABUSE" | "SPAM" | "OTHER_ABUSE" }` and rejects contradictory combinations (`allowed: true` with non-`SAFE` or `allowed: false` with `SAFE`).
- **Outage Isolation**: Provider 401/429/5xx/timeouts return HTTP `503 MODERATION_UNAVAILABLE` (never `422 MESSAGE_BLOCKED` and never failing open). Live ball broadcasting and scoreboard continue unblocked.
- **Privacy**: Only display/normalized text is transmitted to Groq; emails, user IDs, passwords, and JWTs are never sent or logged.

---

## 5. Windows Setup Instructions for Groq Credentials

Set credentials only in your local root `.env` (never commit `.env`):

```powershell
# PowerShell (local session or write into untracked root .env)
# In .env:
# GROQ_API_KEY=<your-groq-api-key>
# GROQ_MODERATION_MODEL=llama-3.1-8b-instant
```
