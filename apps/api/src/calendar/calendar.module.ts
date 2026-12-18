import {
  calendarHeatmapQuerySchema,
  dateStringSchema,
  type CalendarHeatmapQuery,
} from '@10k-soat/contracts';
import {
  addCalendarDays,
  formatLocalDate,
  parseCalendarDateUtc,
} from '@10k-soat/domain';
import { Controller, Get, Injectable, Module, Param, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, type AuthenticatedUser } from '../common/auth.decorators.js';
import { PrismaService } from '../prisma/prisma.service.js';

@Injectable()
export class CalendarService {
  constructor(private readonly prisma: PrismaService) {}

  async getHeatmap(userId: string, timezone: string, query: CalendarHeatmapQuery) {
    const todayStr = formatLocalDate(new Date(), timezone);
    const toStr = query.to ?? todayStr;
    const fromStr = query.from ?? addCalendarDays(toStr, -364);

    const rows = query.userSkillId
      ? await this.prisma.dailySkillActivity.findMany({
          where: {
            userId,
            userSkillId: query.userSkillId,
            activityDate: {
              gte: parseCalendarDateUtc(fromStr),
              lte: parseCalendarDateUtc(toStr),
            },
          },
          orderBy: { activityDate: 'asc' },
        })
      : await this.prisma.dailyActivity.findMany({
          where: {
            userId,
            activityDate: {
              gte: parseCalendarDateUtc(fromStr),
              lte: parseCalendarDateUtc(toStr),
            },
          },
          orderBy: { activityDate: 'asc' },
        });

    return {
      from: fromStr,
      to: toStr,
      days: rows.map((r) => ({
        date: r.activityDate.toISOString().slice(0, 10),
        focusedSeconds: r.totalFocusedSeconds,
        sessionsCount: r.sessionsCount,
      })),
    };
  }

  async getDayDetail(userId: string, dateStr: string) {
    const activityDate = parseCalendarDateUtc(dateStr);
    const nextDate = parseCalendarDateUtc(addCalendarDays(dateStr, 1));

    const [summary, skillBreakdown, sessions, journals] = await Promise.all([
      this.prisma.dailyActivity.findUnique({
        where: { userId_activityDate: { userId, activityDate } },
      }),
      this.prisma.dailySkillActivity.findMany({
        where: { userId, activityDate },
        include: {
          userSkill: {
            select: { id: true, customName: true, skill: { select: { name: true } } },
          },
        },
      }),
      this.prisma.focusSession.findMany({
        where: {
          userId,
          status: 'COMPLETED',
          startedAt: { lt: nextDate },
          endedAt: { gte: activityDate },
        },
        orderBy: { startedAt: 'asc' },
      }),
      this.prisma.practiceJournal.findMany({
        where: {
          userId,
          deletedAt: null,
          createdAt: { gte: activityDate, lt: nextDate },
        },
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    return {
      date: dateStr,
      summary: summary ?? { totalFocusedSeconds: 0, sessionsCount: 0, journalEntriesCount: 0 },
      skills: skillBreakdown,
      sessions,
      journals,
    };
  }
}

@ApiTags('Calendar')
@ApiBearerAuth()
@Controller('calendar')
export class CalendarController {
  constructor(private readonly calendar: CalendarService) {}

  @Get('heatmap')
  @ApiOperation({ summary: 'Get daily practice intensity heatmap data' })
  getHeatmap(
    @CurrentUser() user: AuthenticatedUser,
    @Query({ schema: calendarHeatmapQuerySchema }) query: CalendarHeatmapQuery,
  ) {
    return this.calendar.getHeatmap(user.id, user.timezone, query);
  }

  @Get('day/:date')
  @ApiOperation({ summary: 'Get sessions and journals for a specific YYYY-MM-DD date' })
  getDayDetail(
    @CurrentUser() user: AuthenticatedUser,
    @Param('date', { schema: dateStringSchema }) date: string,
  ) {
    return this.calendar.getDayDetail(user.id, date);
  }
}

@Module({
  controllers: [CalendarController],
  providers: [CalendarService],
  exports: [CalendarService],
})
export class CalendarModule {}
