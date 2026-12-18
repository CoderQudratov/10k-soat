# 10K SOAT — Deterministic Domain & Business Rules

All calculations below live in `@10k-soat/domain` and are shared between the backend and tests with zero hidden randomness.

---

## 1. Focus Timer Engine Rules

### 1.1 Modes
- `POMODORO`: Structured work/break cycles (default 25m work / 5m break; configurable).
- `DEEP_WORK`: Extended uninterrupted blocks (default 50m–90m).
- `FLOWTIME`: Open-ended focus with tracked break intervals.
- `STOPWATCH`: Open-ended continuous timer.
- `CUSTOM`: User-defined `plannedDurationSeconds`.

### 1.2 State Machine
Valid transitions:
- `ACTIVE` -> `PAUSED` (`PAUSED` event)
- `ACTIVE` -> `BREAK` (recorded via `BREAK_STARTED` event while session remains `ACTIVE` or explicit break phase)
- `PAUSED` -> `ACTIVE` (`RESUMED` event; also emits `DEVICE_SWITCHED` if resuming from a different `deviceId`)
- `BREAK` -> `ACTIVE` (`BREAK_ENDED` event)
- `ACTIVE | PAUSED` -> `COMPLETED` (`COMPLETED` event)
- `ACTIVE | PAUSED` -> `ABANDONED` (`ABANDONED` event — records time spent if valid, or marks abandoned without goal credit if discarded)
- `ACTIVE | PAUSED` -> `DISCARDED` (`DISCARDED` event — zero focused credit)

### 1.3 Duration Calculation (`computeSessionDurations`)
Given chronologically sorted `FocusSessionEvent[]`:
- Maintain open interval state: `FOCUSED` (started on `STARTED`, `RESUMED`, `BREAK_ENDED`), `PAUSED` (started on `PAUSED`), `BREAK` (started on `BREAK_STARTED`).
- Only intervals in `FOCUSED` state contribute to `focusedSeconds`.
- `PAUSED` intervals accumulate into `pausedSeconds` and increment `interruptionCount`.
- `BREAK` intervals accumulate into `breakSeconds` and **never** count toward `focusedSeconds` or mastery hours.
- **Bounds:**
  - Minimum completable focused duration: `60` seconds for live sessions (prevents accidental 2-second test taps from polluting history; discarded sessions are allowed below 60s). Manual/backdated sessions require `>= 60` seconds and `<= 57,600` seconds (16 hours).
  - Maximum single session cap: `57,600` seconds (16 hours) to protect against forgotten timers.

### 1.4 Local Midnight Splitting (`splitFocusedIntervalsByLocalDate`)
- If a focused interval spans from `2026-12-18T23:40:00+05:00` to `2026-12-19T00:30:00+05:00` in the user's IANA timezone:
  - `2026-12-18` receives `1,200` seconds (20 minutes).
  - `2026-12-19` receives `1,800` seconds (30 minutes).
- Ensures `DailyActivity` and `DailySkillActivity` sums always equal `SUM(FocusSession.focusedSeconds)` without off-by-one timezone drift.

---

## 2. Mastery Progress, Levels & Milestones

### 2.1 Target Hours Customization
- Default `targetHours = 10000`.
- Allowed range: integer `1 <= targetHours <= 100000`.
- Changing `targetHours` immediately recalculates `progressPercent`, `remainingHours`, `currentLevel`, and `projectedCompletionDate` without altering `totalFocusedSeconds`.

### 2.2 Progress & Velocity Formula
- `totalHours = round2(totalFocusedSeconds / 3600)`
- `progressPercent = min(100, round2((totalFocusedSeconds / (targetHours * 3600)) * 100))`
- `remainingHours = max(0, round2(targetHours - totalHours))`
- `dailyVelocityHours = rolling30DayFocusedSeconds / (30 * 3600)`
- `projectedCompletionDate`: `null` if `remainingHours === 0` or `dailyVelocityHours <= 0`; otherwise `today + ceil(remainingHours / dailyVelocityHours)` days.

### 2.3 Skill-Level Progression (10 Tiers)
Levels scale proportionally to `targetHours` (`ratio = totalHours / targetHours`):
1. `Level 1 — Novice` (`ratio >= 0`)
2. `Level 2 — Apprentice` (`ratio >= 0.01`, e.g., 100h of 10,000h)
3. `Level 3 — Practitioner` (`ratio >= 0.05`, e.g., 500h)
4. `Level 4 — Journeyman` (`ratio >= 0.10`, e.g., 1,000h)
5. `Level 5 — Specialist` (`ratio >= 0.25`, e.g., 2,500h)
6. `Level 6 — Craftsman` (`ratio >= 0.40`, e.g., 4,000h)
7. `Level 7 — Expert` (`ratio >= 0.50`, e.g., 5,000h)
8. `Level 8 — Authority` (`ratio >= 0.75`, e.g., 7,500h)
9. `Level 9 — Virtuoso` (`ratio >= 0.90`, e.g., 9,000h)
10. `Level 10 — Master` (`ratio >= 1.00`, e.g., 10,000h+)

### 2.4 Standard Hour Milestones
`[1, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000, 10000]` filtered by `<= targetHours`, always including `targetHours` itself as the final milestone.

---

## 3. Streaks & Missed Days

- A calendar day (`YYYY-MM-DD` in user's IANA timezone) is **qualified** when `DailyActivity.totalFocusedSeconds >= minimumDailyQualificationSeconds` (default `60` seconds, or user's configured qualification threshold).
- **Streak Status relative to `todayLocalDate`:**
  - If `todayLocalDate` is qualified: `status = 'ACTIVE'`, `currentStreak` counts consecutive qualified days ending on `todayLocalDate`.
  - Else if `yesterdayLocalDate` is qualified: `status = 'AT_RISK'`, `currentStreak` counts consecutive qualified days ending on `yesterdayLocalDate`.
  - Else: `status = 'BROKEN'`, `currentStreak = 0`.
- `longestStreak` is the maximum consecutive run across all historical qualified dates (`>= currentStreak`).

---

## 4. Achievements & Goals

- **Achievements** are evaluated deterministically after session completion and journal creation across 6 categories:
  - `HOURS`: Total cumulative focused hours (`1h`, `10h`, `50h`, `100h`, `500h`, `1000h`, `5000h`, `10000h`).
  - `STREAK`: Consecutive days (`3d`, `7d`, `30d`, `100d`).
  - `SESSIONS`: Completed sessions count (`1`, `10`, `100`).
  - `JOURNAL`: Practice journal entries (`1`, `10`, `50`).
  - `SKILLS`: Active skills tracked (`3`).
- **Goals (`MasteryGoal`):**
  - `DAILY`: sum of focused seconds on `todayLocalDate`.
  - `WEEKLY`: sum of focused seconds from start of current ISO/configured week through `todayLocalDate`.
  - `MONTHLY`: sum of focused seconds in current local calendar month.
  - `TOTAL_HOURS`: `UserSkill.totalFocusedSeconds` (or total across skills if global).
