# Installable PWA & Offline Scorecard Architecture (B2)

Krikbuzz Live is an installable Progressive Web Application using `vite-plugin-pwa` (`injectManifest` strategy) and typed IndexedDB offline persistence (`krikbuzz-live`).

## PWA Offline Data Flow

```mermaid
flowchart LR
    Online["Live WS & REST APIs"] -->|"Debounced Batch Sync"| IDB[("IndexedDB (krikbuzz-live)")]
    SW["Service Worker (sw.ts)"] -->|"CacheFirst Assets / SPA Navigation Shell"| Cache["Workbox Precached App Shell"]
    API["/api/auth/*, /api/admin/*, /api/notifications/*, /ws"] -.->|"Explicitly Excluded"| Cache
    ColdStart["App Opened While Offline"] -->|"HTML + JS Shell from SW"| SW
    ColdStart -->|"Snapshot & Scorecard"| IDB
```

## Reconnection & Recovery Flow

```mermaid
sequenceDiagram
    participant App as "Frontend (useMatchSocket)"
    participant IDB as "IndexedDB (krikbuzz-live)"
    participant API as "Backend REST & Native WS"

    App->>IDB: "Cold-start hydrate (lastProcessedSeq = 118)"
    Note over App: "Show Offline Banner + disable online-only actions"
    App->>App: "Browser fires online event"
    App->>API: "Connect WS /ws?matchId=demo&since=118 + refresh snapshot"
    API-->>App: "Replay seq 119..121 + current innings/cycle state"
    App->>IDB: "Monotonic persist updated snapshot (seq = 121)"
    Note over App: "Switch status to LIVE cleanly"
```

## Caching & Security Rules

- **Service Worker (`apps/frontend/src/sw.ts`):** Single coordinated worker registered on startup in production builds (`dist/sw.js`). Handles Workbox precaching, static asset caching, offline SPA navigation fallback (`/index.html`), non-intrusive updates (`SKIP_WAITING`), and `push` / `notificationclick` handlers.
- **Strict Exclusions:** Navigation route denylist excludes `/api/`, `/ws`, and `/sw.js` so API routes and WebSocket upgrades never fall back to `index.html`. Auth, admin, prediction, chat, and notification endpoints are never cached by the service worker.
- **Typed IndexedDB (`apps/frontend/src/pwa/offlineDatabase.ts`):** Stores bounded JSON-safe snapshots, scorecards, up to `200` recent deliveries per cycle (max 5 cycles retained), innings summaries, and match metadata. Passwords, JWT tokens, and private subscription keys are never written to IndexedDB.
- **Monotonic Cursor & Freshness Metadata:** Writes check `(cycle, lastProcessedSeq)` so delayed async writes never overwrite newer state, while `ScorecardPage` displays explicit timestamps and warns if the saved full scorecard lags behind the latest scoreboard `seq`.
- **Disabled Offline Actions:** Predictions, Fan Chat, Login, Signup, Ask the Match, and Push registration are explicitly disabled with non-blocking notices when offline; time-sensitive predictions are never queued.
