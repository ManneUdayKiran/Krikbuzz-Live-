# Krikbuzz Live — Fan Chat & Moderation Testing Guide

---

## 1. Test Suites & Environment Matrix

| Suite                      | File                                                                                                                                                        | Requirements        | Coverage                                                                                                                                                     |
| :------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------ | :----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Moderation Unit**        | [moderation.test.ts](file:///c:/Users/udayk/OneDrive/Desktop/case_study/apps/backend/src/modules/moderation/moderation.test.ts)                             | Node.js / Vitest    | Zod input rules, Unicode Telugu/Hindi/emoji preservation, local block vs cricket phrase allowlist, strict JSON validation, retry & error mapping.            |
| **Chat Contract**          | [chat.test.ts](file:///c:/Users/udayk/OneDrive/Desktop/case_study/tests/contract/chat.test.ts)                                                              | Node.js / Supertest | Guest/fan/admin access, 422 policy block, 429 rate-limit headers & retry calculation before LLM, 503 moderation/Redis outages, idempotency, history cursors. |
| **WebSocket Chat**         | [chat-realtime.test.ts](file:///c:/Users/udayk/OneDrive/Desktop/case_study/tests/websocket/chat-realtime.test.ts)                                           | Node.js / WS        | Room isolation (`demo` vs `other-match`), duplicate Redis event suppression, independent `chatSeq` from `Ball.seq`, live session presence.                   |
| **Frontend Chat UI**       | [Chat.test.tsx](file:///c:/Users/udayk/OneDrive/Desktop/case_study/apps/frontend/src/test/Chat.test.tsx)                                                    | jsdom / RTL         | Guest CTA, plain-text XSS safety, Enter/Shift+Enter/IME, emoji picker, replies, 422/429/503 feedback, offline safety, WS/HTTP dedupe, reconnect recovery.    |
| **PostgreSQL Integration** | [chat.integration.test.ts](file:///c:/Users/udayk/OneDrive/Desktop/case_study/packages/database/tests/chat.integration.test.ts)                             | PostgreSQL          | Concurrent `chatSeq` allocation isolated from `Match.currentSeq`, `CHAT_APPROVED` atomic outbox, idempotency conflict, reply integrity, keyset pagination.   |
| **Redis Rate Limit**       | [chat-rate-limit.integration.test.ts](file:///c:/Users/udayk/OneDrive/Desktop/case_study/apps/backend/src/modules/chat/chat-rate-limit.integration.test.ts) | Redis               | Atomic Lua 5/10s boundary, rejected attempts do not extend TTL, 20 parallel concurrency cap, multi-user isolation, auto-expiry.                              |
| **Live Groq Eval**         | [evaluate-moderation.live.ts](file:///c:/Users/udayk/OneDrive/Desktop/case_study/apps/backend/src/scripts/evaluate-moderation.live.ts)                      | `GROQ_API_KEY`      | Synthetic English/Hindi/Telugu/Hinglish/obfuscated evaluation reporting accuracy, FP/FN counts, and live latency.                                            |
| **Chat Load Test**         | [chat-load-test.ts](file:///c:/Users/udayk/OneDrive/Desktop/case_study/tests/load/chat-load-test.ts)                                                        | Full Running Stack  | 50 WebSocket clients + 10 active senders verifying chat throughput alongside `<1000ms` cricket delivery latency.                                             |

---

## 2. Commands

```bash
npm run test:moderation
npm run test:chat
npx vitest run --project frontend apps/frontend/src/test/Chat.test.tsx
npm run test:chat:integration
npm run test:chat:rate-limit
npm run test:moderation:live
npm run test:chat:load
```
