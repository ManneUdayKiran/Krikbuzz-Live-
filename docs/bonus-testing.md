# Module 12 Bonus Features Verification & Compatibility Matrix

## Automated Test Coverage

| Suite / Command                       | What It Verifies                                                                                                                                                                                                                                                     | Status / Notes                                               |
| :------------------------------------ | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :----------------------------------------------------------- |
| `npm run test:push`                   | SSRF/HTTPS/trusted-origin push validation, key secrecy (`VAPID_PRIVATE_KEY` never leaked), auth ownership `403`, missing keys `503`, factual wicket & run-out notification builder, duplicate slot suppression, `410` auto-disable, and `429` bounded retry          | Deterministic Vitest suite (mocked sender/repo)              |
| `npm run test:voice`                  | SpeechRecognition support & unsupported fallback, privacy notice before mic start, interim & editable final transcript, duplicate event guard, `not-allowed`/`no-speech` error handling, language switching, cricket overs/decimal TTS formatting, and unmount abort | Deterministic Vitest + RTL suite with Web Speech API doubles |
| `apps/frontend/src/test/Pwa.test.tsx` | VAPID key Uint8Array encoding, SW notification URL open-redirect sanitization, push expiry check, OfflineBanner & EmptyState rendering                                                                                                                               | Deterministic Vitest + RTL suite                             |
| `npm run test:pwa:offline`            | Real production Vite build + Chrome Service Worker activation, `manifest.webmanifest`, PNG dimensions (`192x192`, `512x512`), `/sw.js`, IndexedDB persistence, real browser offline reload recovery                                                                  | Playwright production E2E suite                              |
| `npm run test:push:integration`       | Real PostgreSQL `push_subscriptions` + `notification_deliveries` unique/ownership constraints & atomic `WICKET_NOTIFICATION_REQUESTED` outbox insertion                                                                                                              | Requires running PostgreSQL & Redis                          |

## Browser & Platform Compatibility Matrix

| Platform / Browser                        | Web Push Notifications (B1)                     | Installable PWA & Offline Scorecard (B2)                    | Voice Input / TTS (B3)                                                         |
| :---------------------------------------- | :---------------------------------------------- | :---------------------------------------------------------- | :----------------------------------------------------------------------------- |
| Desktop Chrome / Edge (HTTPS / localhost) | Full support (`PushManager` + VAPID)            | Full support (`beforeinstallprompt` + SW + IndexedDB)       | Full `webkitSpeechRecognition` + `speechSynthesis`                             |
| Desktop Firefox                           | Supported (`updates.push.services.mozilla.com`) | SW + IndexedDB offline scorecard (no `beforeinstallprompt`) | `speechSynthesis` supported; `SpeechRecognition` typically off/disabled        |
| Android Chrome (HTTPS)                    | Full support                                    | Full support (`standalone` install + SW)                    | Full Chrome SpeechRecognition + TTS                                            |
| iOS / iPadOS Safari (16.4+, HTTPS)        | Supported **only after** Add to Home Screen     | Manual Share -> Add to Home Screen + SW + IndexedDB         | Partial `SpeechRecognition` (varies by locale/OS); `speechSynthesis` supported |

## Interactive Verification Checklists (Real Device / Hardware Permissions)

1. **Operating-System Wicket Push:** Configure valid `VAPID_*` keys (`npm run push:generate-keys`), start PostgreSQL + Redis + Backend + Simulator + Worker over localhost/HTTPS, sign in, open Settings -> Enable wicket alerts -> allow OS permission -> click **Send test alert** (or wait for simulated wicket) while tab is backgrounded/closed, then click OS notification to verify match focus/navigation.
2. **Real Microphone Speech Recognition:** Open `/match/demo/ask` on Chrome/Edge over HTTPS or localhost, click the microphone button, allow microphone access, speak _"Who is the top scorer?"_ or switch to Hindi/Telugu on supported devices, edit if needed, submit, and click **Listen to answer**.
