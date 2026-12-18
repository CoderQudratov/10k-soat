import { Controller, Get, Injectable, Module } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, type AuthenticatedUser } from '../common/auth.decorators.js';
import { PrismaService } from '../prisma/prisma.service.js';

@Injectable()
export class AchievementsService {
  constructor(private readonly prisma: PrismaService) {}

  async listForUser(userId: string) {
    const [catalog, unlocked] = await Promise.all([
      this.prisma.achievement.findMany({
        orderBy: [{ category: 'asc' }, { thresholdValue: 'asc' }],
      }),
      this.prisma.userAchievement.findMany({
        where: { userId },
      }),
    ]);

    const unlockedMap = new Map(unlocked.map((u) => [u.achievementId, u.unlockedAt]));

    return catalog.map((a) => ({
      ...a,
      unlocked: unlockedMap.has(a.id),
      unlockedAt: unlockedMap.get(a.id) ?? null,
    }));
  }
}

@ApiTags('Achievements')
@ApiBearerAuth()
@Controller('achievements')
export class AchievementsController {
  constructor(private readonly achievements: AchievementsService) {}

  @Get()
  @ApiOperation({ summary: 'List all achievements with user unlock status' })
  list(@CurrentUser() user: AuthenticatedUser) {
    return this.achievements.listForUser(user.id);
  }
}

@Module({
  controllers: [AchievementsController],
  providers: [AchievementsService],
  exports: [AchievementsService],
})
export class AchievementsModule {}
