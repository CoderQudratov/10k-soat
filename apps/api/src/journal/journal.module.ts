import {
  createJournalSchema,
  listJournalQuerySchema,
  updateJournalSchema,
  uuidParamSchema,
  type CreateJournalDto,
  type ListJournalQuery,
  type UpdateJournalDto,
} from '@10k-soat/contracts';
import { formatLocalDate, parseCalendarDateUtc } from '@10k-soat/domain';
import {
  BadRequestException,
  Body,
  ConflictException,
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
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, type AuthenticatedUser } from '../common/auth.decorators.js';
import { FocusSessionsModule } from '../focus-sessions/focus-sessions.module.js';
import { SessionRollupService } from '../focus-sessions/session-rollup.service.js';
import { PrismaService } from '../prisma/prisma.service.js';

@Injectable()
export class JournalService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly rollup: SessionRollupService,
  ) {}

  async createEntry(userId: string, timezone: string, dto: CreateJournalDto) {
    if (dto.idempotencyKey) {
      const existing = await this.prisma.practiceJournal.findUnique({
        where: { userId_idempotencyKey: { userId, idempotencyKey: dto.idempotencyKey } },
      });
      if (existing) return existing;
    }

    let resolvedSkillId = dto.userSkillId ?? null;
    if (resolvedSkillId) {
      const skill = await this.prisma.userSkill.findFirst({
        where: { id: resolvedSkillId, userId, deletedAt: null },
        select: { id: true },
      });
      if (!skill) throw new BadRequestException('Referenced userSkillId not found');
    }

    if (dto.focusSessionId) {
      const session = await this.prisma.focusSession.findFirst({
        where: { id: dto.focusSessionId, userId },
        select: { id: true, userSkillId: true, journal: { select: { id: true } } },
      });
      if (!session) throw new BadRequestException('Referenced focusSessionId not found');
      if (session.journal) {
        throw new ConflictException('Focus session already has a journal entry');
      }
      resolvedSkillId = resolvedSkillId ?? session.userSkillId;
    }

    const todayStr = formatLocalDate(new Date(), timezone);

    return this.prisma.$transaction(async (tx) => {
      const entry = await tx.practiceJournal.create({
        data: {
          userId,
          userSkillId: resolvedSkillId,
          focusSessionId: dto.focusSessionId,
          title: dto.title,
          notes: dto.notes,
          outcomes: dto.outcomes,
          moodRating: dto.moodRating,
          energyRating: dto.energyRating,
          tags: dto.tags,
          idempotencyKey: dto.idempotencyKey,
        },
      });

      await tx.dailyActivity.upsert({
        where: {
          userId_activityDate: {
            userId,
            activityDate: parseCalendarDateUtc(todayStr),
          },
        },
        update: { journalEntriesCount: { increment: 1 } },
        create: {
          userId,
          activityDate: parseCalendarDateUtc(todayStr),
          journalEntriesCount: 1,
        },
      });

      await this.rollup.evaluateAndUnlockAchievements(tx, userId);
      return entry;
    });
  }

  async listEntries(userId: string, query: ListJournalQuery) {
    const items = await this.prisma.practiceJournal.findMany({
      where: {
        userId,
        deletedAt: null,
        ...(query.userSkillId ? { userSkillId: query.userSkillId } : {}),
        ...(query.focusSessionId ? { focusSessionId: query.focusSessionId } : {}),
        ...(query.tag ? { tags: { has: query.tag } } : {}),
        ...(query.from || query.to
          ? {
              createdAt: {
                ...(query.from ? { gte: new Date(query.from) } : {}),
                ...(query.to ? { lte: new Date(query.to) } : {}),
              },
            }
          : {}),
      },
      include: {
        userSkill: {
          select: { id: true, customName: true, skill: { select: { name: true } } },
        },
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: query.limit + 1,
      ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
    });

    const hasMore = items.length > query.limit;
    const sliced = hasMore ? items.slice(0, query.limit) : items;
    const nextCursor = hasMore ? (sliced[sliced.length - 1]?.id ?? null) : null;

    return {
      data: sliced,
      meta: { nextCursor, hasMore },
    };
  }

  async getEntry(userId: string, id: string) {
    const entry = await this.prisma.practiceJournal.findFirst({
      where: { id, userId, deletedAt: null },
    });
    if (!entry) throw new NotFoundException('Journal entry not found');
    return entry;
  }

  async updateEntry(userId: string, id: string, dto: UpdateJournalDto) {
    const existing = await this.prisma.practiceJournal.findFirst({
      where: { id, userId, deletedAt: null },
    });
    if (!existing) throw new NotFoundException('Journal entry not found');

    if (dto.userSkillId) {
      const owned = await this.prisma.userSkill.findFirst({
        where: { id: dto.userSkillId, userId, deletedAt: null },
        select: { id: true },
      });
      if (!owned) throw new BadRequestException('Referenced userSkillId not found');
    }

    return this.prisma.practiceJournal.update({
      where: { id: existing.id },
      data: {
        ...dto,
        version: { increment: 1 },
      },
    });
  }

  async deleteEntry(userId: string, id: string) {
    const res = await this.prisma.practiceJournal.updateMany({
      where: { id, userId, deletedAt: null },
      data: { deletedAt: new Date(), version: { increment: 1 } },
    });
    if (res.count === 0) throw new NotFoundException('Journal entry not found');
  }
}

@ApiTags('Practice Journal')
@ApiBearerAuth()
@Controller('journal')
export class JournalController {
  constructor(private readonly journal: JournalService) {}

  @Get()
  @ApiOperation({ summary: 'List practice journal entries with cursor pagination and filters' })
  list(
    @CurrentUser() user: AuthenticatedUser,
    @Query({ schema: listJournalQuerySchema }) query: ListJournalQuery,
  ) {
    return this.journal.listEntries(user.id, query);
  }

  @Post()
  @ApiOperation({ summary: 'Create a practice journal entry' })
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body({ schema: createJournalSchema }) body: CreateJournalDto,
  ) {
    return this.journal.createEntry(user.id, user.timezone, body);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get a single practice journal entry' })
  getOne(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', { schema: uuidParamSchema }) id: string,
  ) {
    return this.journal.getEntry(user.id, id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update a practice journal entry' })
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', { schema: uuidParamSchema }) id: string,
    @Body({ schema: updateJournalSchema }) body: UpdateJournalDto,
  ) {
    return this.journal.updateEntry(user.id, id, body);
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Soft-delete a practice journal entry' })
  remove(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', { schema: uuidParamSchema }) id: string,
  ) {
    return this.journal.deleteEntry(user.id, id);
  }
}

@Module({
  imports: [FocusSessionsModule],
  controllers: [JournalController],
  providers: [JournalService],
  exports: [JournalService],
})
export class JournalModule {}
