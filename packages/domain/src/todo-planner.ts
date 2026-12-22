import type { TaskPriority, TaskStatus } from '@10k-soat/contracts';
import { addCalendarDays } from './timezone.js';

export interface ParsedQuickTask {
  title: string;
  priority?: TaskPriority;
  estimatedMinutes?: number;
  plannedDate?: string | null;
  scheduledTime?: string;
}

export interface TaskScheduleMeta {
  scheduledTime: string | null;
  reminderEnabled: boolean;
  cleanNotes: string;
}

export interface TaskItemLike {
  id: string;
  title: string;
  description?: string | null;
  status: TaskStatus;
  priority: TaskPriority;
  plannedDate: string | null;
  estimatedMinutes: number | null;
  sortOrder: number;
  createdAt?: string;
}

export interface ExecutionScorecard {
  todayDone: number;
  todayRemaining: number;
  overdueCount: number;
  weekDone: number;
  weekTotal: number;
  todayPlannedMinutes: number;
  nextTimedTask: { title: string; time: string } | null;
  principleCue: string;
}

const SCHEDULE_HEADER_RE = /^\[schedule\s+([01]\d|2[0-3]):([0-5]\d)\s+(remind|silent)\]\r?\n?/;
const VALID_TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

/**
 * Encodes optional HH:MM schedule & reminder preference into PracticeTask.description
 * so timed tasks and notifications sync across Mobile, Web, and Desktop with zero DB migration.
 */
export function encodeTaskDescription(params: {
  notes?: string | null;
  scheduledTime?: string | null;
  reminderEnabled?: boolean;
}): string | null {
  const cleanNotes = (params.notes ?? '').trim();
  const time = (params.scheduledTime ?? '').trim();
  if (!time || !VALID_TIME_RE.test(time)) {
    return cleanNotes || null;
  }
  const flag = params.reminderEnabled === false ? 'silent' : 'remind';
  const header = `[schedule ${time} ${flag}]`;
  return cleanNotes ? `${header}\n${cleanNotes}` : header;
}

/**
 * Decodes optional `[schedule HH:MM remind|silent]` header line from PracticeTask.description.
 */
export function decodeTaskDescription(description?: string | null): TaskScheduleMeta {
  const raw = description ?? '';
  const match = raw.match(SCHEDULE_HEADER_RE);
  if (!match) {
    return { scheduledTime: null, reminderEnabled: true, cleanNotes: raw.trim() };
  }
  const scheduledTime = `${match[1]}:${match[2]}`;
  const reminderEnabled = match[3] !== 'silent';
  const cleanNotes = raw.slice(match[0].length).trim();
  return { scheduledTime, reminderEnabled, cleanNotes };
}

/**
 * Computes local-device epoch ms timestamp for a planned YYYY-MM-DD + HH:MM reminder.
 */
export function computeTaskReminderTimestamp(
  plannedDate: string | null,
  scheduledTime: string | null,
): number | null {
  if (!plannedDate || !scheduledTime) return null;
  const dm = plannedDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const tm = scheduledTime.match(VALID_TIME_RE);
  if (!dm || !tm) return null;
  const year = Number(dm[1]);
  const month = Number(dm[2]);
  const day = Number(dm[3]);
  const hour = Number(tm[1]);
  const minute = Number(tm[2]);
  const ts = new Date(year, month - 1, day, hour, minute, 0, 0).getTime();
  return Number.isFinite(ts) ? ts : null;
}

export interface WeeklyDayBucket<T extends TaskItemLike> {
  dateKey: string;
  offsetDays: number;
  isToday: boolean;
  isTomorrow: boolean;
  tasks: T[];
  totalCount: number;
  doneCount: number;
  plannedMinutes: number;
}

export interface WeeklyTaskPlan<T extends TaskItemLike> {
  days: Array<WeeklyDayBucket<T>>;
  overdue: T[];
  today: T[];
  inbox: T[];
  upcomingLater: T[];
  done: T[];
}

export type ValorCrestId =
  | 'spark'
  | 'iron-shield'
  | 'arc-core'
  | 'forge-helm'
  | 'apex-wings'
  | 'grandmaster-crown';

export interface ValorRankResult {
  tier: number;
  title: string;
  motto: string;
  crest: ValorCrestId;
  nextTierTitle: string | null;
  nextTierHours: number;
  hoursRemaining: number;
  progressPercent: number;
}

const PRIORITY_RANK: Record<TaskPriority, number> = {
  URGENT: 0,
  HIGH: 1,
  MEDIUM: 2,
  LOW: 3,
};

const WEEKDAY_TOKEN_MAP: ReadonlyArray<{ re: RegExp; dow: number }> = [
  { re: /(^|\s)@(sun|sunday|yakshanba|yak)(?=\s|$)/i, dow: 0 },
  { re: /(^|\s)@(mon|monday|dushanba|du)(?=\s|$)/i, dow: 1 },
  { re: /(^|\s)@(tue|tuesday|seshanba|se)(?=\s|$)/i, dow: 2 },
  { re: /(^|\s)@(wed|wednesday|chorshanba|chor)(?=\s|$)/i, dow: 3 },
  { re: /(^|\s)@(thu|thursday|payshanba|pay)(?=\s|$)/i, dow: 4 },
  { re: /(^|\s)@(fri|friday|juma)(?=\s|$)/i, dow: 5 },
  { re: /(^|\s)@(sat|saturday|shanba|shan)(?=\s|$)/i, dow: 6 },
];

function nextWeekdayDateKey(todayDateKey: string, targetDow: number): string {
  const m = todayDateKey.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return todayDateKey;
  const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  const curDow = dt.getUTCDay();
  const delta = (targetDow - curDow + 7) % 7;
  return addCalendarDays(todayDateKey, delta);
}

/**
 * Parses Todoist-style quick-add tokens out of natural task input.
 * Supports priorities (`!p1`/`!!`, `!p2`/`!high`, `!p3`, `!p4`/`!low`),
 * durations (`25m`, `45min`, `2h`), times (`@09:00`, `soat 14:30`, `at 08:00`, `14:30`, `7pm`),
 * and dates (`@today`/`@bugun`, `@tomorrow`/`@ertaga`, `@inbox`, `@nextweek`/`@kelasi`, weekdays).
 */
export function parseQuickTaskInput(raw: string, todayDateKey: string): ParsedQuickTask {
  const original = raw.trim();
  let working = original;
  let priority: TaskPriority | undefined;
  let estimatedMinutes: number | undefined;
  let plannedDate: string | null | undefined;
  let scheduledTime: string | undefined;

  if (/(^|\s)(!p1|!!)(?=\s|$)/i.test(working)) {
    priority = 'URGENT';
    working = working.replace(/(^|\s)(!p1|!!)(?=\s|$)/gi, ' ');
  } else if (/(^|\s)(!p2|!high)(?=\s|$)/i.test(working)) {
    priority = 'HIGH';
    working = working.replace(/(^|\s)(!p2|!high)(?=\s|$)/gi, ' ');
  } else if (/(^|\s)(!p3|!med)(?=\s|$)/i.test(working)) {
    priority = 'MEDIUM';
    working = working.replace(/(^|\s)(!p3|!med)(?=\s|$)/gi, ' ');
  } else if (/(^|\s)(!p4|!low)(?=\s|$)/i.test(working)) {
    priority = 'LOW';
    working = working.replace(/(^|\s)(!p4|!low)(?=\s|$)/gi, ' ');
  }

  // Time parsing: "@09:00", "soat 14:30", "at 08:00", "14:30", "7pm"
  const hhmmPrefixed = working.match(/(^|\s)(?:@|soat\s+|at\s+)([01]?\d|2[0-3]):([0-5]\d)(?=\s|$)/i);
  const hhmmBare = working.match(/(^|\s)([01]?\d|2[0-3]):([0-5]\d)(?=\s|$)/);
  const ampmMatch = working.match(/(^|\s)(?:@|soat\s+|at\s+)?(1[0-2]|0?[1-9])\s*(am|pm)(?=\s|$)/i);
  if (hhmmPrefixed?.[2] !== undefined && hhmmPrefixed[3] !== undefined) {
    scheduledTime = `${hhmmPrefixed[2].padStart(2, '0')}:${hhmmPrefixed[3]}`;
    working = working.replace(hhmmPrefixed[0], ' ');
  } else if (hhmmBare?.[2] !== undefined && hhmmBare[3] !== undefined) {
    scheduledTime = `${hhmmBare[2].padStart(2, '0')}:${hhmmBare[3]}`;
    working = working.replace(hhmmBare[0], ' ');
  } else if (ampmMatch?.[2] !== undefined && ampmMatch[3] !== undefined) {
    let h = Number(ampmMatch[2]) % 12;
    if (ampmMatch[3].toLowerCase() === 'pm') h += 12;
    scheduledTime = `${String(h).padStart(2, '0')}:00`;
    working = working.replace(ampmMatch[0], ' ');
  }

  const minMatch = working.match(/\b(\d{1,3})\s*(?:m|min)\b/i);
  const hourMatch = working.match(/\b(\d{1,2})\s*h\b/i);
  if (minMatch?.[1]) {
    estimatedMinutes = Math.max(1, Math.min(720, Number(minMatch[1])));
    working = working.replace(minMatch[0], ' ');
  } else if (hourMatch?.[1]) {
    estimatedMinutes = Math.max(1, Math.min(720, Number(hourMatch[1]) * 60));
    working = working.replace(hourMatch[0], ' ');
  }

  if (/(^|\s)@(today|bugun)(?=\s|$)/i.test(working)) {
    plannedDate = todayDateKey;
    working = working.replace(/(^|\s)@(today|bugun)(?=\s|$)/gi, ' ');
  } else if (/(^|\s)@(tomorrow|ertaga)(?=\s|$)/i.test(working)) {
    plannedDate = addCalendarDays(todayDateKey, 1);
    working = working.replace(/(^|\s)@(tomorrow|ertaga)(?=\s|$)/gi, ' ');
  } else if (/(^|\s)@(nextweek|kelasi)(?=\s|$)/i.test(working)) {
    plannedDate = addCalendarDays(todayDateKey, 7);
    working = working.replace(/(^|\s)@(nextweek|kelasi)(?=\s|$)/gi, ' ');
  } else if (/(^|\s)@inbox(?=\s|$)/i.test(working)) {
    plannedDate = null;
    working = working.replace(/(^|\s)@inbox(?=\s|$)/gi, ' ');
  } else {
    for (const wd of WEEKDAY_TOKEN_MAP) {
      if (wd.re.test(working)) {
        plannedDate = nextWeekdayDateKey(todayDateKey, wd.dow);
        working = working.replace(new RegExp(wd.re.source, 'gi'), ' ');
        break;
      }
    }
  }

  const cleanedTitle = working.replace(/\s+/g, ' ').trim();
  const result: ParsedQuickTask = { title: cleanedTitle || original };
  if (priority !== undefined) result.priority = priority;
  if (estimatedMinutes !== undefined) result.estimatedMinutes = estimatedMinutes;
  if (plannedDate !== undefined) result.plannedDate = plannedDate;
  if (scheduledTime !== undefined) result.scheduledTime = scheduledTime;
  return result;
}

/**
 * Deterministic smart sorting: incomplete before DONE, timed tasks chronologically
 * (Deep Work time-blocking), then highest priority first, then sortOrder.
 */
export function sortTasksSmart<T extends TaskItemLike>(tasks: T[]): T[] {
  return [...tasks].sort((a, b) => {
    const aDone = a.status === 'DONE' ? 1 : 0;
    const bDone = b.status === 'DONE' ? 1 : 0;
    if (aDone !== bDone) return aDone - bDone;

    if (aDone === 0) {
      const aTime = decodeTaskDescription(a.description).scheduledTime;
      const bTime = decodeTaskDescription(b.description).scheduledTime;
      if (aTime && !bTime) return -1;
      if (!aTime && bTime) return 1;
      if (aTime && bTime && aTime !== bTime) return aTime.localeCompare(bTime);
    }

    const pDiff = PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
    if (pDiff !== 0) return pDiff;

    if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
    return (a.createdAt ?? '').localeCompare(b.createdAt ?? '');
  });
}

/**
 * Computes an Atomic Habits & Deep Work execution scorecard for Today and This Week.
 */
export function computeExecutionScorecard<T extends TaskItemLike>(
  tasks: T[],
  todayDateKey: string,
): ExecutionScorecard {
  const plan = buildWeeklyTaskPlan(tasks, todayDateKey);
  const todayBucket = plan.days[0]!;
  let weekDone = 0;
  let weekTotal = 0;
  for (const d of plan.days) {
    weekDone += d.doneCount;
    weekTotal += d.totalCount;
  }

  let nextTimedTask: { title: string; time: string } | null = null;
  for (const t of plan.today) {
    const meta = decodeTaskDescription(t.description);
    if (meta.scheduledTime) {
      nextTimedTask = { title: t.title, time: meta.scheduledTime };
      break;
    }
  }

  let principleCue = 'Deep Work: assign a specific hour to your #1 task so decisions take zero willpower.';
  if (plan.overdue.length > 0) {
    principleCue = 'Never Miss Twice (Atomic Habits): clear or reschedule overdue items now to protect momentum.';
  } else if (todayBucket.doneCount > 0 && todayBucket.doneCount === todayBucket.totalCount) {
    principleCue = 'Daily plan complete — capture a short reflection or rest guilt-free to protect tomorrow’s focus.';
  } else if (plan.today.length === 0) {
    principleCue = '2-Minute Rule (Atomic Habits): write one tiny task you can start in under 2 minutes.';
  } else if (nextTimedTask) {
    principleCue = `Implementation Intention: at ${nextTimedTask.time}, focus exclusively on "${nextTimedTask.title}".`;
  }

  return {
    todayDone: todayBucket.doneCount,
    todayRemaining: plan.today.length,
    overdueCount: plan.overdue.length,
    weekDone,
    weekTotal,
    todayPlannedMinutes: todayBucket.plannedMinutes,
    nextTimedTask,
    principleCue,
  };
}

/**
 * Groups tasks into Todoist-style buckets: 7-day rolling weekly planner, overdue, today, inbox, later, and done.
 */
export function buildWeeklyTaskPlan<T extends TaskItemLike>(
  tasks: T[],
  todayDateKey: string,
): WeeklyTaskPlan<T> {
  const days: Array<WeeklyDayBucket<T>> = [];
  const dayMap = new Map<string, WeeklyDayBucket<T>>();

  for (let offset = 0; offset < 7; offset++) {
    const dateKey = addCalendarDays(todayDateKey, offset);
    const bucket: WeeklyDayBucket<T> = {
      dateKey,
      offsetDays: offset,
      isToday: offset === 0,
      isTomorrow: offset === 1,
      tasks: [],
      totalCount: 0,
      doneCount: 0,
      plannedMinutes: 0,
    };
    days.push(bucket);
    dayMap.set(dateKey, bucket);
  }

  const weekEndDateKey = days[6]!.dateKey;
  const overdue: T[] = [];
  const today: T[] = [];
  const inbox: T[] = [];
  const upcomingLater: T[] = [];
  const done: T[] = [];

  for (const task of tasks) {
    if (task.status === 'ARCHIVED') continue;

    if (task.plannedDate && dayMap.has(task.plannedDate)) {
      const b = dayMap.get(task.plannedDate)!;
      b.tasks.push(task);
      b.totalCount += 1;
      if (task.status === 'DONE') b.doneCount += 1;
      else b.plannedMinutes += task.estimatedMinutes ?? 0;
    }

    if (task.status === 'DONE') {
      done.push(task);
      continue;
    }

    if (!task.plannedDate) {
      inbox.push(task);
    } else if (task.plannedDate < todayDateKey) {
      overdue.push(task);
    } else if (task.plannedDate === todayDateKey) {
      today.push(task);
    } else if (task.plannedDate > weekEndDateKey) {
      upcomingLater.push(task);
    }
  }

  for (const b of days) {
    b.tasks = sortTasksSmart(b.tasks);
  }

  return {
    days,
    overdue: sortTasksSmart(overdue),
    today: sortTasksSmart(today),
    inbox: sortTasksSmart(inbox),
    upcomingLater: sortTasksSmart(upcomingLater),
    done: sortTasksSmart(done),
  };
}

const VALOR_TIERS: ReadonlyArray<{
  tier: number;
  minHours: number;
  title: string;
  motto: string;
  crest: ValorCrestId;
}> = [
  { tier: 1, minHours: 0, title: 'Spark Initiate', motto: 'Every legend begins with 2 focused minutes.', crest: 'spark' },
  { tier: 2, minHours: 10, title: 'Iron Discipline', motto: 'Consistency forged in daily deliberate action.', crest: 'iron-shield' },
  { tier: 3, minHours: 100, title: 'Arc Vanguard', motto: 'Unbreakable momentum powered by deep work.', crest: 'arc-core' },
  { tier: 4, minHours: 500, title: 'Forge Commander', motto: 'Mastery is built session by session.', crest: 'forge-helm' },
  { tier: 5, minHours: 2500, title: 'Apex Sentinel', motto: 'Elite craft sustained across years.', crest: 'apex-wings' },
  { tier: 6, minHours: 10000, title: '10K Grandmaster', motto: 'Ten thousand hours of intentional mastery.', crest: 'grandmaster-crown' },
];

export function computeValorRank(params: {
  totalFocusedHours: number;
  currentStreak: number;
  unlockedAchievements: number;
}): ValorRankResult {
  const hours = Math.max(0, params.totalFocusedHours);
  let currentIdx = 0;
  for (let i = VALOR_TIERS.length - 1; i >= 0; i--) {
    if (hours >= VALOR_TIERS[i]!.minHours) {
      currentIdx = i;
      break;
    }
  }

  const current = VALOR_TIERS[currentIdx]!;
  const next = VALOR_TIERS[currentIdx + 1] ?? null;

  if (!next) {
    return {
      tier: current.tier,
      title: current.title,
      motto: current.motto,
      crest: current.crest,
      nextTierTitle: null,
      nextTierHours: current.minHours,
      hoursRemaining: 0,
      progressPercent: 100,
    };
  }

  const span = Math.max(1, next.minHours - current.minHours);
  const doneInTier = Math.max(0, hours - current.minHours);
  const progressPercent = Math.min(100, Math.round((doneInTier / span) * 1000) / 10);

  return {
    tier: current.tier,
    title: current.title,
    motto: current.motto,
    crest: current.crest,
    nextTierTitle: next.title,
    nextTierHours: next.minHours,
    hoursRemaining: Math.max(0, Math.round((next.minHours - hours) * 10) / 10),
    progressPercent,
  };
}

export function getAchievementCrest(category: string, thresholdValue: number): ValorCrestId {
  const cat = category.toUpperCase();
  if (cat === 'HOURS' || cat === 'MILESTONE') {
    if (thresholdValue >= 10000) return 'grandmaster-crown';
    if (thresholdValue >= 2500) return 'apex-wings';
    if (thresholdValue >= 500) return 'forge-helm';
    if (thresholdValue >= 100) return 'arc-core';
    if (thresholdValue >= 10) return 'iron-shield';
    return 'spark';
  }
  if (cat === 'STREAK') {
    if (thresholdValue >= 100) return 'grandmaster-crown';
    if (thresholdValue >= 60) return 'apex-wings';
    if (thresholdValue >= 30) return 'forge-helm';
    if (thresholdValue >= 14) return 'arc-core';
    if (thresholdValue >= 7) return 'iron-shield';
    return 'spark';
  }
  if (cat === 'SESSIONS') {
    if (thresholdValue >= 500) return 'apex-wings';
    if (thresholdValue >= 100) return 'forge-helm';
    if (thresholdValue >= 25) return 'arc-core';
    if (thresholdValue >= 10) return 'iron-shield';
    return 'spark';
  }
  if (cat === 'SKILLS') {
    return thresholdValue >= 5 ? 'forge-helm' : thresholdValue >= 3 ? 'arc-core' : 'iron-shield';
  }
  return thresholdValue >= 20 ? 'arc-core' : thresholdValue >= 5 ? 'iron-shield' : 'spark';
}
