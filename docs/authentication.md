# Authentication and Role-Based Authorization

## Architecture Overview

Krikbuzz Live implements stateless **Bearer JWT** authentication backed by **PostgreSQL** (`users` table), **Argon2id** password hashing, and **Redis** for distributed rate limiting and server-side token revocation (`jti`).

---

## Sequence Diagrams

### 1. Signup Flow

```mermaid
sequenceDiagram
    actor User
    participant FE as React + Zustand
    participant RL as Redis Rate Limiter
    participant API as Express AuthController
    participant DB as PostgreSQL (Prisma)

    User->>FE: Submit name, email, password
    FE->>API: POST /api/auth/signup
    API->>RL: Check signup IP limit (10 / 60s)
    RL-->>API: Allowed
    API->>API: Zod validation + email normalization + Argon2id hash
    API->>DB: INSERT users (role = FAN)
    alt Duplicate email (P2002 / users_email_lower_uq)
        DB-->>API: Unique violation
        API-->>FE: HTTP 409 EMAIL_ALREADY_EXISTS
    else Created
        DB-->>API: PublicUser
        API->>API: Sign HS256 JWT (sub, role, jti, iss, aud)
        API-->>FE: HTTP 201 { token, user }
        FE->>FE: Store token + user in memory (Zustand)
    end
```

### 2. Login Flow

```mermaid
sequenceDiagram
    actor User
    participant FE as React + Zustand
    participant RL as Redis Rate Limiter
    participant API as Express AuthService
    participant DB as PostgreSQL (Prisma)

    User->>FE: Submit email + password
    FE->>API: POST /api/auth/login
    API->>RL: Check IP & hashed-email limits (10 / 60s)
    API->>DB: SELECT user by normalized email
    alt User missing
        API->>API: Dummy Argon2id verification
        API-->>FE: HTTP 401 INVALID_CREDENTIALS
    else Password invalid
        API-->>FE: HTTP 401 INVALID_CREDENTIALS
    else Account disabled
        API-->>FE: HTTP 401 ACCOUNT_DISABLED
    else Authenticated
        API->>DB: UPDATE last_login_at (and rehash if needed)
        API-->>FE: HTTP 200 { token, user }
    end
```

### 3. Protected Request Authentication

```mermaid
sequenceDiagram
    participant FE as Axios Client
    participant MW as authenticate + authorize
    participant Redis as Redis Revocation
    participant DB as PostgreSQL (Prisma)
    participant Handler as Route Handler

    FE->>MW: Request with Authorization: Bearer <token>
    MW->>MW: Verify HS256 JWT signature, iss, aud, exp, jti
    MW->>Redis: EXISTS auth:revoked:<jti>
    alt Revoked
        Redis-->>MW: 1
        MW-->>FE: HTTP 401 TOKEN_REVOKED
    else Active token
        Redis-->>MW: 0
        MW->>DB: SELECT id, name, email, role, is_active FROM users
        MW->>MW: Attach req.user with current DB role
        MW->>Handler: Authorize role & execute
    end
```

### 4. Logout and Token Revocation

```mermaid
sequenceDiagram
    actor User
    participant FE as Zustand + Axios
    participant API as POST /api/auth/logout
    participant Redis as Redis

    User->>FE: Click Logout
    FE->>API: POST /api/auth/logout (Bearer token)
    API->>Redis: SET auth:revoked:<jti> "1" EX <remaining-ttl>
    alt Redis write succeeds
        Redis-->>API: OK
        API-->>FE: HTTP 200 { message: "Logged out successfully" }
        FE->>FE: Clear in-memory session
    else Redis unavailable
        API-->>FE: HTTP 503 AUTH_SERVICE_UNAVAILABLE
        FE->>FE: Clear local session & warn remote sign-out unconfirmed
    end
```

---

## Endpoints Contract

### `POST /api/auth/signup`

- **Request:** `{ "name": "Uday Kiran", "email": "uday@example.com", "password": "ExamplePassword123!" }`
- **Response (`201 Created`):**
  ```json
  {
    "token": "<jwt-token>",
    "user": {
      "id": "<uuid>",
      "name": "Uday Kiran",
      "email": "uday@example.com",
      "role": "fan",
      "createdAt": "2026-12-22T17:00:00.000Z"
    }
  }
  ```
- Rejects privileged fields (`role`, `isAdmin`, `isActive`, `passwordHash`, `permissions`) with HTTP `400`.
- Maps duplicate and case-insensitive duplicate emails to HTTP `409 EMAIL_ALREADY_EXISTS`.

### `POST /api/auth/login`

- **Request:** `{ "email": "uday@example.com", "password": "ExamplePassword123!" }`
- **Response (`200 OK`):** `{ "token": "<jwt-token>", "user": { ... } }`
- Returns identical HTTP `401 INVALID_CREDENTIALS` for wrong password and nonexistent email.

### `GET /api/auth/me`

- **Header:** `Authorization: Bearer <token>`
- **Response (`200 OK`):** `{ "user": { "id": "...", "name": "...", "email": "...", "role": "fan", "createdAt": "..." } }`

### `POST /api/auth/logout`

- **Header:** `Authorization: Bearer <token>`
- **Response (`200 OK`):** `{ "message": "Logged out successfully" }`

### `POST /api/matches/:id/simulate` (Admin Authorization Boundary)

- **Header:** `Authorization: Bearer <admin-token>`
- **Module 3 behavior:** Guest → `401`, Fan → `403 FORBIDDEN`, Admin → temporary `501 NOT_IMPLEMENTED` (the actual cricket simulation engine connects in Module 4).

---

## Password Hashing & Policy

- **Algorithm:** Argon2id (`memoryCost: 19456` KiB, `timeCost: 2`, `parallelism: 1`) with unique per-password cryptographic salts via `argon2`.
- **Policy:** Production default minimum length is **15 characters** (`AUTH_PASSWORD_MIN_LENGTH=15`, max `128`). For external evaluator demos requiring shorter passwords, explicitly set `AUTH_PASSWORD_MIN_LENGTH=8` and `VITE_AUTH_PASSWORD_MIN_LENGTH=8`. Passwords are never trimmed so passphrases with spaces are preserved.
- **Rehashing:** `needsRehash()` upgrades older hashes transparently upon successful login.

---

## JWT Claims & Verification

- **Algorithm:** Strictly `HS256` with `JWT_SECRET` (minimum 32 bytes; no weak default fallback).
- **Generate a development secret:**
  ```powershell
  node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
  ```
- **Claims:** `sub` (user UUID), `role`, `jti` (UUID), `iss` (`krikbuzz-live`), `aud` (`krikbuzz-web`), `iat`, `exp` (default `1h`).
- **Role freshness:** `authenticate` always queries PostgreSQL for the user's current `role` and `isActive` status—never trusting a stale JWT role claim alone.

---

## Permission Matrix

| Capability                                   | Guest   | Fan     | Admin                          |
| -------------------------------------------- | ------- | ------- | ------------------------------ |
| `GET /api/health` & `/api/ready`             | Allowed | Allowed | Allowed                        |
| Public homepage / scoreboard                 | Allowed | Allowed | Allowed                        |
| `POST /api/auth/signup` & `/login`           | Allowed | Allowed | Allowed                        |
| `GET /api/auth/me` & `POST /api/auth/logout` | 401     | Allowed | Allowed                        |
| `POST /api/matches/:id/simulate`             | 401     | 403     | Allowed (`501` until Module 4) |

---

## Rate Limiting & Redis Availability

- Implemented with atomic Redis Lua `INCR` + `EXPIRE`:
  - `POST /api/auth/login`: `10` requests / `60s` per IP **and** per SHA-256 hashed normalized email (`auth:rl:login:ip:*`, `auth:rl:login:acct:*`).
  - `POST /api/auth/signup`: `10` requests / `60s` per IP (`auth:rl:signup:ip:*`).
- Exceeding limits returns HTTP `429 RATE_LIMIT_EXCEEDED` with a `Retry-After` header.
- `/api/health`, public match routes, WebSockets, and static assets are never blocked by auth rate limits.
- If Redis is unavailable, protected endpoints (`authenticate`), `logout`, and rate-limited auth endpoints fail closed with HTTP `503 AUTH_SERVICE_UNAVAILABLE` rather than bypassing security checks. `docker-compose.yml` enables Redis AOF persistence (`--appendonly yes`) so revocations survive container restarts.

---

## Administrator Provisioning

Administrator accounts cannot be created via public signup. Use the explicit CLI script:

```powershell
$env:ADMIN_NAME = "Match Admin"
$env:ADMIN_EMAIL = "admin@example.com"
$env:ADMIN_PASSWORD = "ReplaceWithStrongAdminPassphrase!"
npm run db:seed:admin
```

- Refuses to silently promote an existing `FAN` account.
- Skips idempotently without overwriting the password if the `ADMIN` account already exists.

---

## Frontend Session Persistence & Interceptors

- Access tokens are stored **strictly in Zustand memory** (never `localStorage`, `sessionStorage`, or URL query parameters). Reloading the browser tab clears memory and requires signing in again until refresh tokens are introduced in a future module.
- Axios attaches `Authorization: Bearer <token>` only to intended application API URLs, clears invalid sessions on protected `401` responses (never on failed `/login` attempts), preserves sessions on `403`, and formats `429`/`503`/network errors.

---

## PowerShell API Verification Examples

```powershell
# 1. Signup
$signupBody = @{
  name = "Fan Demo"
  email = "fandemo@example.com"
  password = "DemoPassphrase15!"
} | ConvertTo-Json

$signup = Invoke-RestMethod -Method Post -Uri "http://localhost:5000/api/auth/signup" -ContentType "application/json" -Body $signupBody
$token = $signup.token

# 2. Current User
Invoke-RestMethod -Method Get -Uri "http://localhost:5000/api/auth/me" -Headers @{ Authorization = "Bearer $token" }

# 3. Admin-only simulation boundary as Fan (expects HTTP 403)
Invoke-WebRequest -Method Post -Uri "http://localhost:5000/api/matches/demo/simulate" -Headers @{ Authorization = "Bearer $token" }

# 4. Logout (revokes token in Redis)
Invoke-RestMethod -Method Post -Uri "http://localhost:5000/api/auth/logout" -Headers @{ Authorization = "Bearer $token" }
```

---

## Error Codes

`VALIDATION_ERROR` (`400`), `INVALID_CREDENTIALS` (`401`), `AUTHENTICATION_REQUIRED` (`401`), `INVALID_TOKEN` (`401`), `TOKEN_EXPIRED` (`401`), `TOKEN_REVOKED` (`401`), `ACCOUNT_DISABLED` (`401`), `FORBIDDEN` (`403`), `EMAIL_ALREADY_EXISTS` (`409`), `RATE_LIMIT_EXCEEDED` (`429`), `AUTH_SERVICE_UNAVAILABLE` (`503`), `INTERNAL_SERVER_ERROR` (`500`).

---

## Testing Commands

- `npm run test` — Backend unit tests + Shared tests + Contract tests + Frontend RTL tests
- `npm run test:auth` — Backend auth unit tests (`auth.test.ts`)
- `npm run test:auth:integration` — Backend PostgreSQL + Redis auth integration tests (`auth.integration.test.ts`)
- `npm run test:db` — All PostgreSQL & Redis integration tests

---

## Known Limitations & Future Refresh Tokens

- No refresh tokens or HTTP-only cookie rotation yet (browser reloads clear the in-memory JWT). Adding opaque rotating refresh tokens stored hashed in PostgreSQL with an HTTP-only `SameSite=Lax` cookie can enable seamless reload persistence in a future hardening pass without changing the Bearer `/api` contract.
