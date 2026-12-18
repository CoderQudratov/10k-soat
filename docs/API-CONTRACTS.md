# 10K SOAT — REST API Contracts (`/api/v1`)

## 1. Conventions

- **Base URL:** `/api/v1` (except `GET /health`, `GET /health/ready`, `GET /docs`, `GET /docs-json`).
- **Content-Type:** `application/json; charset=utf-8`.
- **Success Envelope:**
  ```json
  {
    "data": { ... },
    "meta": {
      "nextCursor": "...",
      "hasMore": true
    }
  }
  ```
- **Error Envelope:**
  ```json
  {
    "error": {
      "code": "CONFLICT",
      "message": "An active focus session already exists",
      "statusCode": 409,
      "details": { "activeSessionId": "..." },
      "requestId": "req-uuid",
      "timestamp": "2026-12-18T12:00:00.000Z"
    }
  }
  ```
- **Idempotency:** Mutating endpoints for sessions, manual logs, and sync support `idempotencyKey` in body and/or `Idempotency-Key` header.
- **Pagination:** Cursor-based (`?cursor=<id>&limit=20`, `1 <= limit <= 100`).

---

## 2. Endpoint Inventory

### Health & Docs
- `GET /health` — Liveness probe (`200`)
- `GET /health/ready` — Readiness probe verifying PostgreSQL (`200` / `503`)
- `GET /docs` — Swagger UI
- `GET /docs-json` — OpenAPI 3.0 JSON specification

### 1. Auth (`/api/v1/auth`)
- `POST /auth/register` (`201`) — Register account, create default profile/settings, issue access & refresh tokens + email verification token.
- `POST /auth/login` (`200`) — Authenticate with email + password, bind optional `device`, issue token pair.
- `POST /auth/refresh` (`200`) — Rotate refresh token; detects reuse and revokes token family on replay.
- `POST /auth/logout` (`200`) — Revoke current `AuthSession`.
- `POST /auth/logout-all` (`200`) — Revoke all `AuthSession`s for the current user.
- `GET /auth/sessions` (`200`) — List active sessions for the current user.
- `DELETE /auth/sessions/:id` (`204`) — Revoke a specific session.
- `POST /auth/verify-email/request` (`200`) — Issue fresh email verification token.
- `POST /auth/verify-email/confirm` (`200`) — Verify email with token.
- `POST /auth/password-reset/request` (`200`) — Issue password reset token (always returns 200 to prevent account enumeration).
- `POST /auth/password-reset/confirm` (`200`) — Reset password with token and revoke all existing sessions.

### 2. Users & Devices (`/api/v1/users`)
- `GET /users/me` (`200`) — Account overview (`user`, `profile`, `settings`).
- `PATCH /users/me` (`200`) — Update account metadata.
- `DELETE /users/me` (`204`) — Soft-delete user account & revoke sessions.
- `GET /users/me/devices` (`200`) — List registered devices.
- `POST /users/me/devices` (`201` / `200`) — Upsert device registration (`deviceIdentifier`, `platform`, `name`, `pushToken`, `appVersion`).
- `DELETE /users/me/devices/:id` (`204`) — Remove device.

### 3. Profiles (`/api/v1/profiles`)
- `GET /profiles/me` (`200`)
- `PATCH /profiles/me` (`200`) — Update `displayName`, `username`, `bio`, `timezone` (validated IANA zone), `locale`.

### 4. Settings (`/api/v1/settings`)
- `GET /settings` (`200`)
- `PATCH /settings` (`200`)

### 5. Skills (`/api/v1/skills`)
- `GET /skills/categories` (`200`) — Curated categories & subcategories.
- `GET /skills/catalog` (`200`) — Searchable canonical skill catalog.
- `GET /skills` (`200`) — User's tracked skills with computed mastery progress (`@10k-soat/domain`).
- `POST /skills` (`201`) — Create/track a new skill with custom `targetHours` (default `10000`).
- `GET /skills/:id` (`200`) — Detailed skill view + progress + milestones.
- `PATCH /skills/:id` (`200`) — Update `customName`, `targetHours`, `colorHex`, `status`.
- `DELETE /skills/:id` (`204`) — Soft-delete user skill (preserves historical sessions).

### 6. Goals (`/api/v1/goals`)
- `GET /goals` (`200`)
- `GET /goals/progress` (`200`) — Current period progress for all active goals.
- `POST /goals` (`201`)
- `PATCH /goals/:id` (`200`)
- `DELETE /goals/:id` (`204`)

### 7. Focus Sessions (`/api/v1/focus-sessions`)
- `GET /focus-sessions/active` (`200`) — Active/paused session with live computed durations (`null` if none).
- `POST /focus-sessions/start` (`201`) — Start session (idempotent; 409 if active session already exists).
- `POST /focus-sessions/:id/pause` (`200`)
- `POST /focus-sessions/:id/resume` (`200`) — Resume (supports cross-device handoff via `deviceId`).
- `POST /focus-sessions/:id/break/start` (`200`)
- `POST /focus-sessions/:id/break/end` (`200`)
- `POST /focus-sessions/:id/complete` (`200`) — Atomic completion & rollup transaction.
- `POST /focus-sessions/:id/abandon` (`200`)
- `POST /focus-sessions/:id/discard` (`200`)
- `POST /focus-sessions/manual` (`201`) — Log offline/manual completed session with overlap detection.
- `GET /focus-sessions` (`200`) — Cursor-paginated history with filters (`userSkillId`, `status`, `mode`, `from`, `to`).
- `GET /focus-sessions/:id` (`200`) — Session details + event log.

### 8. Practice Journal (`/api/v1/journal`)
- `GET /journal` (`200`) — Cursor-paginated entries filtered by `userSkillId`, `focusSessionId`, `tag`, `from`, `to`.
- `POST /journal` (`201`)
- `GET /journal/:id` (`200`)
- `PATCH /journal/:id` (`200`)
- `DELETE /journal/:id` (`204`) — Soft-delete entry.

### 9. Analytics (`/api/v1/analytics`)
- `GET /analytics/overview` (`200`) — Total hours, active skills, streak, 7d/30d totals, top skills.
- `GET /analytics/skills/:userSkillId` (`200`) — Mastery curve, mode distribution, weekly trend, projected completion.
- `GET /analytics/trends` (`200`) — Daily/weekly time series (`days=30` default).

### 10. Calendar (`/api/v1/calendar`)
- `GET /calendar/heatmap` (`200`) — Daily activity intensity grid (`from`, `to`).
- `GET /calendar/day/:date` (`200`) — Sessions, per-skill breakdown, and journal entries for `YYYY-MM-DD`.

### 11. Streaks (`/api/v1/streaks`)
- `GET /streaks` (`200`) — Global & per-skill streaks with live timezone-evaluated `ACTIVE` / `AT_RISK` / `BROKEN` status.

### 12. Achievements (`/api/v1/achievements`)
- `GET /achievements` (`200`) — Full catalog merged with user's unlock status and progress.

### 13. Notifications (`/api/v1/notifications`)
- `GET /notifications` (`200`) — Cursor-paginated inbox + `unreadCount`.
- `PATCH /notifications/:id/read` (`200`)
- `POST /notifications/read-all` (`200`)

### 14. Synchronization (`/api/v1/sync`)
- `POST /sync/push` (`200`) — Batch idempotent offline mutations with per-item receipts (`APPLIED`, `DUPLICATE`, `CONFLICT`, `REJECTED`).
- `GET /sync/pull` (`200`) — Cursor delta feed (`skills`, `goals`, `sessions`, `journals`, `streaks`, `achievements`, `notifications`) + `serverTimestamp`.
