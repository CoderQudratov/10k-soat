import { calculateStreak, formatLocalDate } from '@10k-soat/domain';
import { Controller, Get, Injectable, Module } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, type AuthenticatedUser } from '../common/auth.decorators.js';
import { PrismaService } from '../prisma/prisma.service.js';

@Injectable()
export class StreaksService {
  constructor(private readonly prisma: PrismaService) {}

  async getUserStreaks(userId: string, timezone: string) {
    const todayStr = formatLocalDate(new Date(), timezone);

    const [globalActivity, skillActivities, userSkills] = await Promise.all([
      this.prisma.dailyActivity.findMany({
        where: { userId, totalFocusedSeconds: { gte: 60 } },
        select: { activityDate: true },
        orderBy: { activityDate: 'desc' },
      }),
      this.prisma.dailySkillActivity.findMany({
        where: { userId, totalFocusedSeconds: { gte: 60 } },
        select: { userSkillId: true, activityDate: true },
        orderBy: { activityDate: 'desc' },
      }),
      this.prisma.userSkill.findMany({
        where: { userId, deletedAt: null },
        select: { id: true, customName: true, skill: { select: { name: true } } },
      }),
    ]);

    const global = calculateStreak(
      globalActivity.map((d) => d.activityDate.toISOString().slice(0, 10)),
      todayStr,
    );

    const bySkill = userSkills.map((s) => {
      const dates = skillActivities
        .filter((a) => a.userSkillId === s.id)
        .map((a) => a.activityDate.toISOString().slice(0, 10));
      return {
        userSkillId: s.id,
        skillName: s.customName ?? s.skill.name,
        ...calculateStreak(dates, todayStr),
      };
    });

    return {
      todayLocalDate: todayStr,
      timezone,
      global,
      skills: bySkill,
    };
  }
}

@ApiTags('Streaks')
@ApiBearerAuth()
@Controller('streaks')
export class StreaksController {
  constructor(private readonly streaks: StreaksService) {}

  @Get()
  @ApiOperation({ summary: 'Get global and per-skill streak status evaluated in user timezone' })
  getStreaks(@CurrentUser() user: AuthenticatedUser) {
    return this.streaks.getUserStreaks(user.id, user.timezone);
  }
}

@Module({
  controllers: [StreaksController],
  providers: [StreaksService],
  exports: [StreaksService],
})
export class StreaksModule {}
