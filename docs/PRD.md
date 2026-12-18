# 10K SOAT — Product Requirements Document (PRD)

## 1. Product Vision & Mission

**10K SOAT** is a cross-platform skill mastery and deliberate practice tracking platform built for learners, engineers, musicians, designers, athletes, and lifelong practitioners.

Its mission is to help users systematically develop deep capability by:
- Defining explicit skills with customizable mastery targets (default: `10,000` hours).
- Tracking **only actual focused practice time** via a resilient, multi-mode Focus Timer Engine.
- Capturing structured learning outcomes and reflection notes in a Practice Journal.
- Measuring consistency through timezone-aware streaks, daily/weekly goals, heatmaps, and milestone achievements.
- Synchronizing seamlessly across Web and Mobile under a single unified account.

> **Core Product Principle:** `10,000` hours is a customizable tracking benchmark—not a scientific guarantee of mastery. Users can set any target between `1` and `100,000` hours per skill (e.g., 100h for a tool, 1,000h for conversational fluency, 10,000h for lifelong craft).

---

## 2. Target User Personas

1. **The Deliberate Learner (e.g., Software Engineer / Student)**
   - Tracks 2–4 core skills simultaneously (e.g., Rust, System Design, Technical Writing).
   - Uses Deep Work (50/10) or Pomodoro (25/5) on desktop Web during workdays and reviews progress/streaks on Mobile.
   - Wants accurate reflection notes tied to each session.
2. **The Offline Practitioner (e.g., Musician / Athlete)**
   - Practices in studios, rehearsal rooms, or gyms with intermittent or zero connectivity.
   - Needs offline timer execution, manual session logging, and conflict-safe synchronization when back online.
3. **The Consistency Builder**
   - Motivated by daily/weekly practice goals, GitHub-style activity heatmaps, streaks, and progressive skill levels.
   - Switches between Web and Mobile mid-week without losing active session state or double-counting hours.

---

## 3. Core User Journeys

1. **Onboarding & Account Setup**
   - Register with email/password -> receive verification token -> create initial profile & IANA timezone -> choose or create first skill (default 10,000h or custom target) -> optionally set a daily goal (e.g., 60 min/day).
2. **Focused Practice Execution (Cross-Device Resilient)**
   - User starts a session (`POMODORO`, `DEEP_WORK`, `FLOWTIME`, `STOPWATCH`, or `CUSTOM`) on Web.
   - Server records authoritative `STARTED` event and enforces single active session per user.
   - User refreshes browser or switches to Mobile -> client hydrates active session from `/focus-sessions/active` using server event timestamps (`DEVICE_SWITCHED` event on resume/handoff).
   - User pauses for an interruption (`PAUSED` -> `RESUMED`) or takes a break (`BREAK_STARTED` -> `BREAK_ENDED`).
   - User completes session -> server atomically calculates `focusedSeconds` (excluding pauses & breaks), splits duration across local midnight if needed, updates `UserSkill`, `DailyActivity`, `DailySkillActivity`, `Streak`, `Achievement`, `Notification`, and `AuditLog`.
3. **Offline Practice & Synchronization**
   - Mobile device goes offline, creates a manual/offline practice session and a journal entry with client-generated `idempotencyKey` and `clientMutationId`.
   - Upon reconnection, client executes `POST /sync/push` -> server validates overlaps and idempotency -> returns per-mutation receipts (`APPLIED`, `DUPLICATE`, `CONFLICT`, `REJECTED`) -> client pulls delta state via `GET /sync/pull`.
4. **Long-Term Analytics & Review**
   - User inspects overall mastery progress, rolling 30-day velocity, projected target completion date, calendar heatmap, and journal history filtered by skill or date range.

---

## 4. Functional Requirements

| ID | Area | Requirement |
| --- | --- | --- |
| FR-1 | Authentication | Email/password registration, sign-in, JWT access + rotating refresh tokens with reuse detection, session revocation, email verification, password reset. |
| FR-2 | Profiles & Settings | Manage display name, username, bio, IANA timezone, preferred focus mode, Pomodoro defaults, daily target minutes, notification preferences. |
| FR-3 | Skills & Catalog | Browse curated categories/skills; add system or custom `UserSkill` with customizable `targetHours` (`1..100,000`, default `10000`); archive/soft-delete. |
| FR-4 | Mastery Goals | Create/update/complete/pause `DAILY`, `WEEKLY`, `MONTHLY`, or `TOTAL_HOURS` goals globally or per skill; track deterministic completion %. |
| FR-5 | Focus Timer Engine | Support `POMODORO`, `DEEP_WORK`, `FLOWTIME`, `STOPWATCH`, `CUSTOM`. Event-sourced timestamps; no per-second DB writes; single active session across devices; manual logging with overlap prevention. |
| FR-6 | Practice Journal | Create/edit/delete reflection notes (`title`, `notes`, `outcomes`, `moodRating`, `energyRating`, `tags`), optionally linked 1:1 to a `FocusSession`. |
| FR-7 | Streaks & Activity | Aggregate `DailyActivity` and `DailySkillActivity` per user's local calendar date; compute global and per-skill streaks (`ACTIVE`, `AT_RISK`, `BROKEN`). |
| FR-8 | Achievements | Deterministic evaluation of hour milestones, streak lengths, session counts, skill counts, and journal entries; persist unlocked badges & notify user. |
| FR-9 | Analytics & Calendar | Overview metrics, per-skill breakdown, daily/weekly trends, year/range calendar heatmap, and single-day activity drill-down. |
| FR-10 | Sync & Devices | Device registration (`WEB`, `IOS`, `ANDROID`), idempotent batch push, cursor-based delta pull, conflict detection and reporting. |

---

## 5. Non-Functional Requirements

- **Accuracy & Determinism:** Time and mastery calculations live in pure shared domain code (`@10k-soat/domain`), deterministic and tested independently of DB/HTTP.
- **Data Integrity:** PostgreSQL transactions + `CHECK` constraints + partial unique indexes prevent negative durations and concurrent active sessions.
- **Security:** `scrypt` password hashing with constant-time verification and unknown-email timing-leak mitigation; HS256 JWT secrets >= 32 bytes; strict input validation via Zod 4; user-scoped ownership enforcement; Helmet + CORS allowlist + rate limiting; audit logs on critical operations.
- **Performance:** Zero per-second DB writes during active timers; pre-aggregated `DailyActivity` / `DailySkillActivity` tables for instant calendar heatmaps and analytics.
- **Portability:** Compatible with standard PostgreSQL 16+ locally and Neon Serverless PostgreSQL (`DATABASE_URL` pooled + `DIRECT_URL` direct).

---

## 6. Assumptions & Trade-Offs

1. **Event-Sourced Session Lifecycle vs. Per-Second Heartbeats:**
   - *Decision:* Store discrete state-transition events (`FocusSessionEvent`) and compute durations server-side on read/complete.
   - *Trade-off:* Eliminates database write amplification and works naturally offline, at the cost of requiring clients to sync discrete transitions and capping abandoned/forgotten sessions at a 16-hour sanity ceiling.
2. **Pre-Aggregated Daily Tables vs. Raw `SUM()` Scans:**
   - *Decision:* Maintain `DailyActivity` and `DailySkillActivity` transactionally on session completion.
   - *Trade-off:* Slightly more complex write path inside a `$transaction`, in exchange for `O(days)` calendar heatmap and streak queries regardless of lifetime session count.
3. **Opaque Rotating Refresh Tokens in PostgreSQL vs. Redis-Only Sessions:**
   - *Decision:* Store hashed refresh tokens in `AuthSession` inside PostgreSQL, keeping Redis optional (`REDIS_URL`).
   - *Trade-off:* Zero mandatory Redis dependency for deployment while retaining instant session revocation and token-reuse detection; Redis can be layered in for multi-instance rate limiting and SSE pub/sub when scaling horizontally.
4. **Design Scope Boundary:**
   - Web (`apps/web`) and Mobile (`apps/mobile`) in this phase are minimal functional verification shells validating auth, skills, timer persistence, and sync. Final visual design and UI/UX polish will be built in a dedicated design phase referencing the supplied visual source of truth.
