import {
  analyticsTrendsQuerySchema,
  uuidParamSchema,
  type AnalyticsTrendsQuery,
} from '@10k-soat/contracts';
import {
  addCalendarDays,
  calculateMasteryProgress,
  calculateStreak,
  formatLocalDate,
  parseCalendarDateUtc,
} from '@10k-soat/domain';
import { Controller, Get, Injectable, Module, NotFoundException, Param, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, type AuthenticatedUser } from '../common/auth.decorators.js';
import { PrismaService } from '../prisma/prisma.service.js';

@Injectable()
export class AnalyticsService {
  constructor(private readonly prisma: PrismaService) {}

  async getOverview(userId: string, timezone: string) {
    const todayStr = formatLocalDate(new Date(), timezone);
    const sevenDaysAgo = parseCalendarDateUtc(addCalendarDays(todayStr, -6));
    const thirtyDaysAgo = parseCalendarDateUtc(addCalendarDays(todayStr, -29));

    const [skills, dailyRows, journalCount] = await Promise.all([
      this.prisma.userSkill.findMany({
        where: { userId, deletedAt: null },
        include: { skill: { select: { name: true } } },
        orderBy: { totalFocusedSeconds: 'desc' },
      }),
      this.prisma.dailyActivity.findMany({
        where: { userId },
        orderBy: { activityDate: 'desc' },
      }),
      this.prisma.practiceJournal.count({ where: { userId, deletedAt: null } }),
    ]);

    const totalFocusedSeconds = skills.reduce((a, s) => a + s.totalFocusedSeconds, 0);
    const totalCompletedSessions = skills.reduce((a, s) => a + s.totalSessionsCount, 0);
    const last7dSeconds = dailyRows
      .filter((d) => d.activityDate >= sevenDaysAgo)
      .reduce((a, d) => a + d.totalFocusedSeconds, 0);
    const last30dSeconds = dailyRows
      .filter((d) => d.activityDate >= thirtyDaysAgo)
      .reduce((a, d) => a + d.totalFocusedSeconds, 0);

    const qualifiedDates = dailyRows
      .filter((d) => d.totalFocusedSeconds >= 60)
      .map((d) => d.activityDate.toISOString().slice(0, 10));
    const streak = calculateStreak(qualifiedDates, todayStr);

    return {
      totalFocusedSeconds,
      totalFocusedHours: Math.round((totalFocusedSeconds / 3600) * 100) / 100,
      totalCompletedSessions,
      totalJournalEntries: journalCount,
      activeSkillsCount: skills.filter((s) => s.status === 'ACTIVE').length,
      last7DaysFocusedSeconds: last7dSeconds,
      last30DaysFocusedSeconds: last30dSeconds,
      streak,
      topSkills: skills.slice(0, 5).map((s) => ({
        id: s.id,
        name: s.customName ?? s.skill.name,
        totalFocusedSeconds: s.totalFocusedSeconds,
        targetHours: s.targetHours,
        mastery: calculateMasteryProgress(s.totalFocusedSeconds, s.targetHours),
      })),
    };
  }

  async getSkillAnalytics(userId: string, userSkillId: string, timezone: string) {
    const skill = await this.prisma.userSkill.findFirst({
      where: { id: userSkillId, userId, deletedAt: null },
      include: { skill: { select: { name: true } } },
    });
    if (!skill) throw new NotFoundException('User skill not found');

    const todayStr = formatLocalDate(new Date(), timezone);
    const thirtyDaysAgo = parseCalendarDateUtc(addCalendarDays(todayStr, -29));

    const [dailySkillRows, modeBreakdown] = await Promise.all([
      this.prisma.dailySkillActivity.findMany({
        where: { userId, userSkillId },
        orderBy: { activityDate: 'asc' },
      }),
      this.prisma.focusSession.groupBy({
        by: ['mode'],
        where: { userId, userSkillId, status: 'COMPLETED' },
        _sum: { focusedSeconds: true },
        _count: { _all: true },
      }),
    ]);

    const rolling30Seconds = dailySkillRows
      .filter((r) => r.activityDate >= thirtyDaysAgo)
      .reduce((a, r) => a + r.totalFocusedSeconds, 0);

    const streak = calculateStreak(
      dailySkillRows
        .filter((r) => r.totalFocusedSeconds >= 60)
        .map((r) => r.activityDate.toISOString().slice(0, 10)),
      todayStr,
    );

    return {
      userSkillId: skill.id,
      name: skill.customName ?? skill.skill.name,
      mastery: calculateMasteryProgress(skill.totalFocusedSeconds, skill.targetHours, rolling30Seconds),
      streak,
      modeDistribution: modeBreakdown.map((m) => ({
        mode: m.mode,
        focusedSeconds: m._sum.focusedSeconds ?? 0,
        sessionsCount: m._count._all,
      })),
      dailySeries: dailySkillRows.slice(-90).map((d) => ({
        date: d.activityDate.toISOString().slice(0, 10),
        focusedSeconds: d.totalFocusedSeconds,
        sessionsCount: d.sessionsCount,
      })),
    };
  }

  async getTrends(userId: string, timezone: string, query: AnalyticsTrendsQuery) {
    const todayStr = formatLocalDate(new Date(), timezone);
    const startStr = addCalendarDays(todayStr, -(query.days - 1));
    const startDate = parseCalendarDateUtc(startStr);
    const endDate = parseCalendarDateUtc(todayStr);

    const rows = query.userSkillId
      ? await this.prisma.dailySkillActivity.findMany({
          where: {
            userId,
            userSkillId: query.userSkillId,
            activityDate: { gte: startDate, lte: endDate },
          },
          orderBy: { activityDate: 'asc' },
        })
      : await this.prisma.dailyActivity.findMany({
          where: {
            userId,
            activityDate: { gte: startDate, lte: endDate },
          },
          orderBy: { activityDate: 'asc' },
        });

    const map = new Map(
      rows.map((r) => [
        r.activityDate.toISOString().slice(0, 10),
        { focusedSeconds: r.totalFocusedSeconds, sessionsCount: r.sessionsCount },
      ]),
    );

    const series: Array<{ date: string; focusedSeconds: number; sessionsCount: number }> = [];
    for (let i = 0; i < query.days; i++) {
      const d = addCalendarDays(startStr, i);
      const val = map.get(d);
      series.push({
        date: d,
        focusedSeconds: val?.focusedSeconds ?? 0,
        sessionsCount: val?.sessionsCount ?? 0,
      });
    }

    return {
      from: startStr,
      to: todayStr,
      days: query.days,
      series,
    };
  }
}

@ApiTags('Analytics')
@ApiBearerAuth()
@Controller('analytics')
export class AnalyticsController {
  constructor(private readonly analytics: AnalyticsService) {}

  @Get('overview')
  @ApiOperation({ summary: 'Get global practice analytics overview' })
  getOverview(@CurrentUser() user: AuthenticatedUser) {
    return this.analytics.getOverview(user.id, user.timezone);
  }

  @Get('skills/:userSkillId')
  @ApiOperation({ summary: 'Get mastery and consistency analytics for a specific skill' })
  getSkillAnalytics(
    @CurrentUser() user: AuthenticatedUser,
    @Param('userSkillId', { schema: uuidParamSchema }) userSkillId: string,
  ) {
    return this.analytics.getSkillAnalytics(user.id, userSkillId, user.timezone);
  }

  @Get('trends')
  @ApiOperation({ summary: 'Get daily practice time series for N days' })
  getTrends(
    @CurrentUser() user: AuthenticatedUser,
    @Query({ schema: analyticsTrendsQuerySchema }) query: AnalyticsTrendsQuery,
  ) {
    return this.analytics.getTrends(user.id, user.timezone, query);
  }
}

@Module({
  controllers: [AnalyticsController],
  providers: [AnalyticsService],
  exports: [AnalyticsService],
})
export class AnalyticsModule {}
