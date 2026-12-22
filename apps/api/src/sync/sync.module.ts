import {
  createJournalSchema,
  createManualSessionSchema,
  createTaskSchema,
  syncPullQuerySchema,
  syncPushSchema,
  updateJournalSchema,
  updateSettingsSchema,
  updateTaskSchema,
  updateUserSkillSchema,
  type SyncMutationItem,
  type SyncMutationReceipt,
  type SyncPullQuery,
  type SyncPushDto,
} from '@10k-soat/contracts';
import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Get,
  HttpCode,
  Injectable,
  Module,
  NotFoundException,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, type AuthenticatedUser } from '../common/auth.decorators.js';
import { FocusSessionsModule } from '../focus-sessions/focus-sessions.module.js';
import { FocusSessionsService } from '../focus-sessions/focus-sessions.service.js';
import { JournalModule } from '../journal/journal.module.js';
import { JournalService } from '../journal/journal.module.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SettingsModule, SettingsService } from '../settings/settings.module.js';
import { SkillsModule } from '../skills/skills.module.js';
import { SkillsService } from '../skills/skills.service.js';
import { TasksModule, TasksService } from '../tasks/tasks.module.js';

@Injectable()
export class SyncService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly focusSessions: FocusSessionsService,
    private readonly journal: JournalService,
    private readonly skills: SkillsService,
    private readonly settings: SettingsService,
    private readonly tasks: TasksService,
  ) {}

  async push(userId: string, timezone: string, dto: SyncPushDto) {
    const device = await this.prisma.device.findFirst({
      where: { id: dto.deviceId, userId },
    });
    if (!device) {
      throw new BadRequestException('Referenced device does not belong to user');
    }

    await this.prisma.device.update({
      where: { id: device.id },
      data: { lastSeenAt: new Date() },
    });

    const sorted = [...dto.mutations].sort(
      (a, b) => new Date(a.clientTimestamp).getTime() - new Date(b.clientTimestamp).getTime(),
    );

    const receipts: SyncMutationReceipt[] = [];

    for (const item of sorted) {
      const existingLog = await this.prisma.syncMutationLog.findUnique({
        where: {
          userId_clientMutationId: {
            userId,
            clientMutationId: item.clientMutationId,
          },
        },
      });
      if (existingLog) {
        receipts.push({
          clientMutationId: item.clientMutationId,
          status: 'DUPLICATE',
          serverEntityId: existingLog.entityId ?? undefined,
          reason: 'Mutation already processed',
        });
        continue;
      }

      const receipt = await this.applyMutation(userId, timezone, dto.deviceId, item);
      await this.prisma.syncMutationLog.create({
        data: {
          userId,
          deviceId: dto.deviceId,
          clientMutationId: item.clientMutationId,
          operation: item.operation,
          entityId: receipt.serverEntityId,
          status: receipt.status,
          reason: receipt.reason?.slice(0, 500),
        },
      });
      receipts.push(receipt);
    }

    return {
      deviceId: dto.deviceId,
      serverTimestamp: new Date().toISOString(),
      receipts,
    };
  }

  private async applyMutation(
    userId: string,
    timezone: string,
    deviceId: string,
    item: SyncMutationItem,
  ): Promise<SyncMutationReceipt> {
    try {
      switch (item.operation) {
        case 'MANUAL_SESSION_CREATE': {
          const parsed = createManualSessionSchema.parse({
            ...item.payload,
            deviceId: item.payload.deviceId ?? deviceId,
            idempotencyKey: item.payload.idempotencyKey ?? item.clientMutationId,
          });
          const res = await this.focusSessions.createManualSession(
            userId,
            timezone,
            parsed,
            'OFFLINE_SYNC',
          );
          return {
            clientMutationId: item.clientMutationId,
            status: res.duplicate ? 'DUPLICATE' : 'APPLIED',
            serverEntityId: res.session.id,
          };
        }

        case 'JOURNAL_CREATE': {
          const parsed = createJournalSchema.parse({
            ...item.payload,
            idempotencyKey: item.payload.idempotencyKey ?? item.clientMutationId,
          });
          const entry = await this.journal.createEntry(userId, timezone, parsed);
          return {
            clientMutationId: item.clientMutationId,
            status: 'APPLIED',
            serverEntityId: entry.id,
            serverVersion: entry.version,
          };
        }

        case 'JOURNAL_UPDATE': {
          if (!item.entityId) throw new BadRequestException('entityId is required');
          const existing = await this.prisma.practiceJournal.findFirst({
            where: { id: item.entityId, userId, deletedAt: null },
          });
          if (!existing) throw new NotFoundException('Journal entry not found');
          if (item.expectedVersion !== undefined && existing.version !== item.expectedVersion) {
            return {
              clientMutationId: item.clientMutationId,
              status: 'CONFLICT',
              serverEntityId: existing.id,
              serverVersion: existing.version,
              reason: `Version mismatch: expected ${item.expectedVersion}, server is ${existing.version}`,
            };
          }
          const parsed = updateJournalSchema.parse(item.payload);
          const updated = await this.journal.updateEntry(userId, item.entityId, parsed);
          return {
            clientMutationId: item.clientMutationId,
            status: 'APPLIED',
            serverEntityId: updated.id,
            serverVersion: updated.version,
          };
        }

        case 'JOURNAL_DELETE': {
          if (!item.entityId) throw new BadRequestException('entityId is required');
          await this.journal.deleteEntry(userId, item.entityId);
          return {
            clientMutationId: item.clientMutationId,
            status: 'APPLIED',
            serverEntityId: item.entityId,
          };
        }

        case 'USER_SKILL_UPDATE': {
          if (!item.entityId) throw new BadRequestException('entityId is required');
          const existing = await this.prisma.userSkill.findFirst({
            where: { id: item.entityId, userId, deletedAt: null },
          });
          if (!existing) throw new NotFoundException('User skill not found');
          if (item.expectedVersion !== undefined && existing.version !== item.expectedVersion) {
            return {
              clientMutationId: item.clientMutationId,
              status: 'CONFLICT',
              serverEntityId: existing.id,
              serverVersion: existing.version,
              reason: `Version mismatch: expected ${item.expectedVersion}, server is ${existing.version}`,
            };
          }
          const parsed = updateUserSkillSchema.parse(item.payload);
          const updated = await this.skills.updateUserSkill(userId, item.entityId, parsed);
          return {
            clientMutationId: item.clientMutationId,
            status: 'APPLIED',
            serverEntityId: updated.id,
            serverVersion: updated.version,
          };
        }

        case 'SETTINGS_UPDATE': {
          const existing = await this.settings.getSettings(userId);
          if (item.expectedVersion !== undefined && existing.version !== item.expectedVersion) {
            return {
              clientMutationId: item.clientMutationId,
              status: 'CONFLICT',
              serverEntityId: existing.id,
              serverVersion: existing.version,
              reason: `Version mismatch: expected ${item.expectedVersion}, server is ${existing.version}`,
            };
          }
          const parsed = updateSettingsSchema.parse(item.payload);
          const updated = await this.settings.updateSettings(userId, parsed);
          return {
            clientMutationId: item.clientMutationId,
            status: 'APPLIED',
            serverEntityId: updated.id,
            serverVersion: updated.version,
          };
        }

        case 'TASK_CREATE': {
          const parsed = createTaskSchema.parse({
            ...item.payload,
            idempotencyKey: item.payload.idempotencyKey ?? item.clientMutationId,
          });
          const created = await this.tasks.createTask(userId, parsed);
          return {
            clientMutationId: item.clientMutationId,
            status: 'APPLIED',
            serverEntityId: created.id,
            serverVersion: created.version,
          };
        }

        case 'TASK_UPDATE': {
          if (!item.entityId) throw new BadRequestException('entityId is required');
          const existing = await this.prisma.practiceTask.findFirst({
            where: { id: item.entityId, userId, deletedAt: null },
          });
          if (!existing) throw new NotFoundException('Task not found');
          if (item.expectedVersion !== undefined && existing.version !== item.expectedVersion) {
            return {
              clientMutationId: item.clientMutationId,
              status: 'CONFLICT',
              serverEntityId: existing.id,
              serverVersion: existing.version,
              reason: `Version mismatch: expected ${item.expectedVersion}, server is ${existing.version}`,
            };
          }
          const parsed = updateTaskSchema.parse(item.payload);
          const updated = await this.tasks.updateTask(userId, item.entityId, parsed);
          return {
            clientMutationId: item.clientMutationId,
            status: 'APPLIED',
            serverEntityId: updated.id,
            serverVersion: updated.version,
          };
        }

        case 'TASK_DELETE': {
          if (!item.entityId) throw new BadRequestException('entityId is required');
          await this.tasks.deleteTask(userId, item.entityId);
          return {
            clientMutationId: item.clientMutationId,
            status: 'APPLIED',
            serverEntityId: item.entityId,
          };
        }
      }
    } catch (err) {
      if (err instanceof ConflictException) {
        return {
          clientMutationId: item.clientMutationId,
          status: 'CONFLICT',
          reason: err.message,
        };
      }
      return {
        clientMutationId: item.clientMutationId,
        status: 'REJECTED',
        reason: err instanceof Error ? err.message : 'Invalid mutation payload',
      };
    }
  }

  async pull(userId: string, query: SyncPullQuery) {
    let cursorDate = query.cursor ? new Date(query.cursor) : new Date(0);

    if (!query.cursor && query.deviceId) {
      const existingCursor = await this.prisma.syncCursor.findUnique({
        where: { userId_deviceId: { userId, deviceId: query.deviceId } },
      });
      if (existingCursor) {
        cursorDate = existingCursor.lastSyncedAt;
      }
    }

    const serverTimestamp = new Date();

    const [
      profile,
      settings,
      userSkills,
      masteryGoals,
      focusSessions,
      journals,
      tasks,
      streaks,
      achievements,
      notifications,
    ] = await Promise.all([
      this.prisma.userProfile.findFirst({
        where: { userId, updatedAt: { gt: cursorDate } },
      }),
      this.prisma.userSettings.findFirst({
        where: { userId, updatedAt: { gt: cursorDate } },
      }),
      this.prisma.userSkill.findMany({
        where: { userId, updatedAt: { gt: cursorDate } },
        include: { skill: { select: { id: true, name: true, slug: true } } },
        orderBy: { updatedAt: 'asc' },
      }),
      this.prisma.masteryGoal.findMany({
        where: { userId, updatedAt: { gt: cursorDate } },
        orderBy: { updatedAt: 'asc' },
      }),
      this.prisma.focusSession.findMany({
        where: { userId, updatedAt: { gt: cursorDate } },
        include: { events: { orderBy: { occurredAt: 'asc' } } },
        orderBy: { updatedAt: 'asc' },
        take: 200,
      }),
      this.prisma.practiceJournal.findMany({
        where: { userId, updatedAt: { gt: cursorDate } },
        orderBy: { updatedAt: 'asc' },
        take: 200,
      }),
      this.prisma.practiceTask.findMany({
        where: { userId, updatedAt: { gt: cursorDate } },
        orderBy: { updatedAt: 'asc' },
        take: 200,
      }),
      this.prisma.streak.findMany({
        where: { userId, updatedAt: { gt: cursorDate } },
      }),
      this.prisma.userAchievement.findMany({
        where: { userId, unlockedAt: { gt: cursorDate } },
        include: { achievement: true },
      }),
      this.prisma.notification.findMany({
        where: { userId, updatedAt: { gt: cursorDate } },
        orderBy: { createdAt: 'desc' },
        take: 100,
      }),
    ]);

    if (query.deviceId) {
      const ownedDevice = await this.prisma.device.findFirst({
        where: { id: query.deviceId, userId },
        select: { id: true },
      });
      if (ownedDevice) {
        await this.prisma.syncCursor.upsert({
          where: { userId_deviceId: { userId, deviceId: query.deviceId } },
          update: { lastSyncedAt: serverTimestamp },
          create: { userId, deviceId: query.deviceId, lastSyncedAt: serverTimestamp },
        });
      }
    }

    return {
      cursorUsed: cursorDate.toISOString(),
      serverTimestamp: serverTimestamp.toISOString(),
      changes: {
        profile,
        settings,
        userSkills,
        masteryGoals,
        focusSessions,
        journals,
        tasks: tasks.map((t) => ({
          ...t,
          plannedDate: t.plannedDate ? t.plannedDate.toISOString().slice(0, 10) : null,
        })),
        streaks,
        achievements,
        notifications,
      },
    };
  }
}

@ApiTags('Sync')
@ApiBearerAuth()
@Controller('sync')
export class SyncController {
  constructor(private readonly sync: SyncService) {}

  @Post('push')
  @HttpCode(200)
  @ApiOperation({ summary: 'Push a batch of idempotent offline mutations' })
  push(
    @CurrentUser() user: AuthenticatedUser,
    @Body({ schema: syncPushSchema }) body: SyncPushDto,
  ) {
    return this.sync.push(user.id, user.timezone, body);
  }

  @Get('pull')
  @ApiOperation({ summary: 'Pull incremental server changes since cursor timestamp' })
  pull(
    @CurrentUser() user: AuthenticatedUser,
    @Query({ schema: syncPullQuerySchema }) query: SyncPullQuery,
  ) {
    return this.sync.pull(user.id, query);
  }
}

@Module({
  imports: [FocusSessionsModule, JournalModule, SkillsModule, SettingsModule, TasksModule],
  controllers: [SyncController],
  providers: [SyncService],
  exports: [SyncService],
})
export class SyncModule {}
