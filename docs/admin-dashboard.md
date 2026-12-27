# Krikbuzz Live — Module 13 Administrator Dashboard

## Architecture & Security Model

- **Roles**: `FAN` and `ADMIN` (public signup strictly creates `FAN`; admin provisioning uses `npm run db:seed:admin`).
- **RBAC Enforcement**: Every `/api/admin/*` route requires `authenticate` (valid JWT verification, token revocation check, PostgreSQL user lookup confirming `isActive === true`) followed by `authorize('admin')`.
- **Token Rejection on Suspension**: When an administrator suspends a `FAN` user (`PATCH /api/admin/users/:id/status`), `users.is_active` is updated transactionally and `AdminAuditLog` records the action. Existing JWTs for that user are immediately rejected with `401 ACCOUNT_DISABLED` by `authenticate`.
- **Safety Guardrails**: Administrators cannot suspend their own account (`400 SELF_SUSPENSION_FORBIDDEN`) or another administrator account (`403 ADMIN_SUSPENSION_FORBIDDEN`). The mandatory continuous `demo` simulation engine has zero pause/stop/reset controls.

## Database Schema & Migration

Migration: `packages/database/prisma/migrations/20261227120000_module13_admin_dashboard/migration.sql`

- **`admin_audit_logs`**: Immutable audit records (`admin_id`, `action`, `target_type`, `target_id`, `reason`, `metadata`, `status`, `created_at`).
- **`chat_messages` soft-hide metadata**: `hidden_by_admin_id`, `hidden_reason`, `hidden_at` (paired with `deleted_at` and `CHAT_MESSAGE_HIDDEN` `OutboxEvent` broadcasting so hidden messages vanish immediately on connected clients and stay hidden on reload/reconnect).
- **Non-PII AI Telemetry Tables**: `chat_moderation_logs` and `ask_query_logs` persist status, source, latency, category/intent, and token counts across backend restarts and scaled instances without storing raw abusive text or raw user questions.

## Implemented Admin API Endpoints

| Endpoint                                    | Purpose                                                                                                      |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `GET /api/admin/overview?range=1h\|24h\|7d` | Platform KPIs, 6-service health checks, live match snapshot, Recharts time-series analytics, recent activity |
| `GET /api/admin/matches`                    | All match summaries + continuous simulator lag/health                                                        |
| `POST /api/matches/:id/simulate`            | Audited manual ball simulation (`MANUAL_SIMULATE`)                                                           |
| `GET /api/admin/users`                      | Paginated, searchable, filterable & sortable users table + KPIs                                              |
| `GET /api/admin/users/:id`                  | Detailed user participation history & audit trail                                                            |
| `PATCH /api/admin/users/:id/status`         | Transactional user suspension/reactivation with required suspension reason                                   |
| `GET /api/admin/chat/messages`              | Paginated live/hidden chat stream                                                                            |
| `GET /api/admin/chat/moderation`            | Cross-instance moderation KPIs & category breakdown                                                          |
| `PATCH /api/admin/chat/messages/:id/hide`   | Transactional chat soft-hide + Redis/WS `chat_hidden` broadcast + audit entry                                |
| `GET /api/admin/predictions/overview`       | Read-only cycle KPIs, bucket distribution (`0-5`, `6-10`, `11+`), top leaderboard                            |
| `GET /api/admin/predictions`                | Filterable prediction settlement feed                                                                        |
| `GET /api/admin/predictions/overs`          | Over lifecycle & prediction scoring breakdown                                                                |
| `GET /api/admin/realtime/metrics`           | Multi-instance Redis-aggregated WebSocket metrics (`backend-a`, `backend-b`, `single-instance-fallback`)     |
| `GET /api/admin/ai/commentary/metrics`      | Grounded AI commentary coverage, fallback/retry queue & token metrics                                        |
| `GET /api/admin/ai/ask/metrics`             | Ask the Match persisted outcomes, intent distribution & latency                                              |
| `GET /api/admin/ai/summary/metrics`         | Innings summary 3-highlight compliance, fallback & latency telemetry                                         |
| `GET /api/admin/push/metrics`               | VAPID configuration state & push delivery counts                                                             |
| `GET /api/admin/audit-logs`                 | Read-only filterable audit log table                                                                         |

## Frontend Admin Routes (`/admin/*`)

Nested inside responsive collapsible `AdminLayout` (`apps/frontend/src/components/admin/AdminLayout.tsx`), protected by `AdminRoute`, lazy-loaded via `React.lazy` + `Suspense`, and polling cleanly only when the browser tab is visible:

1. `/admin` — Overview Dashboard
2. `/admin/matches` — Match Management & Manual Simulator Controls
3. `/admin/users` — User Management & Account Status Enforcement
4. `/admin/chat` — Chat Moderation & Soft-Hide Controls
5. `/admin/predictions` — Predictions & Leaderboard Monitoring
6. `/admin/realtime` — Multi-Instance WebSocket Monitoring
7. `/admin/ai` — AI Services Monitoring (Commentary, Ask, Moderation, Summaries)
8. `/admin/notifications` — Web Push Monitoring
9. `/admin/logs` — Administrator Audit Logs
