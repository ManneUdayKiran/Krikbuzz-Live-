# Web Push Wicket Notifications Architecture (B1)

Krikbuzz Live implements real browser Web Push notifications powered by VAPID authentication, Node.js `web-push`, PostgreSQL transactional outbox guarantees, BullMQ background delivery workers, and a coordinated Service Worker.

## Wicket Notification Delivery Flow

```mermaid
sequenceDiagram
    participant Sim as "Cricket Simulator"
    participant PG as "PostgreSQL (Tx + Outbox)"
    participant Outbox as "WicketNotificationOutboxProcessor"
    participant Q as "BullMQ (krikbuzz-wicket-notifications)"
    participant Worker as "WicketNotificationJobProcessor"
    participant PushSvc as "Browser Push Service (FCM / Mozilla / APNs)"
    participant SW as "Service Worker (sw.ts)"

    Sim->>PG: "Commit wicket ball + WICKET_NOTIFICATION_REQUESTED"
    Outbox->>PG: "Claim outbox row (FOR UPDATE SKIP LOCKED)"
    Outbox->>Q: "Enqueue deterministic job wicket-<ballId>"
    Q->>Worker: "Consume job outside DB transaction"
    Worker->>PG: "Load authoritative wicket & paginate active subscriptions"
    Worker->>PG: "Claim NotificationDelivery slot (subscriptionId, ballId)"
    Worker->>PushSvc: "Send signed VAPID payload (TTL=120s)"
    PushSvc-->>SW: "push event wakes background service worker"
    SW->>SW: "showNotification() with icon, badge & wicket-<matchId>-<seq> tag"
```

## VAPID Setup & Security Controls

- **Key Generation:** Run `npm run push:generate-keys` (`apps/backend/src/scripts/generate-vapid-keys.ts`). Never overwrites existing keys and writes locally to git-ignored `.env.vapid.local` (or `.env` with `--write-env`).
- **Required Variables:** `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` (server-only, redacted in logs, never exposed to frontend), `VAPID_SUBJECT` (`mailto:...` or `https://...`).
- **Multi-Instance Consistency:** Share identical `VAPID_*` credentials across scaled `backend-a`, `backend-b`, and `worker` services.
- **SSRF & Endpoint Allowlist:** `validatePushEndpointUrl()` rejects non-HTTPS schemes, credentials in URLs, private/loopback/link-local IPv4/IPv6 ranges, `.local`/`.internal` hostnames, and untrusted hosts outside `DEFAULT_TRUSTED_PUSH_HOSTS` / `PUSH_TRUSTED_ENDPOINT_HOSTS`.
- **Ownership Protection & Shared Browsers:** `POST /api/notifications/subscribe` derives `userId` strictly from the verified JWT (`authenticate` middleware) and cleanly reconciles shared-browser endpoints without duplicate DB records. `DELETE /api/notifications/subscriptions/:id` rejects cross-account removals with `HTTP 403`.

## Duplicate Suppression & Error Recovery

- Outbox idempotency key: `wicket:<ballId>:notification`.
- BullMQ job ID: `wicket-<ballId>`.
- Per-subscription DB lock: `NotificationDelivery` table with `UNIQUE(subscription_id, ball_id, event_type)`.
- Browser notification collapse tag: `wicket-<matchId>-<seq>`.
- Expired `404`/`410` push responses immediately disable `PushSubscription` (`enabled = false`); `429`/5xx responses trigger bounded exponential retry (`PUSH_JOB_ATTEMPTS=3`, `PUSH_BACKOFF_MS=2000`) while previously `SENT` subscriptions are skipped cleanly on retry.

## Platform Support, HTTPS & Manual Verification

- Web Push requires a secure context (`https://` in production or `http://localhost` locally).
- **Desktop Chrome / Edge / Firefox:** Supported in normal tabs after explicit user consent.
- **Android Chrome:** Supported in tabs and standalone PWA mode.
- **iPhone / iPad (iOS/iPadOS 16.4+):** Requires adding Krikbuzz Live to the Home Screen first; `detectPushBrowserSupport()` detects non-standalone iOS tabs and presents installation instructions rather than broken prompts.
- **Known Limitation:** Actual operating-system notification popup delivery cannot be proved solely by mocked unit tests; verify end-to-end on a live HTTPS deployment or desktop localhost browser with valid VAPID keys.
