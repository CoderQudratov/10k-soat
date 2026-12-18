import { Prisma } from '@10k-soat/database';
import {
  calculateMasteryProgress,
  calculateStreak,
  evaluateAchievements,
  formatLocalDate,
  getSkillLevel,
  parseCalendarDateUtc,
  splitFocusedIntervalsByLocalDate,
  type FocusedInterval,
} from '@10k-soat/domain';
import { Injectable } from '@nestjs/common';

export interface RollupInput {
  userId: string;
  userSkillId: string;
  sessionId: string;
  focusedSeconds: number;
  focusedIntervals: FocusedInterval[];
  endedAt: Date;
  timezone: string;
}

@Injectable()
export class SessionRollupService {
  async applyCompletedSessionRollup(tx: Prisma.TransactionClient, input: RollupInput) {
    const { userId, userSkillId, sessionId, focusedSeconds, focusedIntervals, endedAt, timezone } =
      input;

    // 1. Update UserSkill totals & level
    const currentSkill = await tx.userSkill.findUniqueOrThrow({
      where: { id: userSkillId },
      include: { skill: { select: { name: true } } },
    });

    const prevMastery = calculateMasteryProgress(
      currentSkill.totalFocusedSeconds,
      currentSkill.targetHours,
    );
    const nextTotalSeconds = currentSkill.totalFocusedSeconds + focusedSeconds;
    const nextLevelInfo = getSkillLevel(nextTotalSeconds, currentSkill.targetHours);
    const nextMastery = calculateMasteryProgress(nextTotalSeconds, currentSkill.targetHours);

    const updatedSkill = await tx.userSkill.update({
      where: { id: userSkillId },
      data: {
        totalFocusedSeconds: nextTotalSeconds,
        totalSessionsCount: { increment: 1 },
        currentLevel: nextLevelInfo.level,
        lastPracticedAt: endedAt,
        version: { increment: 1 },
        ...(nextTotalSeconds >= currentSkill.targetHours * 3600 &&
        currentSkill.status === 'ACTIVE'
          ? { status: 'COMPLETED' }
          : {}),
      },
    });

    // Milestone notifications & audit log
    const newlyCrossedMilestones = nextMastery.milestonesReached.filter(
      (m) => !prevMastery.milestonesReached.includes(m),
    );
    for (const milestoneHours of newlyCrossedMilestones) {
      await tx.notification.create({
        data: {
          userId,
          type: 'MILESTONE_REACHED',
          channel: 'IN_APP',
          status: 'SENT',
          title: `${milestoneHours}h Milestone Reached`,
          body: `You reached ${milestoneHours} focused hours in ${currentSkill.customName ?? currentSkill.skill.name}.`,
          payload: { userSkillId, milestoneHours, sessionId },
        },
      });
      await tx.auditLog.create({
        data: {
          userId,
          action: 'MILESTONE_REACHED',
          entityType: 'UserSkill',
          entityId: userSkillId,
          metadata: { milestoneHours, sessionId },
        },
      });
    }

    // 2. Split focused intervals across local calendar dates and upsert DailyActivity & DailySkillActivity
    const perDateMap = splitFocusedIntervalsByLocalDate(
      focusedIntervals,
      timezone,
      focusedSeconds,
    );
    const dateEntries = Array.from(perDateMap.entries());

    for (let i = 0; i < dateEntries.length; i++) {
      const [dateStr, sec] = dateEntries[i]!;
      const dateVal = parseCalendarDateUtc(dateStr);
      const sessionInc = i === dateEntries.length - 1 ? 1 : 0;

      await tx.dailyActivity.upsert({
        where: {
          userId_activityDate: { userId, activityDate: dateVal },
        },
        update: {
          totalFocusedSeconds: { increment: sec },
          sessionsCount: { increment: sessionInc },
        },
        create: {
          userId,
          activityDate: dateVal,
          totalFocusedSeconds: sec,
          sessionsCount: sessionInc,
        },
      });

      await tx.dailySkillActivity.upsert({
        where: {
          userId_userSkillId_activityDate: {
            userId,
            userSkillId,
            activityDate: dateVal,
          },
        },
        update: {
          totalFocusedSeconds: { increment: sec },
          sessionsCount: { increment: sessionInc },
        },
        create: {
          userId,
          userSkillId,
          activityDate: dateVal,
          totalFocusedSeconds: sec,
          sessionsCount: sessionInc,
        },
      });
    }

    // 3. Recalculate global and per-skill streaks
    const todayLocalDate = formatLocalDate(endedAt, timezone);
    const [globalActivityRows, skillActivityRows] = await Promise.all([
      tx.dailyActivity.findMany({
        where: { userId, totalFocusedSeconds: { gte: 60 } },
        select: { activityDate: true },
        orderBy: { activityDate: 'desc' },
      }),
      tx.dailySkillActivity.findMany({
        where: { userId, userSkillId, totalFocusedSeconds: { gte: 60 } },
        select: { activityDate: true },
        orderBy: { activityDate: 'desc' },
      }),
    ]);

    const globalStreakCalc = calculateStreak(
      globalActivityRows.map((r) => r.activityDate.toISOString().slice(0, 10)),
      todayLocalDate,
    );

    const existingGlobalStreak = await tx.streak.findFirst({
      where: { userId, userSkillId: null },
    });
    if (existingGlobalStreak) {
      await tx.streak.update({
        where: { id: existingGlobalStreak.id },
        data: {
          currentStreak: globalStreakCalc.currentStreak,
          longestStreak: Math.max(
            existingGlobalStreak.longestStreak,
            globalStreakCalc.longestStreak,
          ),
          lastQualifiedDate: globalStreakCalc.lastQualifiedDate
            ? parseCalendarDateUtc(globalStreakCalc.lastQualifiedDate)
            : null,
          streakStartedDate: globalStreakCalc.streakStartedDate
            ? parseCalendarDateUtc(globalStreakCalc.streakStartedDate)
            : null,
        },
      });
    } else {
      await tx.streak.create({
        data: {
          userId,
          userSkillId: null,
          currentStreak: globalStreakCalc.currentStreak,
          longestStreak: globalStreakCalc.longestStreak,
          lastQualifiedDate: globalStreakCalc.lastQualifiedDate
            ? parseCalendarDateUtc(globalStreakCalc.lastQualifiedDate)
            : null,
          streakStartedDate: globalStreakCalc.streakStartedDate
            ? parseCalendarDateUtc(globalStreakCalc.streakStartedDate)
            : null,
        },
      });
    }

    const skillStreakCalc = calculateStreak(
      skillActivityRows.map((r) => r.activityDate.toISOString().slice(0, 10)),
      todayLocalDate,
    );
    await tx.streak.upsert({
      where: {
        userId_userSkillId: { userId, userSkillId },
      },
      update: {
        currentStreak: skillStreakCalc.currentStreak,
        longestStreak: skillStreakCalc.longestStreak,
        lastQualifiedDate: skillStreakCalc.lastQualifiedDate
          ? parseCalendarDateUtc(skillStreakCalc.lastQualifiedDate)
          : null,
        streakStartedDate: skillStreakCalc.streakStartedDate
          ? parseCalendarDateUtc(skillStreakCalc.streakStartedDate)
          : null,
      },
      create: {
        userId,
        userSkillId,
        currentStreak: skillStreakCalc.currentStreak,
        longestStreak: skillStreakCalc.longestStreak,
        lastQualifiedDate: skillStreakCalc.lastQualifiedDate
          ? parseCalendarDateUtc(skillStreakCalc.lastQualifiedDate)
          : null,
        streakStartedDate: skillStreakCalc.streakStartedDate
          ? parseCalendarDateUtc(skillStreakCalc.streakStartedDate)
          : null,
      },
    });

    // 4. Evaluate achievements
    const newlyUnlocked = await this.evaluateAndUnlockAchievements(tx, userId);

    return {
      updatedSkill,
      globalStreak: globalStreakCalc,
      skillStreak: skillStreakCalc,
      newlyUnlockedAchievements: newlyUnlocked,
      newlyCrossedMilestones,
    };
  }

  async evaluateAndUnlockAchievements(tx: Prisma.TransactionClient, userId: string) {
    const [skills, journalCount, globalStreak, catalog, unlockedRows] = await Promise.all([
      tx.userSkill.findMany({
        where: { userId, deletedAt: null },
        select: { totalFocusedSeconds: true, totalSessionsCount: true, targetHours: true, status: true },
      }),
      tx.practiceJournal.count({
        where: { userId, deletedAt: null },
      }),
      tx.streak.findFirst({
        where: { userId, userSkillId: null },
        select: { longestStreak: true },
      }),
      tx.achievement.findMany(),
      tx.userAchievement.findMany({
        where: { userId },
        include: { achievement: { select: { code: true } } },
      }),
    ]);

    const totalFocusedSeconds = skills.reduce((a, s) => a + s.totalFocusedSeconds, 0);
    const totalCompletedSessions = skills.reduce((a, s) => a + s.totalSessionsCount, 0);
    const activeSkillsCount = skills.filter((s) => s.status === 'ACTIVE').length;
    const maxSkillProgressPercent = skills.reduce((max, s) => {
      const pct = Math.min(100, (s.totalFocusedSeconds / (Math.max(1, s.targetHours) * 3600)) * 100);
      return pct > max ? pct : max;
    }, 0);

    const unlockedCodes = new Set(unlockedRows.map((u) => u.achievement.code));
    const newOnes = evaluateAchievements(
      {
        totalFocusedHours: totalFocusedSeconds / 3600,
        longestStreakDays: globalStreak?.longestStreak ?? 0,
        totalCompletedSessions,
        activeSkillsCount,
        totalJournalEntries: journalCount,
        maxSkillProgressPercent,
      },
      catalog,
      unlockedCodes,
    );

    for (const ach of newOnes) {
      await tx.userAchievement.create({
        data: {
          userId,
          achievementId: ach.id,
        },
      });
      await tx.notification.create({
        data: {
          userId,
          type: 'ACHIEVEMENT_UNLOCKED',
          channel: 'IN_APP',
          status: 'SENT',
          title: `Achievement Unlocked: ${ach.name}`,
          body: ach.description,
          payload: { achievementId: ach.id, code: ach.code },
        },
      });
    }

    return newOnes;
  }
}
