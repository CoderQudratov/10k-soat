import type {
  CompleteFocusSessionDto,
  CreateManualSessionDto,
  ListFocusSessionsQuery,
  SessionTransitionDto,
  StartFocusSessionDto,
} from '@10k-soat/contracts';
import { Prisma } from '@10k-soat/database';
import {
  computeSessionDurations,
  hasOverlappingSession,
  MAX_SESSION_FOCUSED_SECONDS,
  MIN_COMPLETED_SESSION_SECONDS,
} from '@10k-soat/domain';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { SessionRollupService } from './session-rollup.service.js';

@Injectable()
export class FocusSessionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly rollup: SessionRollupService,
  ) {}

  private parseTimestamp(iso?: string): Date {
    const dt = iso ? new Date(iso) : new Date();
    const maxFuture = Date.now() + 5 * 60 * 1000;
    if (dt.getTime() > maxFuture) {
      throw new BadRequestException('Timestamp cannot be in the future');
    }
    return dt;
  }

  private async verifyDeviceOwned(userId: string, deviceId?: string) {
    if (!deviceId) return null;
    const device = await this.prisma.device.findFirst({
      where: { id: deviceId, userId },
      select: { id: true },
    });
    if (!device) {
      throw new BadRequestException('Referenced device does not belong to user');
    }
    return device.id;
  }

  async getActiveSession(userId: string) {
    const session = await this.prisma.focusSession.findFirst({
      where: {
        userId,
        status: { in: ['ACTIVE', 'PAUSED'] },
      },
      include: {
        events: { orderBy: { occurredAt: 'asc' } },
        userSkill: {
          select: {
            id: true,
            customName: true,
            targetHours: true,
            skill: { select: { name: true } },
          },
        },
      },
    });
    if (!session) return null;

    const live = computeSessionDurations(
      session.events.map((e) => ({ eventType: e.eventType, occurredAt: e.occurredAt })),
      new Date(),
    );

    return {
      ...session,
      liveMetrics: {
        focusedSeconds: live.focusedSeconds,
        pausedSeconds: live.pausedSeconds,
        breakSeconds: live.breakSeconds,
        interruptionCount: live.interruptionCount,
        currentPhase: live.phase,
      },
    };
  }

  async startSession(userId: string, dto: StartFocusSessionDto) {
    const existingByIdem = await this.prisma.focusSession.findUnique({
      where: { userId_idempotencyKey: { userId, idempotencyKey: dto.idempotencyKey } },
      include: { events: { orderBy: { occurredAt: 'asc' } } },
    });
    if (existingByIdem) {
      return existingByIdem;
    }

    const userSkill = await this.prisma.userSkill.findFirst({
      where: { id: dto.userSkillId, userId, deletedAt: null },
      select: { id: true },
    });
    if (!userSkill) {
      throw new BadRequestException('Tracked skill not found');
    }

    const deviceId = await this.verifyDeviceOwned(userId, dto.deviceId);
    const startedAt = this.parseTimestamp(dto.startedAt);

    try {
      return await this.prisma.$transaction(async (tx) => {
        const active = await tx.focusSession.findFirst({
          where: { userId, status: { in: ['ACTIVE', 'PAUSED'] } },
          select: { id: true },
        });
        if (active) {
          throw new ConflictException({
            code: 'ACTIVE_SESSION_EXISTS',
            message: 'An active or paused focus session already exists on your account',
            details: { activeSessionId: active.id },
          });
        }

        const created = await tx.focusSession.create({
          data: {
            userId,
            userSkillId: dto.userSkillId,
            deviceId,
            mode: dto.mode,
            status: 'ACTIVE',
            source: 'TIMER',
            plannedDurationSeconds: dto.plannedDurationSeconds,
            startedAt,
            notes: dto.notes,
            idempotencyKey: dto.idempotencyKey,
            events: {
              create: {
                deviceId,
                eventType: 'STARTED',
                occurredAt: startedAt,
              },
            },
          },
          include: { events: { orderBy: { occurredAt: 'asc' } } },
        });

        return created;
      });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        const retryIdem = await this.prisma.focusSession.findUnique({
          where: { userId_idempotencyKey: { userId, idempotencyKey: dto.idempotencyKey } },
          include: { events: { orderBy: { occurredAt: 'asc' } } },
        });
        if (retryIdem) return retryIdem;

        const active = await this.prisma.focusSession.findFirst({
          where: { userId, status: { in: ['ACTIVE', 'PAUSED'] } },
          select: { id: true },
        });
        throw new ConflictException({
          code: 'ACTIVE_SESSION_EXISTS',
          message: 'An active or paused focus session already exists on your account',
          details: { activeSessionId: active?.id },
        });
      }
      throw err;
    }
  }

  private async loadOwnedActiveOrPaused(userId: string, id: string) {
    const session = await this.prisma.focusSession.findFirst({
      where: { id, userId },
      include: { events: { orderBy: { occurredAt: 'asc' } } },
    });
    if (!session) throw new NotFoundException('Focus session not found');
    if (session.status !== 'ACTIVE' && session.status !== 'PAUSED') {
      throw new ConflictException(`Cannot transition session in ${session.status} status`);
    }
    return session;
  }

  private validateMonotonicEventTime(
    events: Array<{ occurredAt: Date }>,
    occurredAt: Date,
  ): Date {
    const last = events[events.length - 1];
    if (last && occurredAt.getTime() < last.occurredAt.getTime()) {
      throw new BadRequestException('Event timestamp cannot precede previous session event');
    }
    return occurredAt;
  }

  async pauseSession(userId: string, id: string, dto: SessionTransitionDto) {
    const session = await this.loadOwnedActiveOrPaused(userId, id);
    if (session.status === 'PAUSED') {
      return session;
    }
    const deviceId = await this.verifyDeviceOwned(userId, dto.deviceId);
    const occurredAt = this.validateMonotonicEventTime(
      session.events,
      this.parseTimestamp(dto.occurredAt),
    );

    const updatedEvents = [
      ...session.events.map((e) => ({ eventType: e.eventType, occurredAt: e.occurredAt })),
      { eventType: 'PAUSED' as const, occurredAt },
    ];
    const breakdown = computeSessionDurations(updatedEvents, occurredAt);

    return this.prisma.focusSession.update({
      where: { id: session.id },
      data: {
        status: 'PAUSED',
        focusedSeconds: breakdown.focusedSeconds,
        pausedSeconds: breakdown.pausedSeconds,
        breakSeconds: breakdown.breakSeconds,
        interruptionCount: breakdown.interruptionCount,
        events: {
          create: {
            deviceId,
            eventType: 'PAUSED',
            occurredAt,
            metadata: dto.reason ? { reason: dto.reason } : undefined,
          },
        },
      },
      include: { events: { orderBy: { occurredAt: 'asc' } } },
    });
  }

  async resumeSession(userId: string, id: string, dto: SessionTransitionDto) {
    const session = await this.loadOwnedActiveOrPaused(userId, id);
    const deviceId = await this.verifyDeviceOwned(userId, dto.deviceId);
    const occurredAt = this.validateMonotonicEventTime(
      session.events,
      this.parseTimestamp(dto.occurredAt),
    );

    const lastBreakdown = computeSessionDurations(
      session.events.map((e) => ({ eventType: e.eventType, occurredAt: e.occurredAt })),
      occurredAt,
    );
    if (session.status === 'ACTIVE' && lastBreakdown.phase === 'FOCUSED') {
      return session;
    }

    const eventsToCreate: Array<{
      deviceId: string | null;
      eventType: 'DEVICE_SWITCHED' | 'RESUMED';
      occurredAt: Date;
    }> = [];

    if (deviceId && session.deviceId && deviceId !== session.deviceId) {
      eventsToCreate.push({
        deviceId,
        eventType: 'DEVICE_SWITCHED',
        occurredAt,
      });
    }
    eventsToCreate.push({
      deviceId,
      eventType: 'RESUMED',
      occurredAt,
    });

    const simulated = [
      ...session.events.map((e) => ({ eventType: e.eventType, occurredAt: e.occurredAt })),
      { eventType: 'RESUMED' as const, occurredAt },
    ];
    const breakdown = computeSessionDurations(simulated, occurredAt);

    return this.prisma.focusSession.update({
      where: { id: session.id },
      data: {
        status: 'ACTIVE',
        ...(deviceId ? { deviceId } : {}),
        focusedSeconds: breakdown.focusedSeconds,
        pausedSeconds: breakdown.pausedSeconds,
        breakSeconds: breakdown.breakSeconds,
        interruptionCount: breakdown.interruptionCount,
        events: {
          create: eventsToCreate,
        },
      },
      include: { events: { orderBy: { occurredAt: 'asc' } } },
    });
  }

  async startBreak(userId: string, id: string, dto: SessionTransitionDto) {
    const session = await this.loadOwnedActiveOrPaused(userId, id);
    const deviceId = await this.verifyDeviceOwned(userId, dto.deviceId);
    const occurredAt = this.validateMonotonicEventTime(
      session.events,
      this.parseTimestamp(dto.occurredAt),
    );

    const simulated = [
      ...session.events.map((e) => ({ eventType: e.eventType, occurredAt: e.occurredAt })),
      { eventType: 'BREAK_STARTED' as const, occurredAt },
    ];
    const breakdown = computeSessionDurations(simulated, occurredAt);

    return this.prisma.focusSession.update({
      where: { id: session.id },
      data: {
        status: 'ACTIVE',
        focusedSeconds: breakdown.focusedSeconds,
        pausedSeconds: breakdown.pausedSeconds,
        breakSeconds: breakdown.breakSeconds,
        events: {
          create: {
            deviceId,
            eventType: 'BREAK_STARTED',
            occurredAt,
          },
        },
      },
      include: { events: { orderBy: { occurredAt: 'asc' } } },
    });
  }

  async endBreak(userId: string, id: string, dto: SessionTransitionDto) {
    const session = await this.loadOwnedActiveOrPaused(userId, id);
    const deviceId = await this.verifyDeviceOwned(userId, dto.deviceId);
    const occurredAt = this.validateMonotonicEventTime(
      session.events,
      this.parseTimestamp(dto.occurredAt),
    );

    const simulated = [
      ...session.events.map((e) => ({ eventType: e.eventType, occurredAt: e.occurredAt })),
      { eventType: 'BREAK_ENDED' as const, occurredAt },
    ];
    const breakdown = computeSessionDurations(simulated, occurredAt);

    return this.prisma.focusSession.update({
      where: { id: session.id },
      data: {
        status: 'ACTIVE',
        focusedSeconds: breakdown.focusedSeconds,
        pausedSeconds: breakdown.pausedSeconds,
        breakSeconds: breakdown.breakSeconds,
        events: {
          create: {
            deviceId,
            eventType: 'BREAK_ENDED',
            occurredAt,
          },
        },
      },
      include: { events: { orderBy: { occurredAt: 'asc' } } },
    });
  }

  async completeSession(
    userId: string,
    timezone: string,
    id: string,
    dto: CompleteFocusSessionDto,
  ) {
    const session = await this.loadOwnedActiveOrPaused(userId, id);
    const deviceId = await this.verifyDeviceOwned(userId, dto.deviceId);
    const completedAt = this.validateMonotonicEventTime(
      session.events,
      this.parseTimestamp(dto.completedAt),
    );

    const simulated = [
      ...session.events.map((e) => ({ eventType: e.eventType, occurredAt: e.occurredAt })),
      { eventType: 'COMPLETED' as const, occurredAt: completedAt },
    ];
    const breakdown = computeSessionDurations(simulated, completedAt);

    if (breakdown.focusedSeconds < MIN_COMPLETED_SESSION_SECONDS) {
      throw new UnprocessableEntityException(
        `Focused duration (${breakdown.focusedSeconds}s) is below minimum ${MIN_COMPLETED_SESSION_SECONDS}s; discard instead`,
      );
    }
    if (breakdown.focusedSeconds > MAX_SESSION_FOCUSED_SECONDS) {
      throw new UnprocessableEntityException(
        `Focused duration exceeds maximum ${MAX_SESSION_FOCUSED_SECONDS}s`,
      );
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.focusSession.update({
        where: { id: session.id },
        data: {
          status: 'COMPLETED',
          endedAt: completedAt,
          focusedSeconds: breakdown.focusedSeconds,
          pausedSeconds: breakdown.pausedSeconds,
          breakSeconds: breakdown.breakSeconds,
          interruptionCount: breakdown.interruptionCount,
          ...(dto.notes !== undefined ? { notes: dto.notes } : {}),
          events: {
            create: {
              deviceId,
              eventType: 'COMPLETED',
              occurredAt: completedAt,
            },
          },
        },
        include: { events: { orderBy: { occurredAt: 'asc' } } },
      });

      const rollupResult = await this.rollup.applyCompletedSessionRollup(tx, {
        userId,
        userSkillId: session.userSkillId,
        sessionId: session.id,
        focusedSeconds: breakdown.focusedSeconds,
        focusedIntervals: breakdown.focusedIntervals,
        endedAt: completedAt,
        timezone,
      });

      return {
        session: updated,
        rollup: rollupResult,
      };
    });
  }

  async abandonSession(userId: string, id: string, dto: SessionTransitionDto) {
    const session = await this.loadOwnedActiveOrPaused(userId, id);
    const deviceId = await this.verifyDeviceOwned(userId, dto.deviceId);
    const occurredAt = this.validateMonotonicEventTime(
      session.events,
      this.parseTimestamp(dto.occurredAt),
    );

    const simulated = [
      ...session.events.map((e) => ({ eventType: e.eventType, occurredAt: e.occurredAt })),
      { eventType: 'ABANDONED' as const, occurredAt },
    ];
    const breakdown = computeSessionDurations(simulated, occurredAt);

    return this.prisma.focusSession.update({
      where: { id: session.id },
      data: {
        status: 'ABANDONED',
        endedAt: occurredAt,
        focusedSeconds: breakdown.focusedSeconds,
        pausedSeconds: breakdown.pausedSeconds,
        breakSeconds: breakdown.breakSeconds,
        interruptionCount: breakdown.interruptionCount,
        events: {
          create: {
            deviceId,
            eventType: 'ABANDONED',
            occurredAt,
            metadata: dto.reason ? { reason: dto.reason } : undefined,
          },
        },
      },
      include: { events: { orderBy: { occurredAt: 'asc' } } },
    });
  }

  async discardSession(userId: string, id: string, dto: SessionTransitionDto) {
    const session = await this.loadOwnedActiveOrPaused(userId, id);
    const deviceId = await this.verifyDeviceOwned(userId, dto.deviceId);
    const occurredAt = this.validateMonotonicEventTime(
      session.events,
      this.parseTimestamp(dto.occurredAt),
    );

    return this.prisma.focusSession.update({
      where: { id: session.id },
      data: {
        status: 'DISCARDED',
        endedAt: occurredAt,
        focusedSeconds: 0,
        pausedSeconds: 0,
        breakSeconds: 0,
        events: {
          create: {
            deviceId,
            eventType: 'DISCARDED',
            occurredAt,
            metadata: dto.reason ? { reason: dto.reason } : undefined,
          },
        },
      },
      include: { events: { orderBy: { occurredAt: 'asc' } } },
    });
  }

  async createManualSession(
    userId: string,
    timezone: string,
    dto: CreateManualSessionDto,
    source: 'MANUAL' | 'OFFLINE_SYNC' = 'MANUAL',
  ) {
    const existingByIdem = await this.prisma.focusSession.findUnique({
      where: { userId_idempotencyKey: { userId, idempotencyKey: dto.idempotencyKey } },
      include: { events: { orderBy: { occurredAt: 'asc' } } },
    });
    if (existingByIdem) {
      return { session: existingByIdem, duplicate: true };
    }

    const userSkill = await this.prisma.userSkill.findFirst({
      where: { id: dto.userSkillId, userId, deletedAt: null },
      select: { id: true },
    });
    if (!userSkill) {
      throw new BadRequestException('Tracked skill not found');
    }

    const deviceId = await this.verifyDeviceOwned(userId, dto.deviceId);
    const startedAt = this.parseTimestamp(dto.startedAt);
    const endedAt = this.parseTimestamp(dto.endedAt);

    const wallSeconds = Math.round((endedAt.getTime() - startedAt.getTime()) / 1000);
    const focusedSeconds = wallSeconds - dto.breakSeconds - dto.pausedSeconds;

    if (focusedSeconds < MIN_COMPLETED_SESSION_SECONDS) {
      throw new UnprocessableEntityException(
        `Net focused duration (${focusedSeconds}s) must be at least ${MIN_COMPLETED_SESSION_SECONDS}s`,
      );
    }
    if (focusedSeconds > MAX_SESSION_FOCUSED_SECONDS) {
      throw new UnprocessableEntityException(
        `Net focused duration exceeds maximum ${MAX_SESSION_FOCUSED_SECONDS}s`,
      );
    }

    // Check overlapping completed/active sessions for this user
    const nearby = await this.prisma.focusSession.findMany({
      where: {
        userId,
        status: { in: ['COMPLETED', 'ACTIVE', 'PAUSED'] },
        startedAt: { lt: endedAt },
        OR: [{ endedAt: { gt: startedAt } }, { endedAt: null }],
      },
      select: { id: true, startedAt: true, endedAt: true },
    });

    const overlapping = hasOverlappingSession(
      { start: startedAt, end: endedAt },
      nearby.map((s) => ({ start: s.startedAt, end: s.endedAt ?? new Date() })),
    );
    if (overlapping) {
      throw new ConflictException({
        code: 'OVERLAPPING_SESSION',
        message: 'Manual session overlaps an existing recorded session',
      });
    }

    const result = await this.prisma.$transaction(async (tx) => {
      const created = await tx.focusSession.create({
        data: {
          userId,
          userSkillId: dto.userSkillId,
          deviceId,
          mode: dto.mode,
          status: 'COMPLETED',
          source,
          startedAt,
          endedAt,
          focusedSeconds,
          pausedSeconds: dto.pausedSeconds,
          breakSeconds: dto.breakSeconds,
          notes: dto.notes,
          idempotencyKey: dto.idempotencyKey,
          events: {
            create: [
              { deviceId, eventType: 'STARTED', occurredAt: startedAt },
              { deviceId, eventType: 'COMPLETED', occurredAt: endedAt },
            ],
          },
        },
        include: { events: { orderBy: { occurredAt: 'asc' } } },
      });

      const rollupResult = await this.rollup.applyCompletedSessionRollup(tx, {
        userId,
        userSkillId: dto.userSkillId,
        sessionId: created.id,
        focusedSeconds,
        focusedIntervals: [
          {
            start: startedAt,
            end: new Date(startedAt.getTime() + focusedSeconds * 1000),
          },
        ],
        endedAt,
        timezone,
      });

      return { session: created, rollup: rollupResult, duplicate: false };
    });

    return result;
  }

  async listSessions(userId: string, query: ListFocusSessionsQuery) {
    const items = await this.prisma.focusSession.findMany({
      where: {
        userId,
        ...(query.userSkillId ? { userSkillId: query.userSkillId } : {}),
        ...(query.status ? { status: query.status } : {}),
        ...(query.mode ? { mode: query.mode } : {}),
        ...(query.from || query.to
          ? {
              startedAt: {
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
      orderBy: [{ startedAt: 'desc' }, { id: 'desc' }],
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

  async getSession(userId: string, id: string) {
    const session = await this.prisma.focusSession.findFirst({
      where: { id, userId },
      include: {
        events: { orderBy: { occurredAt: 'asc' } },
        userSkill: {
          select: { id: true, customName: true, skill: { select: { name: true } } },
        },
        journal: true,
      },
    });
    if (!session) throw new NotFoundException('Focus session not found');
    return session;
  }
}
