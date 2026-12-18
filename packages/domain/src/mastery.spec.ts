import { describe, expect, it } from 'vitest';
import { calculateMasteryProgress } from './mastery.js';
import { calculateStreak } from './streaks.js';
import { evaluateAchievements } from './achievements.js';
import { calculateGoalProgress } from './goals.js';

describe('mastery, streaks, achievements, goals', () => {
  it('calculates mastery progress for default 10,000h and custom targets', () => {
    const custom = calculateMasteryProgress(50 * 3600, 100, 30 * 3600, new Date('2026-12-18T00:00:00Z'));
    expect(custom.totalHours).toBe(50);
    expect(custom.targetHours).toBe(100);
    expect(custom.remainingHours).toBe(50);
    expect(custom.progressPercent).toBe(50);
    expect(custom.currentLevel).toBe(7);
    expect(custom.levelTitle).toBe('Expert');
    expect(custom.milestonesReached).toEqual([1, 10, 25, 50]);
    expect(custom.nextMilestoneHours).toBe(100);
    expect(custom.dailyVelocityHours).toBe(1);
    expect(custom.projectedCompletionDate).toBe('2027-02-06');

    const tenK = calculateMasteryProgress(100 * 3600, 10000);
    expect(tenK.progressPercent).toBe(1);
    expect(tenK.currentLevel).toBe(2);
    expect(tenK.levelTitle).toBe('Apprentice');
  });

  it('calculates ACTIVE, AT_RISK, and BROKEN streaks deterministically', () => {
    const active = calculateStreak(['2026-12-18', '2026-12-17', '2026-12-16', '2026-12-10'], '2026-12-18');
    expect(active).toEqual({
      currentStreak: 3,
      longestStreak: 3,
      lastQualifiedDate: '2026-12-18',
      streakStartedDate: '2026-12-16',
      status: 'ACTIVE',
    });

    const atRisk = calculateStreak(['2026-12-17', '2026-12-16'], '2026-12-18');
    expect(atRisk.status).toBe('AT_RISK');
    expect(atRisk.currentStreak).toBe(2);

    const broken = calculateStreak(['2026-12-15', '2026-12-14', '2026-12-13'], '2026-12-18');
    expect(broken.status).toBe('BROKEN');
    expect(broken.currentStreak).toBe(0);
    expect(broken.longestStreak).toBe(3);
  });

  it('evaluates newly unlocked achievements without repeating already unlocked codes', () => {
    const catalog = [
      { code: 'FIRST_HOUR', category: 'HOURS' as const, thresholdValue: 1 },
      { code: 'TEN_HOURS', category: 'HOURS' as const, thresholdValue: 10 },
      { code: 'STREAK_7', category: 'STREAK' as const, thresholdValue: 7 },
    ];
    const unlocked = new Set(['FIRST_HOUR']);
    const result = evaluateAchievements(
      {
        totalFocusedHours: 12,
        longestStreakDays: 7,
        totalCompletedSessions: 5,
        activeSkillsCount: 1,
        totalJournalEntries: 2,
        maxSkillProgressPercent: 10,
      },
      catalog,
      unlocked,
    );

    expect(result.map((a) => a.code)).toEqual(['TEN_HOURS', 'STREAK_7']);
  });

  it('calculates goal progress accurately', () => {
    const progress = calculateGoalProgress(60, 45 * 60);
    expect(progress).toEqual({
      targetMinutes: 60,
      actualMinutes: 45,
      remainingMinutes: 15,
      progressPercent: 75,
      isMet: false,
    });
  });
});
