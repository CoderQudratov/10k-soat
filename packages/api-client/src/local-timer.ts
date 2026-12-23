import type { FocusEventType, FocusMode, FocusSessionStatus } from '@10k-soat/contracts';
import type { TenKSoatClient } from './client.js';
import { isNetworkError } from './offline.js';
import type { OfflineSyncQueue } from './sync-queue.js';
import { computeLiveSessionMetrics } from './timer-engine.js';
import type { ActiveSessionResponse } from './types.js';

export type LocalTimerSyncStatus = 'synced' | 'syncing' | 'offline' | 'error';

export type LocalTimerAction = 'pause' | 'resume' | 'breakStart' | 'breakEnd';

export interface LocalFocusSessionEvent {
  eventType: FocusEventType;
  occurredAt: string;
}

export interface LocalFocusSession {
  serverId: string | null;
  idempotencyKey: string;
  userSkillId: string;
  skillName: string;
  skillColorHex: string | null;
  mode: FocusMode;
  status: FocusSessionStatus;
  plannedDurationSeconds: number | null;
  startedAt: string;
  notes: string | null;
  events: LocalFocusSessionEvent[];
  syncStatus: LocalTimerSyncStatus;
  lastError?: string | null;
}

export interface LocalTimerStorage {
  load(): Promise<LocalFocusSession | null>;
  save(session: LocalFocusSession | null): Promise<void>;
}

export class MemoryLocalTimerStorage implements LocalTimerStorage {
  private current: LocalFocusSession | null = null;

  async load(): Promise<LocalFocusSession | null> {
    return this.current
      ? (JSON.parse(JSON.stringify(this.current)) as LocalFocusSession)
      : null;
  }

  async save(session: LocalFocusSession | null): Promise<void> {
    this.current = session
      ? (JSON.parse(JSON.stringify(session)) as LocalFocusSession)
      : null;
  }
}

export const GENERAL_FOCUS_SKILL_ID = 'general';
export const GENERAL_FOCUS_SKILL_NAME = 'General Focus';

export async function ensureGeneralFocusSkillId(client: TenKSoatClient): Promise<string> {
  const existingRes = await client.listUserSkills();
  const list = existingRes.data ?? [];
  const match = list.find((s) => {
    const label = (s.customName ?? s.displayName ?? s.skill?.name ?? '').trim().toLowerCase();
    return label === GENERAL_FOCUS_SKILL_NAME.toLowerCase();
  });
  if (match?.id) return match.id;

  const created = await client.createUserSkill({
    customName: GENERAL_FOCUS_SKILL_NAME,
    description: 'General focused work & Pomodoro sessions',
    targetHours: 10000,
    colorHex: '#4F9A66',
  });
  return created.data.id;
}

export interface StartLocalTimerParams {
  userSkillId?: string;
  skillName?: string;
  skillColorHex?: string | null;
  mode: FocusMode;
  plannedDurationSeconds?: number | null;
  notes?: string | null;
  idempotencyKey: string;
  startedAt?: string;
}

export type CompleteLocalTimerResult =
  | { status: 'completed'; sessionId: string; userSkillId: string }
  | { status: 'queued'; clientMutationId: string };

const ACTION_EVENT_MAP: Record<LocalTimerAction, { eventType: FocusEventType; status: FocusSessionStatus }> = {
  pause: { eventType: 'PAUSED', status: 'PAUSED' },
  resume: { eventType: 'RESUMED', status: 'ACTIVE' },
  breakStart: { eventType: 'BREAK_STARTED', status: 'PAUSED' },
  breakEnd: { eventType: 'BREAK_ENDED', status: 'ACTIVE' },
};

/**
 * Local-first Focus Timer engine shared by Web and Mobile.
 *
 * Every user interaction (start, pause, resume, break, discard) updates local state
 * synchronously in 0ms, persists to device storage, and mirrors authoritative timestamps
 * to the NestJS API asynchronously in strict FIFO order.
 */
export class LocalTimerController {
  private snapshot: LocalFocusSession | null = null;
  private readonly listeners = new Set<(session: LocalFocusSession | null) => void>();
  private syncChain: Promise<void> = Promise.resolve();
  private inFlightCount = 0;

  constructor(
    private readonly client: TenKSoatClient,
    private readonly storage: LocalTimerStorage,
    private readonly offlineQueue?: OfflineSyncQueue,
  ) {}

  getSnapshot(): LocalFocusSession | null {
    return this.snapshot;
  }

  subscribe(listener: (session: LocalFocusSession | null) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(next: LocalFocusSession | null): void {
    this.snapshot = next;
    for (const listener of this.listeners) {
      listener(next);
    }
    void this.storage.save(next);
  }

  private enqueueSync(task: () => Promise<void>): void {
    this.inFlightCount += 1;
    this.syncChain = this.syncChain
      .then(task)
      .catch(() => {
        // Individual sync handlers update syncStatus cleanly without breaking the FIFO chain.
      })
      .finally(() => {
        this.inFlightCount = Math.max(0, this.inFlightCount - 1);
      });
  }

  /** Resolves once all queued background API calls have settled (used by tests & logout). */
  async whenIdle(): Promise<void> {
    await this.syncChain;
  }

  async hydrate(): Promise<LocalFocusSession | null> {
    const stored = await this.storage.load();
    if (stored && !this.snapshot) {
      this.snapshot = stored;
      for (const listener of this.listeners) {
        listener(stored);
      }
    }
    return this.snapshot;
  }

  /**
   * Adopts an active session started on another device when no unsynced local session
   * is currently running. Never clobbers an active local session that is still syncing.
   */
  async hydrateFromServer(remote: ActiveSessionResponse | null): Promise<LocalFocusSession | null> {
    if (this.inFlightCount > 0) {
      return this.snapshot;
    }

    if (this.snapshot && !this.snapshot.serverId && this.snapshot.syncStatus !== 'synced') {
      return this.snapshot;
    }

    if (!remote) {
      if (this.snapshot && this.snapshot.serverId) {
        this.emit(null);
      }
      return this.snapshot;
    }

    if (this.snapshot?.serverId === remote.id && this.snapshot.syncStatus !== 'synced') {
      return this.snapshot;
    }

    const adopted: LocalFocusSession = {
      serverId: remote.id,
      idempotencyKey: remote.id,
      userSkillId: remote.userSkillId,
      skillName: remote.userSkill.customName ?? remote.userSkill.skill.name,
      skillColorHex: null,
      mode: remote.mode,
      status: remote.status,
      plannedDurationSeconds: remote.plannedDurationSeconds,
      startedAt: remote.startedAt,
      notes: remote.notes,
      events: remote.events.map((e) => ({
        eventType: e.eventType,
        occurredAt: e.occurredAt,
      })),
      syncStatus: 'synced',
      lastError: null,
    };

    this.emit(adopted);
    return adopted;
  }

  async start(params: StartLocalTimerParams): Promise<LocalFocusSession> {
    const startedAt = params.startedAt ?? new Date().toISOString();
    const resolvedInputSkillId = params.userSkillId?.trim() || GENERAL_FOCUS_SKILL_ID;
    const resolvedSkillName =
      params.skillName?.trim() ||
      (resolvedInputSkillId === GENERAL_FOCUS_SKILL_ID ? GENERAL_FOCUS_SKILL_NAME : 'Focus');
    const session: LocalFocusSession = {
      serverId: null,
      idempotencyKey: params.idempotencyKey,
      userSkillId: resolvedInputSkillId,
      skillName: resolvedSkillName,
      skillColorHex: params.skillColorHex ?? (resolvedInputSkillId === GENERAL_FOCUS_SKILL_ID ? '#4F9A66' : null),
      mode: params.mode,
      status: 'ACTIVE',
      plannedDurationSeconds: params.plannedDurationSeconds ?? null,
      startedAt,
      notes: params.notes?.trim() || null,
      events: [{ eventType: 'STARTED', occurredAt: startedAt }],
      syncStatus: 'syncing',
      lastError: null,
    };

    this.emit(session);

    const idemKey = session.idempotencyKey;
    this.enqueueSync(async () => {
      try {
        let realSkillId = session.userSkillId;
        if (realSkillId === GENERAL_FOCUS_SKILL_ID) {
          realSkillId = await ensureGeneralFocusSkillId(this.client);
          if (this.snapshot && this.snapshot.idempotencyKey === idemKey) {
            this.emit({
              ...this.snapshot,
              userSkillId: realSkillId,
            });
          }
        }
        const res = await this.client.startSession({
          userSkillId: realSkillId,
          mode: session.mode,
          plannedDurationSeconds: session.plannedDurationSeconds ?? undefined,
          idempotencyKey: session.idempotencyKey,
          startedAt: session.startedAt,
          notes: session.notes ?? undefined,
        });
        // Update serverId even if a rapid discard() already cleared snapshot
        this.lastStartedServerIds.set(idemKey, res.data.id);
        if (this.snapshot && this.snapshot.idempotencyKey === idemKey) {
          this.emit({
            ...this.snapshot,
            userSkillId: realSkillId,
            serverId: res.data.id,
            syncStatus: 'synced',
            lastError: null,
          });
        }
      } catch (err) {
        if (this.snapshot && this.snapshot.idempotencyKey === idemKey) {
          this.emit({
            ...this.snapshot,
            syncStatus: isNetworkError(err) ? 'offline' : 'error',
            lastError: err instanceof Error ? err.message : 'Background sync failed',
          });
        }
      }
    });

    return session;
  }

  private readonly lastStartedServerIds = new Map<string, string>();

  async transition(action: LocalTimerAction): Promise<LocalFocusSession | null> {
    if (!this.snapshot) return null;
    const occurredAt = new Date().toISOString();
    const meta = ACTION_EVENT_MAP[action];
    const idemKey = this.snapshot.idempotencyKey;

    const updated: LocalFocusSession = {
      ...this.snapshot,
      status: meta.status,
      events: [...this.snapshot.events, { eventType: meta.eventType, occurredAt }],
      syncStatus: 'syncing',
      lastError: null,
    };

    this.emit(updated);

    this.enqueueSync(async () => {
      const serverId =
        (this.snapshot?.idempotencyKey === idemKey ? this.snapshot.serverId : null) ??
        this.lastStartedServerIds.get(idemKey) ??
        null;
      if (!serverId) {
        if (this.snapshot && this.snapshot.idempotencyKey === idemKey) {
          this.emit({ ...this.snapshot, syncStatus: 'offline' });
        }
        return;
      }

      try {
        switch (action) {
          case 'pause':
            await this.client.pauseSession(serverId, { occurredAt });
            break;
          case 'resume':
            await this.client.resumeSession(serverId, { occurredAt });
            break;
          case 'breakStart':
            await this.client.startBreak(serverId, { occurredAt });
            break;
          case 'breakEnd':
            await this.client.endBreak(serverId, { occurredAt });
            break;
        }
        if (this.snapshot && this.snapshot.idempotencyKey === idemKey) {
          this.emit({ ...this.snapshot, syncStatus: 'synced', lastError: null });
        }
      } catch (err) {
        if (this.snapshot && this.snapshot.idempotencyKey === idemKey) {
          this.emit({
            ...this.snapshot,
            syncStatus: isNetworkError(err) ? 'offline' : 'error',
            lastError: err instanceof Error ? err.message : 'Background sync failed',
          });
        }
      }
    });

    return updated;
  }

  async discard(): Promise<void> {
    const current = this.snapshot;
    if (!current) return;
    const idemKey = current.idempotencyKey;
    const existingServerId = current.serverId;

    this.emit(null);

    this.enqueueSync(async () => {
      const serverId = existingServerId ?? this.lastStartedServerIds.get(idemKey) ?? null;
      this.lastStartedServerIds.delete(idemKey);
      if (!serverId) return;
      try {
        await this.client.discardSession(serverId);
      } catch {
        // Ignore network/404 errors on discard; local timer is already cleared.
      }
    });
  }

  async complete(options: { notes?: string } = {}): Promise<CompleteLocalTimerResult> {
    const current = this.snapshot;
    if (!current) {
      throw new Error('No active session to complete');
    }

    const now = new Date();
    const metrics = computeLiveSessionMetrics(
      {
        id: current.serverId ?? current.idempotencyKey,
        userSkillId: current.userSkillId,
        status: current.status,
        events: current.events,
      },
      now,
    );

    if (metrics.focusedSeconds < 60) {
      throw new Error(
        `Focused duration (${metrics.focusedSeconds}s) is below minimum 60s; discard instead`,
      );
    }

    // Flush pending start/transitions first so serverId & events are authoritative
    await this.whenIdle();

    const completedAt = now.toISOString();
    const notes = options.notes?.trim() || current.notes || undefined;
    const serverId =
      current.serverId ??
      this.snapshot?.serverId ??
      this.lastStartedServerIds.get(current.idempotencyKey) ??
      null;

    if (serverId) {
      try {
        const res = await this.client.completeSession(serverId, { completedAt, notes });
        this.lastStartedServerIds.delete(current.idempotencyKey);
        this.emit(null);
        return {
          status: 'completed',
          sessionId: res.data.session.id,
          userSkillId: res.data.session.userSkillId,
        };
      } catch (err) {
        if (!isNetworkError(err) || !this.offlineQueue) {
          throw err;
        }
      }
    }

    if (!this.offlineQueue) {
      throw new Error('Cannot save session while offline');
    }

    const manualKey = `${current.idempotencyKey}-manual`;
    await this.offlineQueue.enqueue({
      clientMutationId: manualKey,
      operation: 'MANUAL_SESSION_CREATE',
      clientTimestamp: completedAt,
      payload: {
        userSkillId: current.userSkillId,
        mode: current.mode,
        startedAt: current.startedAt,
        endedAt: completedAt,
        breakSeconds: metrics.breakSeconds,
        pausedSeconds: metrics.pausedSeconds,
        idempotencyKey: manualKey,
        notes,
      },
    });
    this.lastStartedServerIds.delete(current.idempotencyKey);
    this.emit(null);
    return { status: 'queued', clientMutationId: manualKey };
  }

  async clear(): Promise<void> {
    this.lastStartedServerIds.clear();
    this.emit(null);
  }
}
