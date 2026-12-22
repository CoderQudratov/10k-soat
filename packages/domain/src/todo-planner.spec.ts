import { describe, expect, it } from 'vitest';
import {
  buildWeeklyTaskPlan,
  computeExecutionScorecard,
  computeTaskReminderTimestamp,
  computeValorRank,
  decodeTaskDescription,
  encodeTaskDescription,
  getAchievementCrest,
  parseQuickTaskInput,
  sortTasksSmart,
  type TaskItemLike,
} from './todo-planner.js';

describe('todo-planner', () => {
  it('parses natural quick-add tokens for priority, duration, and dates', () => {
    const parsed = parseQuickTaskInput('System design notes 45m !p1 @tomorrow', '2026-12-23');
    expect(parsed).toEqual({
      title: 'System design notes',
      priority: 'URGENT',
      estimatedMinutes: 45,
      plannedDate: '2026-12-24',
    });

    const uzbek = parseQuickTaskInput('Ingliz tili reading 2h !high @ertaga', '2026-12-23');
    expect(uzbek).toEqual({
      title: 'Ingliz tili reading',
      priority: 'HIGH',
      estimatedMinutes: 120,
      plannedDate: '2026-12-24',
    });

    const inbox = parseQuickTaskInput('Read Atomic Habits @inbox !low', '2026-12-23');
    expect(inbox).toEqual({
      title: 'Read Atomic Habits',
      priority: 'LOW',
      plannedDate: null,
    });
  });

  it('falls back to original trimmed text if stripping leaves empty title', () => {
    const parsed = parseQuickTaskInput('!p1 25m', '2026-12-23');
    expect(parsed.title).toBe('!p1 25m');
  });

  it('sorts incomplete tasks ahead of done, then by priority and sortOrder', () => {
    const tasks: TaskItemLike[] = [
      { id: '1', title: 'Done urgent', status: 'DONE', priority: 'URGENT', plannedDate: null, estimatedMinutes: 25, sortOrder: 0 },
      { id: '2', title: 'Low todo', status: 'TODO', priority: 'LOW', plannedDate: null, estimatedMinutes: 15, sortOrder: 0 },
      { id: '3', title: 'Urgent b', status: 'TODO', priority: 'URGENT', plannedDate: null, estimatedMinutes: 30, sortOrder: 2 },
      { id: '4', title: 'High todo', status: 'IN_PROGRESS', priority: 'HIGH', plannedDate: null, estimatedMinutes: 50, sortOrder: 0 },
      { id: '5', title: 'Urgent a', status: 'TODO', priority: 'URGENT', plannedDate: null, estimatedMinutes: 20, sortOrder: 1 },
    ];
    expect(sortTasksSmart(tasks).map((t) => t.id)).toEqual(['5', '3', '4', '2', '1']);
  });

  it('builds a 7-day weekly plan separating overdue, today, inbox, upcomingLater, and done', () => {
    const tasks: TaskItemLike[] = [
      { id: 'o1', title: 'Overdue', status: 'TODO', priority: 'HIGH', plannedDate: '2026-12-20', estimatedMinutes: 25, sortOrder: 0 },
      { id: 't1', title: 'Today A', status: 'TODO', priority: 'URGENT', plannedDate: '2026-12-23', estimatedMinutes: 50, sortOrder: 0 },
      { id: 't2', title: 'Today Done', status: 'DONE', priority: 'MEDIUM', plannedDate: '2026-12-23', estimatedMinutes: 25, sortOrder: 1 },
      { id: 'w3', title: 'Day 3', status: 'TODO', priority: 'LOW', plannedDate: '2026-12-25', estimatedMinutes: 60, sortOrder: 0 },
      { id: 'l1', title: 'Later', status: 'TODO', priority: 'LOW', plannedDate: '2027-01-10', estimatedMinutes: 30, sortOrder: 0 },
      { id: 'i1', title: 'Inbox', status: 'TODO', priority: 'MEDIUM', plannedDate: null, estimatedMinutes: null, sortOrder: 0 },
    ];

    const plan = buildWeeklyTaskPlan(tasks, '2026-12-23');
    expect(plan.days).toHaveLength(7);
    expect(plan.days[0]?.dateKey).toBe('2026-12-23');
    expect(plan.days[0]?.isToday).toBe(true);
    expect(plan.days[0]?.totalCount).toBe(2);
    expect(plan.days[0]?.doneCount).toBe(1);
    expect(plan.days[0]?.plannedMinutes).toBe(50);
    expect(plan.days[1]?.isTomorrow).toBe(true);
    expect(plan.days[2]?.dateKey).toBe('2026-12-25');
    expect(plan.days[2]?.tasks.map((t) => t.id)).toEqual(['w3']);
    expect(plan.overdue.map((t) => t.id)).toEqual(['o1']);
    expect(plan.today.map((t) => t.id)).toEqual(['t1']);
    expect(plan.inbox.map((t) => t.id)).toEqual(['i1']);
    expect(plan.upcomingLater.map((t) => t.id)).toEqual(['l1']);
    expect(plan.done.map((t) => t.id)).toEqual(['t2']);
  });

  it('computes heroic Valor rank progression and deterministic crests', () => {
    const start = computeValorRank({ totalFocusedHours: 0, currentStreak: 0, unlockedAchievements: 0 });
    expect(start.tier).toBe(1);
    expect(start.crest).toBe('spark');
    expect(start.nextTierHours).toBe(10);

    const iron = computeValorRank({ totalFocusedHours: 45, currentStreak: 7, unlockedAchievements: 3 });
    expect(iron.tier).toBe(2);
    expect(iron.title).toBe('Iron Discipline');
    expect(iron.crest).toBe('iron-shield');

    const arc = computeValorRank({ totalFocusedHours: 250, currentStreak: 14, unlockedAchievements: 6 });
    expect(arc.tier).toBe(3);
    expect(arc.crest).toBe('arc-core');

    const max = computeValorRank({ totalFocusedHours: 10050, currentStreak: 100, unlockedAchievements: 15 });
    expect(max.tier).toBe(6);
    expect(max.crest).toBe('grandmaster-crown');
    expect(max.progressPercent).toBe(100);
    expect(max.nextTierTitle).toBeNull();

    expect(getAchievementCrest('HOURS', 10000)).toBe('grandmaster-crown');
    expect(getAchievementCrest('STREAK', 30)).toBe('forge-helm');
    expect(getAchievementCrest('SESSIONS', 1)).toBe('spark');
  });

  it('encodes/decodes scheduled time & reminder metadata cleanly in description', () => {
    const encoded = encodeTaskDescription({
      notes: 'Focus on chapters 1-2',
      scheduledTime: '09:30',
      reminderEnabled: true,
    });
    expect(encoded).toBe('[schedule 09:30 remind]\nFocus on chapters 1-2');
    expect(decodeTaskDescription(encoded)).toEqual({
      scheduledTime: '09:30',
      reminderEnabled: true,
      cleanNotes: 'Focus on chapters 1-2',
    });

    const silent = encodeTaskDescription({ scheduledTime: '18:00', reminderEnabled: false });
    expect(silent).toBe('[schedule 18:00 silent]');
    expect(decodeTaskDescription(silent)).toEqual({
      scheduledTime: '18:00',
      reminderEnabled: false,
      cleanNotes: '',
    });

    expect(decodeTaskDescription('Plain existing note')).toEqual({
      scheduledTime: null,
      reminderEnabled: true,
      cleanNotes: 'Plain existing note',
    });

    const ts = computeTaskReminderTimestamp('2026-12-23', '09:30');
    expect(ts).not.toBeNull();
    const dt = new Date(ts!);
    expect(dt.getHours()).toBe(9);
    expect(dt.getMinutes()).toBe(30);
    expect(computeTaskReminderTimestamp(null, '09:30')).toBeNull();
  });

  it('parses scheduled times and English/Uzbek weekday tokens', () => {
    // 2026-12-23 is Wednesday (UTC)
    expect(parseQuickTaskInput('Deep Work soat 14:30 50m !p1 @juma', '2026-12-23')).toEqual({
      title: 'Deep Work',
      scheduledTime: '14:30',
      estimatedMinutes: 50,
      priority: 'URGENT',
      plannedDate: '2026-12-25',
    });
    expect(parseQuickTaskInput('Read book 7pm @nextweek', '2026-12-23')).toEqual({
      title: 'Read book',
      scheduledTime: '19:00',
      plannedDate: '2026-12-30',
    });
  });

  it('sorts timed tasks chronologically and builds execution scorecard', () => {
    const tasks: TaskItemLike[] = [
      {
        id: 'untimed',
        title: 'Untimed urgent',
        description: null,
        status: 'TODO',
        priority: 'URGENT',
        plannedDate: '2026-12-23',
        estimatedMinutes: 25,
        sortOrder: 0,
      },
      {
        id: 'late',
        title: 'Afternoon review',
        description: '[schedule 16:00 remind]',
        status: 'TODO',
        priority: 'LOW',
        plannedDate: '2026-12-23',
        estimatedMinutes: 30,
        sortOrder: 1,
      },
      {
        id: 'early',
        title: 'Morning coding',
        description: '[schedule 08:30 remind]',
        status: 'TODO',
        priority: 'MEDIUM',
        plannedDate: '2026-12-23',
        estimatedMinutes: 90,
        sortOrder: 2,
      },
      {
        id: 'done',
        title: 'Already done',
        description: null,
        status: 'DONE',
        priority: 'HIGH',
        plannedDate: '2026-12-23',
        estimatedMinutes: 20,
        sortOrder: 0,
      },
    ];

    expect(sortTasksSmart(tasks).map((t) => t.id)).toEqual(['early', 'late', 'untimed', 'done']);

    const score = computeExecutionScorecard(tasks, '2026-12-23');
    expect(score.todayDone).toBe(1);
    expect(score.todayRemaining).toBe(3);
    expect(score.overdueCount).toBe(0);
    expect(score.weekDone).toBe(1);
    expect(score.weekTotal).toBe(4);
    expect(score.todayPlannedMinutes).toBe(145);
    expect(score.nextTimedTask).toEqual({ title: 'Morning coding', time: '08:30' });
    expect(score.principleCue).toContain('08:30');
  });
});
