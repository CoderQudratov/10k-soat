export const STANDARD_MILESTONES_HOURS = [
  1, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000, 10000,
] as const;

export interface SkillLevelTier {
  level: number;
  title: string;
  minRatio: number;
}

export const SKILL_LEVEL_TIERS: readonly SkillLevelTier[] = [
  { level: 1, title: 'Novice', minRatio: 0 },
  { level: 2, title: 'Apprentice', minRatio: 0.01 },
  { level: 3, title: 'Practitioner', minRatio: 0.05 },
  { level: 4, title: 'Journeyman', minRatio: 0.1 },
  { level: 5, title: 'Specialist', minRatio: 0.25 },
  { level: 6, title: 'Craftsman', minRatio: 0.4 },
  { level: 7, title: 'Expert', minRatio: 0.5 },
  { level: 8, title: 'Authority', minRatio: 0.75 },
  { level: 9, title: 'Virtuoso', minRatio: 0.9 },
  { level: 10, title: 'Master', minRatio: 1.0 },
];

export interface MasteryProgressResult {
  totalHours: number;
  targetHours: number;
  remainingHours: number;
  progressPercent: number;
  currentLevel: number;
  levelTitle: string;
  nextLevelHours: number | null;
  milestonesReached: number[];
  nextMilestoneHours: number | null;
  dailyVelocityHours: number;
  projectedCompletionDate: string | null;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function getSkillLevel(totalFocusedSeconds: number, targetHours: number): {
  level: number;
  title: string;
  nextLevelHours: number | null;
} {
  const safeTarget = Math.max(1, targetHours);
  const totalHours = Math.max(0, totalFocusedSeconds) / 3600;
  const ratio = totalHours / safeTarget;

  let current = SKILL_LEVEL_TIERS[0]!;
  let next: SkillLevelTier | null = SKILL_LEVEL_TIERS[1] ?? null;

  for (let i = 0; i < SKILL_LEVEL_TIERS.length; i++) {
    const tier = SKILL_LEVEL_TIERS[i]!;
    if (ratio >= tier.minRatio) {
      current = tier;
      next = SKILL_LEVEL_TIERS[i + 1] ?? null;
    }
  }

  return {
    level: current.level,
    title: current.title,
    nextLevelHours: next ? round2(next.minRatio * safeTarget) : null,
  };
}

export function getMilestonesForTarget(targetHours: number): number[] {
  const base = STANDARD_MILESTONES_HOURS.filter((m) => m <= targetHours);
  if (!base.includes(targetHours as (typeof STANDARD_MILESTONES_HOURS)[number])) {
    base.push(targetHours as (typeof STANDARD_MILESTONES_HOURS)[number]);
  }
  return base.sort((a, b) => a - b);
}

export function calculateMasteryProgress(
  totalFocusedSeconds: number,
  targetHours: number,
  rolling30DayFocusedSeconds = 0,
  todayUtcDate: Date = new Date(),
): MasteryProgressResult {
  const safeTarget = Math.max(1, targetHours);
  const safeSeconds = Math.max(0, totalFocusedSeconds);
  const totalHours = round2(safeSeconds / 3600);
  const targetSeconds = safeTarget * 3600;
  const progressPercent = Math.min(100, round2((safeSeconds / targetSeconds) * 100));
  const remainingHours = Math.max(0, round2(safeTarget - totalHours));

  const levelInfo = getSkillLevel(safeSeconds, safeTarget);
  const milestones = getMilestonesForTarget(safeTarget);
  const milestonesReached = milestones.filter((m) => totalHours >= m);
  const nextMilestoneHours = milestones.find((m) => totalHours < m) ?? null;

  const dailyVelocityHours = round2(Math.max(0, rolling30DayFocusedSeconds) / (30 * 3600));
  let projectedCompletionDate: string | null = null;
  if (remainingHours > 0 && dailyVelocityHours > 0) {
    const daysNeeded = Math.ceil(remainingHours / dailyVelocityHours);
    if (daysNeeded <= 36500) {
      const projected = new Date(todayUtcDate.getTime() + daysNeeded * 86_400_000);
      projectedCompletionDate = projected.toISOString().slice(0, 10);
    }
  }

  return {
    totalHours,
    targetHours: safeTarget,
    remainingHours,
    progressPercent,
    currentLevel: levelInfo.level,
    levelTitle: levelInfo.title,
    nextLevelHours: levelInfo.nextLevelHours,
    milestonesReached,
    nextMilestoneHours,
    dailyVelocityHours,
    projectedCompletionDate,
  };
}
