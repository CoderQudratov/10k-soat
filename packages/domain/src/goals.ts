export interface GoalProgressResult {
  targetMinutes: number;
  actualMinutes: number;
  remainingMinutes: number;
  progressPercent: number;
  isMet: boolean;
}

export function calculateGoalProgress(
  targetMinutes: number,
  focusedSecondsInPeriod: number,
): GoalProgressResult {
  const safeTarget = Math.max(1, targetMinutes);
  const actualMinutes = Math.round((Math.max(0, focusedSecondsInPeriod) / 60) * 100) / 100;
  const remainingMinutes = Math.max(0, Math.round((safeTarget - actualMinutes) * 100) / 100);
  const progressPercent = Math.min(100, Math.round((actualMinutes / safeTarget) * 10000) / 100);

  return {
    targetMinutes: safeTarget,
    actualMinutes,
    remainingMinutes,
    progressPercent,
    isMet: actualMinutes >= safeTarget,
  };
}
