import type { AchievementCategory } from '@10k-soat/contracts';

export interface AchievementDefinition {
  code: string;
  category: AchievementCategory;
  thresholdValue: number;
}

export interface AchievementEvaluationContext {
  totalFocusedHours: number;
  longestStreakDays: number;
  totalCompletedSessions: number;
  activeSkillsCount: number;
  totalJournalEntries: number;
  maxSkillProgressPercent: number;
}

export function evaluateAchievements<T extends AchievementDefinition>(
  context: AchievementEvaluationContext,
  catalog: readonly T[],
  alreadyUnlockedCodes: ReadonlySet<string>,
): T[] {
  const newlyUnlocked: T[] = [];

  for (const item of catalog) {
    if (alreadyUnlockedCodes.has(item.code)) continue;

    let metric = 0;
    switch (item.category) {
      case 'HOURS':
        metric = context.totalFocusedHours;
        break;
      case 'STREAK':
        metric = context.longestStreakDays;
        break;
      case 'SESSIONS':
        metric = context.totalCompletedSessions;
        break;
      case 'SKILLS':
        metric = context.activeSkillsCount;
        break;
      case 'JOURNAL':
        metric = context.totalJournalEntries;
        break;
      case 'MILESTONE':
        metric = context.maxSkillProgressPercent;
        break;
    }

    if (metric >= item.thresholdValue) {
      newlyUnlocked.push(item);
    }
  }

  return newlyUnlocked;
}
