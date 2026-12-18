# 10K SOAT — System Architecture

## 1. Monorepo Topology

```
10k-soat/
├── apps/
│   ├── api/                  # NestJS 12 REST API (ESM, Swagger, Prisma 7, Pino)
│   ├── web/                  # Next.js 16 App Router verification shell
│   └── mobile/               # Expo SDK 55 + Expo Router verification shell
├── packages/
│   ├── config/               # Shared TypeScript configs
│   ├── contracts/            # Shared Zod 4 schemas & inferred DTO/API types
│   ├── domain/               # Pure deterministic business logic (timer, mastery, streaks, achievements)
│   ├── database/             # Prisma 7 schema, migrations, pg adapter client, seed
│   └── api-client/           # Shared typed fetch client, token refresh mutex, offline sync queue, timer controller
├── docs/                     # PRD, Architecture, Database ER, Domain Rules, API Contracts, Setup/Deploy
├── .github/workflows/ci.yml  # Automated lint, typecheck, migrate, test, build pipeline
├── turbo.json
└── pnpm-workspace.yaml
```

---

## 2. Application Boundaries & Responsibilities

| Layer | Responsibility | Forbidden |
| --- | --- | --- |
| `@10k-soat/contracts` | Zod 4 validation schemas, API request/response types, error shape types | DB access, HTTP calls, framework imports |
| `@10k-soat/domain` | Deterministic timer math, midnight splitting, mastery levels, streak & achievement evaluation | DB access, `process.env`, HTTP, UI state |
| `@10k-soat/database` | Prisma 7 schema, PostgreSQL migrations, `PrismaPg` pool wrapper, catalog seed | Business rules, HTTP concerns |
| `@10k-soat/api-client` | Typed HTTP transport, single-flight token refresh, offline queue, client wall-clock timer wrapper | Direct DB access, duplicated business formulas |
| `apps/api` (NestJS 12) | Auth/RBAC, validation pipe, transactional orchestration, rate limiting, Swagger, external adapters | UI rendering, client-side timer ticks |
| `apps/web` (Next.js 16) | Web client shell, `localStorage` queue/token adapter, TanStack Query wiring | Duplicating mastery/streak/timer calculations |
| `apps/mobile` (Expo 55) | Mobile client shell, `expo-secure-store` tokens, `NetInfo` + `AsyncStorage` offline queue | Duplicating mastery/streak/timer calculations |

---

## 3. Data Flow: Web, Mobile, Backend & PostgreSQL

### 3.1 Online Focus Session Flow
1. Client generates a UUID `idempotencyKey` and sends `POST /api/v1/focus-sessions/start` with `userSkillId`, `mode`, `deviceId`, and `clientStartedAt`.
2. `apps/api` validates input via `StandardSchemaValidationPipe` + `@10k-soat/contracts`.
3. Inside `prisma.$transaction()`, API checks for an active/paused session (enforced at DB level by partial unique index `idx_focus_sessions_single_active_per_user`). If duplicate `idempotencyKey`, returns the existing session idempotently; if another active session exists, returns `409 Conflict` with `activeSessionId`.
4. Subsequent transitions (`pause`, `resume`, `break/start`, `break/end`) append immutable `FocusSessionEvent` rows and update session `status`/`deviceId` without writing per-second ticks.
5. On `complete`, API loads all session events, invokes `@10k-soat/domain` (`computeSessionDurations`, `splitFocusedIntervalsByLocalDate`, `calculateMasteryProgress`, `calculateStreak`, `evaluateAchievements`), and commits all derived rollups (`FocusSession`, `UserSkill`, `DailyActivity`, `DailySkillActivity`, `Streak`, `UserAchievement`, `Notification`, `AuditLog`) in one atomic PostgreSQL transaction.

### 3.2 Offline-First & Cross-Device Synchronization Flow
1. When offline (or transiently disconnected), Web (`localStorage`) or Mobile (`AsyncStorage` + `NetInfo`) enqueues mutations (`MANUAL_SESSION_CREATE`, `JOURNAL_CREATE`, `JOURNAL_UPDATE`, `USER_SKILL_UPDATE`, etc.) with `clientMutationId`, `idempotencyKey`, and `clientTimestamp`.
2. When connectivity returns, `OfflineSyncQueue.flush()` sends `POST /api/v1/sync/push` in chronological batches.
3. API processes each mutation sequentially with `SyncMutationLog` idempotency lookup:
   - Already seen `clientMutationId` -> `DUPLICATE` receipt (safe retry).
   - Overlapping session interval or stale `version` -> `CONFLICT` receipt with server state details.
   - Valid mutation -> `APPLIED` receipt + server entity ID.
4. Client calls `GET /api/v1/sync/pull?cursor=<iso_timestamp>` to hydrate changes made on other devices and updates its local `SyncCursor`.

---

## 4. Authentication & Session Architecture

- **Password Hashing:** `node:crypto` `scrypt` (`N=16384, r=8, p=1` in runtime, configurable in test harnesses) with per-user 16-byte random salt and `crypto.timingSafeEqual`. Unknown-email logins execute a dummy `scrypt` verification to prevent email-enumeration timing side channels.
- **Tokens:**
  - **Access Token:** Short-lived JWT (default 15 minutes, HS256, secret >= 32 bytes), carrying `sub` (userId), `sid` (authSessionId), and `role`.
  - **Refresh Token:** 48-byte cryptographically random opaque token (`<sessionId>.<secret>`), stored only as a SHA-256 hash in `auth_sessions.refresh_token_hash`.
- **Token Rotation & Reuse Detection:**
  - Every `POST /auth/refresh` atomically rotates `refreshTokenHash` and increments `tokenFamilyVersion`.
  - Presenting a previously rotated/revoked token triggers immediate revocation of the entire token family (`AuthSession.revokedAt = now()`) and logs an `AuditLog` security event (`AUTH_REFRESH_REUSE_DETECTED`).

---

## 5. External Integration Interfaces

All external services are abstracted behind clean NestJS provider interfaces in `apps/api/src/integrations/`:
- **Email (`EmailService`):** Supports `log` (dev/test default, safe structured log without secrets) and `smtp` / `resend` via environment variables (`EMAIL_PROVIDER`, `RESEND_API_KEY`, `SMTP_*`).
- **Push Notifications (`PushService`):** Supports `log` and `expo` (Expo Push API `https://exp.host/--/api/v2/push/send` when `EXPO_ACCESS_TOKEN` is configured).
- **Error Monitoring (`ErrorMonitoringService`):** Hook invoked by `HttpErrorFilter` on 5xx errors; ready for `@sentry/node` when `SENTRY_DSN` is set.
- **Object Storage:** Environment contract (`S3_ENDPOINT`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`) documented for future avatar/attachment uploads.
- **Redis (Optional):** `REDIS_URL` documented for scaling `@nestjs/throttler` storage and multi-instance pub/sub when running >1 API replica.

---

## 6. Scalability, Neon PostgreSQL & Reliability

- **Neon PostgreSQL Dual-URL Pattern:**
  - `DATABASE_URL`: Pooled PgBouncer endpoint (`-pooler`) used by `apps/api` runtime (`@prisma/adapter-pg` + `pg.Pool`).
  - `DIRECT_URL`: Direct unpooled endpoint used exclusively by `prisma migrate` (`packages/database/prisma.config.ts`) and `pg_dump` backups.
- **Backup & Recovery:**
  - On Neon: Point-in-Time Recovery (Instant Restore) + copy-on-write branching before production migrations.
  - On self-hosted Postgres: Automated daily `pg_dump --format=custom` against `DIRECT_URL` + WAL archiving.
- **Health Probes:**
  - `GET /health`: Liveness probe (process up).
  - `GET /health/ready`: Readiness probe executing `SELECT 1` against PostgreSQL.
