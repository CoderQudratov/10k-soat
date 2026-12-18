import { addCalendarDays, diffCalendarDays } from './timezone.js';

export type StreakStatus = 'ACTIVE' | 'AT_RISK' | 'BROKEN';

export interface StreakCalculationResult {
  currentStreak: number;
  longestStreak: number;
  lastQualifiedDate: string | null;
  streakStartedDate: string | null;
  status: StreakStatus;
}

/**
 * Deterministically calculates global or per-skill streak state from qualified `YYYY-MM-DD` dates.
 */
export function calculateStreak(
  qualifiedDatesInput: readonly string[],
  todayLocalDate: string,
): StreakCalculationResult {
  const uniqueSortedDesc = Array.from(new Set(qualifiedDatesInput))
    .filter((d) => d <= todayLocalDate)
    .sort((a, b) => (a > b ? -1 : a < b ? 1 : 0));

  if (uniqueSortedDesc.length === 0) {
    return {
      currentStreak: 0,
      longestStreak: 0,
      lastQualifiedDate: null,
      streakStartedDate: null,
      status: 'BROKEN',
    };
  }

  // Compute longest streak across all historical qualified dates (ascending)
  const asc = [...uniqueSortedDesc].reverse();
  let longestStreak = 1;
  let running = 1;
  for (let i = 1; i < asc.length; i++) {
    if (diffCalendarDays(asc[i]!, asc[i - 1]!) === 1) {
      running += 1;
      if (running > longestStreak) longestStreak = running;
    } else {
      running = 1;
    }
  }

  const lastQualifiedDate = uniqueSortedDesc[0]!;
  const yesterdayLocalDate = addCalendarDays(todayLocalDate, -1);

  if (lastQualifiedDate !== todayLocalDate && lastQualifiedDate !== yesterdayLocalDate) {
    return {
      currentStreak: 0,
      longestStreak,
      lastQualifiedDate,
      streakStartedDate: null,
      status: 'BROKEN',
    };
  }

  const status: StreakStatus = lastQualifiedDate === todayLocalDate ? 'ACTIVE' : 'AT_RISK';
  let currentStreak = 1;
  let streakStartedDate = lastQualifiedDate;

  for (let i = 1; i < uniqueSortedDesc.length; i++) {
    const prev = uniqueSortedDesc[i - 1]!;
    const curr = uniqueSortedDesc[i]!;
    if (diffCalendarDays(prev, curr) === 1) {
      currentStreak += 1;
      streakStartedDate = curr;
    } else {
      break;
    }
  }

  return {
    currentStreak,
    longestStreak: Math.max(longestStreak, currentStreak),
    lastQualifiedDate,
    streakStartedDate,
    status,
  };
}
