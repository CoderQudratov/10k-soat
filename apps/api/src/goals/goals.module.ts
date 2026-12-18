import {
  createGoalSchema,
  updateGoalSchema,
  uuidParamSchema,
  type CreateGoalDto,
  type UpdateGoalDto,
} from '@10k-soat/contracts';
import {
  calculateGoalProgress,
  formatLocalDate,
  getLocalMonthStartDate,
  getLocalWeekStartDate,
  parseCalendarDateUtc,
} from '@10k-soat/domain';
import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Injectable,
  Module,
  NotFoundException,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, type AuthenticatedUser } from '../common/auth.decorators.js';
import { PrismaService } from '../prisma/prisma.service.js';

@Injectable()
export class GoalsService {
  constructor(private readonly prisma: PrismaService) {}

  listGoals(userId: string) {
    return this.prisma.masteryGoal.findMany({
      where: { userId },
      include: {
        userSkill: { select: { id: true, customName: true, skill: { select: { name: true } } } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async createGoal(userId: string, dto: CreateGoalDto) {
    if (dto.userSkillId) {
      const ownedSkill = await this.prisma.userSkill.findFirst({
        where: { id: dto.userSkillId, userId, deletedAt: null },
        select: { id: true },
      });
      if (!ownedSkill) {
        throw new BadRequestException('Referenced userSkillId does not exist');
      }
    }

    return this.prisma.masteryGoal.create({
      data: {
        userId,
        userSkillId: dto.userSkillId,
        title: dto.title,
        type: dto.type,
        targetMinutes: dto.targetMinutes,
      },
    });
  }

  async updateGoal(userId: string, id: string, dto: UpdateGoalDto) {
    const existing = await this.prisma.masteryGoal.findFirst({
      where: { id, userId },
    });
    if (!existing) throw new NotFoundException('Goal not found');

    return this.prisma.masteryGoal.update({
      where: { id: existing.id },
      data: dto,
    });
  }

  async deleteGoal(userId: string, id: string) {
    const res = await this.prisma.masteryGoal.deleteMany({
      where: { id, userId },
    });
    if (res.count === 0) throw new NotFoundException('Goal not found');
  }

  async getGoalProgress(userId: string, timezone: string) {
    const [goals, settings, userSkills] = await Promise.all([
      this.prisma.masteryGoal.findMany({
        where: { userId, status: 'ACTIVE' },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.userSettings.findUnique({ where: { userId } }),
      this.prisma.userSkill.findMany({
        where: { userId, deletedAt: null },
        select: { id: true, totalFocusedSeconds: true },
      }),
    ]);

    const todayStr = formatLocalDate(new Date(), timezone);
    const weekStartStr = getLocalWeekStartDate(todayStr, settings?.weekStartsOn ?? 1);
    const monthStartStr = getLocalMonthStartDate(todayStr);
    const earliestStr = weekStartStr < monthStartStr ? weekStartStr : monthStartStr;

    const [globalDays, skillDays] = await Promise.all([
      this.prisma.dailyActivity.findMany({
        where: {
          userId,
          activityDate: {
            gte: parseCalendarDateUtc(earliestStr),
            lte: parseCalendarDateUtc(todayStr),
          },
        },
      }),
      this.prisma.dailySkillActivity.findMany({
        where: {
          userId,
          activityDate: {
            gte: parseCalendarDateUtc(earliestStr),
            lte: parseCalendarDateUtc(todayStr),
          },
        },
      }),
    ]);

    const sumGlobalSince = (startStr: string) =>
      globalDays
        .filter((d) => d.activityDate.toISOString().slice(0, 10) >= startStr)
        .reduce((acc, d) => acc + d.totalFocusedSeconds, 0);

    const sumSkillSince = (skillId: string, startStr: string) =>
      skillDays
        .filter(
          (d) =>
            d.userSkillId === skillId && d.activityDate.toISOString().slice(0, 10) >= startStr,
        )
        .reduce((acc, d) => acc + d.totalFocusedSeconds, 0);

    const totalAllSkillsSeconds = userSkills.reduce((acc, s) => acc + s.totalFocusedSeconds, 0);

    return goals.map((goal) => {
      let focusedSeconds = 0;
      switch (goal.type) {
        case 'DAILY':
          focusedSeconds = goal.userSkillId
            ? sumSkillSince(goal.userSkillId, todayStr)
            : sumGlobalSince(todayStr);
          break;
        case 'WEEKLY':
          focusedSeconds = goal.userSkillId
            ? sumSkillSince(goal.userSkillId, weekStartStr)
            : sumGlobalSince(weekStartStr);
          break;
        case 'MONTHLY':
          focusedSeconds = goal.userSkillId
            ? sumSkillSince(goal.userSkillId, monthStartStr)
            : sumGlobalSince(monthStartStr);
          break;
        case 'TOTAL_HOURS':
          focusedSeconds = goal.userSkillId
            ? (userSkills.find((s) => s.id === goal.userSkillId)?.totalFocusedSeconds ?? 0)
            : totalAllSkillsSeconds;
          break;
      }

      return {
        ...goal,
        progress: calculateGoalProgress(goal.targetMinutes, focusedSeconds),
      };
    });
  }
}

@ApiTags('Goals')
@ApiBearerAuth()
@Controller('goals')
export class GoalsController {
  constructor(private readonly goals: GoalsService) {}

  @Get('progress')
  @ApiOperation({ summary: 'Get active goals with computed period progress' })
  getProgress(@CurrentUser() user: AuthenticatedUser) {
    return this.goals.getGoalProgress(user.id, user.timezone);
  }

  @Get()
  @ApiOperation({ summary: 'List all mastery goals' })
  listGoals(@CurrentUser() user: AuthenticatedUser) {
    return this.goals.listGoals(user.id);
  }

  @Post()
  @ApiOperation({ summary: 'Create a daily, weekly, monthly, or total-hours mastery goal' })
  createGoal(
    @CurrentUser() user: AuthenticatedUser,
    @Body({ schema: createGoalSchema }) body: CreateGoalDto,
  ) {
    return this.goals.createGoal(user.id, body);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update a mastery goal' })
  updateGoal(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', { schema: uuidParamSchema }) id: string,
    @Body({ schema: updateGoalSchema }) body: UpdateGoalDto,
  ) {
    return this.goals.updateGoal(user.id, id, body);
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete a mastery goal' })
  deleteGoal(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', { schema: uuidParamSchema }) id: string,
  ) {
    return this.goals.deleteGoal(user.id, id);
  }
}

@Module({
  controllers: [GoalsController],
  providers: [GoalsService],
  exports: [GoalsService],
})
export class GoalsModule {}
