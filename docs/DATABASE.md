# 10K SOAT — Database Architecture & ER Diagram

## 1. Entity-Relationship Diagram

```mermaid
erDiagram
    users ||--o{ auth_accounts : has
    users ||--o{ auth_sessions : owns
    users ||--o{ verification_tokens : issues
    users ||--|| user_profiles : has
    users ||--|| user_settings : configures
    users ||--o{ devices : registers
    users ||--o{ user_skills : tracks
    users ||--o{ mastery_goals : sets
    users ||--o{ focus_sessions : records
    users ||--o{ practice_journals : writes
    users ||--o{ daily_activities : aggregates
    users ||--o{ daily_skill_activities : aggregates
    users ||--o{ streaks : maintains
    users ||--o{ user_achievements : earns
    users ||--o{ notifications : receives
    users ||--o{ sync_cursors : tracks
    users ||--o{ sync_mutation_logs : deduplicates
    users ||--o{ audit_logs : generates

    skill_categories ||--o{ skill_subcategories : contains
    skill_categories ||--o{ skills : categorizes
    skill_subcategories ||--o{ skills : refines
    skills ||--o{ user_skills : instantiates

    user_skills ||--o{ mastery_goals : scopes
    user_skills ||--o{ focus_sessions : measures
    user_skills ||--o{ practice_journals : reflects_on
    user_skills ||--o{ daily_skill_activities : summarizes
    user_skills ||--o{ streaks : tracks

    devices ||--o{ auth_sessions : binds
    devices ||--o{ focus_sessions : originates
    devices ||--o{ sync_cursors : checkpoints

    focus_sessions ||--o{ focus_session_events : logs
    focus_sessions ||--o| practice_journals : links_to

    achievements ||--o{ user_achievements : awarded_as
```

---

## 2. Model Inventory & Purpose

### Identity, Sessions & Devices
- **`User` (`users`)**: Core account identity (`id`, `email`, `passwordHash`, `role`, `status`, `emailVerifiedAt`, `deletedAt`). Soft-deleted only (`deletedAt`) to preserve referential integrity and allow grace-period recovery.
- **`AuthAccount` (`auth_accounts`)**: Extensible provider credentials (`EMAIL`, future `GOOGLE`, `APPLE`, `GITHUB`).
- **`AuthSession` (`auth_sessions`)**: Stateful refresh-token family storage (`refreshTokenHash`, `tokenFamily`, `deviceId`, `expiresAt`, `revokedAt`) supporting rotation, reuse detection, and per-device sign-out.
- **`VerificationToken` (`verification_tokens`)**: Hashed single-use expiring tokens for email verification and password reset.
- **`UserProfile` (`user_profiles`)**: Public/personal identity (`displayName`, `username`, `bio`, `avatarUrl`, `timezone` IANA string, `locale`).
- **`UserSettings` (`user_settings`)**: Timer defaults (`defaultFocusMode`, `pomodoroWorkMinutes`, `pomodoroBreakMinutes`, `dailyTargetMinutes`, `weekStartsOn`) and notification toggles.
- **`Device` (`devices`)**: Registered Web/iOS/Android client instances (`platform`, `deviceIdentifier`, `pushToken`, `appVersion`, `lastSeenAt`).

### Skills & Mastery Goals
- **`SkillCategory` (`skill_categories`)** & **`SkillSubcategory` (`skill_subcategories`)**: Curated taxonomy for discovery and analytics grouping.
- **`Skill` (`skills`)**: Canonical skill catalog entries (system-curated or user-created custom base definitions).
- **`UserSkill` (`user_skills`)**: A user's tracked skill instance with customizable `targetHours` (default `10000`, `CHECK 1..100000`), denormalized `totalFocusedSeconds`, `totalSessionsCount`, `currentLevel`, `version` (optimistic locking), and soft-delete `archivedAt`/`deletedAt`.
- **`MasteryGoal` (`mastery_goals`)**: Periodic (`DAILY`, `WEEKLY`, `MONTHLY`) or cumulative (`TOTAL_HOURS`) targets globally or scoped to a `UserSkill`.

### Focus Timer Engine & Practice Journal
- **`FocusSession` (`focus_sessions`)**: Authoritative practice session record (`mode`, `status`, `source`, `plannedDurationSeconds`, `startedAt`, `endedAt`, `focusedSeconds`, `pausedSeconds`, `breakSeconds`, `interruptionCount`, `idempotencyKey`, `deviceId`).
- **`FocusSessionEvent` (`focus_session_events`)**: Immutable ordered state transitions (`STARTED`, `PAUSED`, `RESUMED`, `BREAK_STARTED`, `BREAK_ENDED`, `DEVICE_SWITCHED`, `COMPLETED`, `ABANDONED`, `DISCARDED`) enabling exact duration reconstruction and cross-device handoff.
- **`PracticeJournal` (`practice_journals`)**: Structured learning outcomes (`title`, `notes`, `outcomes`, `moodRating`, `energyRating`, `tags`) optionally linked 1:1 to a `FocusSession`.

### Analytics, Streaks, Achievements & Sync
- **`DailyActivity` (`daily_activities`)**: Per-user, per-local-calendar-date (`@db.Date`) rollup of `totalFocusedSeconds`, `sessionsCount`, and `journalEntriesCount`.
- **`DailySkillActivity` (`daily_skill_activities`)**: Per-user, per-skill, per-local-calendar-date rollup powering skill heatmaps and period goal calculations.
- **`Streak` (`streaks`)**: Global (`userSkillId IS NULL`) and per-skill streak state (`currentStreak`, `longestStreak`, `lastQualifiedDate`, `streakStartedDate`).
- **`Achievement` (`achievements`)** & **`UserAchievement` (`user_achievements`)**: Catalog of deterministic badges and per-user unlock timestamps.
- **`Notification` (`notifications`)**: Persistent in-app/push notification inbox (`id`, `type`, `channel`, `status`, `title`, `body`, `payload`, `readAt`).
- **`SyncCursor` (`sync_cursors`)** & **`SyncMutationLog` (`sync_mutation_logs`)**: Per-device pull watermark and idempotent offline mutation ledger (`APPLIED`, `DUPLICATE`, `CONFLICT`, `REJECTED`).
- **`AuditLog` (`audit_logs`)**: Security & critical domain event log (registration, password reset, token reuse, skill deletion, milestone reach).

---

## 3. PostgreSQL Integrity & Performance Guarantees

1. **Single Active Session Partial Unique Index:**
   ```sql
   CREATE UNIQUE INDEX "idx_focus_sessions_single_active_per_user"
   ON "focus_sessions" ("user_id")
   WHERE "status" IN ('ACTIVE', 'PAUSED');
   ```
   Guarantees at the database level—even under concurrent multi-device requests—that a user can never have more than one running or paused timer session.
2. **Single Global Streak Partial Unique Index:**
   ```sql
   CREATE UNIQUE INDEX "idx_streaks_single_global_per_user"
   ON "streaks" ("user_id")
   WHERE "user_skill_id" IS NULL;
   ```
3. **Check Constraints:**
   - `user_skills.target_hours BETWEEN 1 AND 100000`
   - `focus_sessions.focused_seconds >= 0 AND paused_seconds >= 0 AND break_seconds >= 0`
4. **Timestamps & Timezones:**
   - Every instant in time is stored in UTC (`TIMESTAMPTZ(3)`).
   - User-local calendar dates (`DailyActivity.activityDate`, `Streak.lastQualifiedDate`) are stored as `DATE` computed using the user's IANA timezone (`UserProfile.timezone`).
5. **Cascade vs. Restrict Policies:**
   - User-owned operational data cascades when a `User` is permanently purged, while `FocusSession -> UserSkill` uses `Restrict` (skills are soft-deleted/archived rather than hard-deleted with history loss) and `FocusSession -> Device` uses `SetNull` so removing a device never deletes practice history.
