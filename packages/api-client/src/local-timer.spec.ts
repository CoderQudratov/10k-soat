import { describe, expect, it, vi } from 'vitest';
import type { ActiveSessionResponse } from './types.js';
import { MemoryTokenStorage, TenKSoatClient } from './client.js';
import { MemoryQueueStorage, OfflineSyncQueue } from './sync-queue.js';
import { NetworkError } from './offline.js';
import {
  GENERAL_FOCUS_SKILL_ID,
  LocalTimerController,
  MemoryLocalTimerStorage,
} from './local-timer.js';

function makeClient(fetchImpl: typeof fetch) {
  return new TenKSoatClient({
    baseUrl: 'http://localhost:3001/api/v1',
    tokenStorage: new MemoryTokenStorage(),
    fetchImpl,
  });
}

function deferred<T>() {
  let resolve!: (val: T) => void;
  let reject!: (err: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('LocalTimerController (local-first 0ms focus engine)', () => {
  it('starts locally in 0ms and attaches serverId once background start resolves', async () => {
    const startGate = deferred<Response>();
    const calls: string[] = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      calls.push(String(input));
      return startGate.promise;
    });

    const storage = new MemoryLocalTimerStorage();
    const timer = new LocalTimerController(makeClient(fetchMock as unknown as typeof fetch), storage);

    const startPromise = timer.start({
      userSkillId: 'skill-1',
      skillName: 'TypeScript',
      mode: 'POMODORO',
      plannedDurationSeconds: 1500,
      notes: 'Deep focus',
      idempotencyKey: 'idem-1',
    });

    // Synchronous local state BEFORE server responds!
    const immediate = timer.getSnapshot();
    expect(immediate).not.toBeNull();
    expect(immediate?.status).toBe('ACTIVE');
    expect(immediate?.syncStatus).toBe('syncing');
    expect(immediate?.serverId).toBeNull();
    expect(immediate?.events[0]?.eventType).toBe('STARTED');

    startGate.resolve(
      new Response(
        JSON.stringify({
          data: {
            id: 'srv-123',
            status: 'ACTIVE',
            startedAt: immediate?.startedAt,
          },
        }),
        { status: 201 },
      ),
    );
    await startPromise;
    await timer.whenIdle();

    expect(calls[0]).toContain('/focus-sessions/start');
    expect(timer.getSnapshot()?.serverId).toBe('srv-123');
    expect(timer.getSnapshot()?.syncStatus).toBe('synced');
  });

  it('queues rapid pause/resume/break transitions in strict FIFO order after start resolves', async () => {
    const order: string[] = [];
    const startGate = deferred<Response>();
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/focus-sessions/start')) {
        order.push('start');
        return startGate.promise;
      }
      const pathAfterId = url.split('/focus-sessions/srv-1/')[1] ?? url;
      order.push(pathAfterId);
      return new Response(JSON.stringify({ data: { id: 'srv-1' } }), { status: 200 });
    });

    const timer = new LocalTimerController(
      makeClient(fetchMock as unknown as typeof fetch),
      new MemoryLocalTimerStorage(),
    );

    await timer.start({
      userSkillId: 'skill-1',
      skillName: 'ML',
      mode: 'DEEP_WORK',
      plannedDurationSeconds: 3000,
      idempotencyKey: 'idem-2',
    });
    await timer.transition('pause');
    await timer.transition('resume');
    await timer.transition('breakStart');
    await timer.transition('breakEnd');

    // Local snapshot already reflects final state before network finishes
    expect(timer.getSnapshot()?.status).toBe('ACTIVE');
    expect(timer.getSnapshot()?.events.map((e) => e.eventType)).toEqual([
      'STARTED',
      'PAUSED',
      'RESUMED',
      'BREAK_STARTED',
      'BREAK_ENDED',
    ]);

    startGate.resolve(new Response(JSON.stringify({ data: { id: 'srv-1' } }), { status: 201 }));
    await timer.whenIdle();

    expect(order).toEqual(['start', 'pause', 'resume', 'break/start', 'break/end']);
  });

  it('discards locally in 0ms and sends server discard after in-flight start', async () => {
    const order: string[] = [];
    const startGate = deferred<Response>();
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/start')) {
        order.push('start');
        return startGate.promise;
      }
      if (url.endsWith('/discard')) {
        order.push('discard');
        return new Response(JSON.stringify({ data: { id: 'srv-d' } }), { status: 200 });
      }
      return new Response(JSON.stringify({ data: {} }), { status: 200 });
    });

    const timer = new LocalTimerController(
      makeClient(fetchMock as unknown as typeof fetch),
      new MemoryLocalTimerStorage(),
    );

    await timer.start({
      userSkillId: 'skill-1',
      skillName: 'ML',
      mode: 'CUSTOM',
      plannedDurationSeconds: 120,
      idempotencyKey: 'idem-d',
    });
    await timer.discard();

    expect(timer.getSnapshot()).toBeNull();

    startGate.resolve(new Response(JSON.stringify({ data: { id: 'srv-d' } }), { status: 201 }));
    await timer.whenIdle();

    expect(order).toEqual(['start', 'discard']);
  });

  it('rejects complete locally when focusedSeconds < 60 without calling the API', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ data: { id: 'srv-c' } }), { status: 201 }));
    const timer = new LocalTimerController(
      makeClient(fetchMock as unknown as typeof fetch),
      new MemoryLocalTimerStorage(),
    );

    await timer.start({
      userSkillId: 'skill-1',
      skillName: 'ML',
      mode: 'POMODORO',
      plannedDurationSeconds: 1500,
      idempotencyKey: 'idem-c',
      startedAt: new Date(Date.now() - 15_000).toISOString(),
    });
    await timer.whenIdle();
    const callsBefore = fetchMock.mock.calls.length;

    await expect(timer.complete()).rejects.toThrow(/60s/);
    expect(fetchMock.mock.calls.length).toBe(callsBefore);
  });

  it('falls back to OfflineSyncQueue MANUAL_SESSION_CREATE on NetworkError during complete', async () => {
    const fetchMock = vi.fn(async () => {
      throw new NetworkError('offline');
    });
    const client = makeClient(fetchMock as unknown as typeof fetch);
    const queue = new OfflineSyncQueue(client, new MemoryQueueStorage());
    const timer = new LocalTimerController(client, new MemoryLocalTimerStorage(), queue);

    await timer.start({
      userSkillId: '11111111-1111-4111-8111-111111111111',
      skillName: 'ML',
      mode: 'DEEP_WORK',
      plannedDurationSeconds: 3000,
      idempotencyKey: 'idem-off',
      startedAt: new Date(Date.now() - 120_000).toISOString(),
    });
    await timer.whenIdle();

    const res = await timer.complete({ notes: 'Saved offline' });
    expect(res.status).toBe('queued');
    expect(timer.getSnapshot()).toBeNull();
    expect(await queue.pendingCount()).toBe(1);
    const pending = await queue.listPending();
    expect(pending[0]?.operation).toBe('MANUAL_SESSION_CREATE');
  });

  it('adopts a cross-device active session only when no unsynced local session exists', async () => {
    const timer = new LocalTimerController(
      makeClient(vi.fn() as never),
      new MemoryLocalTimerStorage(),
    );

    const remote: ActiveSessionResponse = {
      id: 'srv-remote',
      userId: 'u1',
      userSkillId: 's1',
      deviceId: null,
      mode: 'POMODORO',
      status: 'ACTIVE',
      source: 'TIMER',
      plannedDurationSeconds: 1500,
      startedAt: '2026-12-23T01:00:00.000Z',
      endedAt: null,
      focusedSeconds: 0,
      pausedSeconds: 0,
      breakSeconds: 0,
      interruptionCount: 0,
      notes: 'From iPhone',
      createdAt: '2026-12-23T01:00:00.000Z',
      updatedAt: '2026-12-23T01:00:00.000Z',
      events: [
        {
          id: 'e1',
          focusSessionId: 'srv-remote',
          deviceId: null,
          eventType: 'STARTED',
          occurredAt: '2026-12-23T01:00:00.000Z',
        },
      ],
      userSkill: {
        id: 's1',
        customName: 'Rust',
        targetHours: 10000,
        skill: { name: 'Rust' },
      },
      liveMetrics: {
        focusedSeconds: 0,
        pausedSeconds: 0,
        breakSeconds: 0,
        interruptionCount: 0,
        currentPhase: 'FOCUSED',
      },
    };

    const adopted = await timer.hydrateFromServer(remote);
    expect(adopted?.serverId).toBe('srv-remote');
    expect(adopted?.skillName).toBe('Rust');
    expect(adopted?.syncStatus).toBe('synced');
  });

  it('starts immediately with General Focus when no skill is selected and auto-creates server skill on sync', async () => {
    const calls: Array<{ url: string; body?: string }> = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push({ url, body: typeof init?.body === 'string' ? init.body : undefined });
      if (url.endsWith('/skills') && (!init?.method || init.method === 'GET')) {
        return new Response(JSON.stringify({ data: [] }), { status: 200 });
      }
      if (url.endsWith('/skills') && init?.method === 'POST') {
        return new Response(
          JSON.stringify({ data: { id: 'srv-general-uuid', customName: 'General Focus' } }),
          { status: 201 },
        );
      }
      if (url.endsWith('/focus-sessions/start')) {
        return new Response(
          JSON.stringify({ data: { id: 'srv-sess-gen', status: 'ACTIVE' } }),
          { status: 201 },
        );
      }
      return new Response(JSON.stringify({ data: {} }), { status: 200 });
    });

    const timer = new LocalTimerController(
      makeClient(fetchMock as unknown as typeof fetch),
      new MemoryLocalTimerStorage(),
    );

    const startPromise = timer.start({
      mode: 'POMODORO',
      plannedDurationSeconds: 1500,
      idempotencyKey: 'idem-gen-1',
    });

    // Synchronous 0ms local start with General Focus!
    expect(timer.getSnapshot()?.userSkillId).toBe(GENERAL_FOCUS_SKILL_ID);
    expect(timer.getSnapshot()?.skillName).toBe('General Focus');
    expect(timer.getSnapshot()?.status).toBe('ACTIVE');

    await startPromise;
    await timer.whenIdle();

    expect(timer.getSnapshot()?.userSkillId).toBe('srv-general-uuid');
    expect(timer.getSnapshot()?.serverId).toBe('srv-sess-gen');
    expect(timer.getSnapshot()?.syncStatus).toBe('synced');
    const startCall = calls.find((c) => c.url.endsWith('/focus-sessions/start'));
    expect(startCall?.body).toContain('srv-general-uuid');
  });

  it('resolves queued general userSkillId before OfflineSyncQueue.flush calls pushSync', async () => {
    let pushedBody = '';
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/skills') && (!init?.method || init.method === 'GET')) {
        return new Response(
          JSON.stringify({
            data: [
              {
                id: 'existing-general-uuid',
                customName: 'General Focus',
                displayName: 'General Focus',
                status: 'ACTIVE',
              },
            ],
          }),
          { status: 200 },
        );
      }
      if (url.endsWith('/sync/push')) {
        pushedBody = typeof init?.body === 'string' ? init.body : '';
        return new Response(
          JSON.stringify({
            data: { receipts: [{ clientMutationId: 'mut-gen-1', status: 'APPLIED' }] },
          }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({ data: {} }), { status: 200 });
    });

    const client = makeClient(fetchMock as unknown as typeof fetch);
    const queue = new OfflineSyncQueue(client, new MemoryQueueStorage());
    await queue.enqueue({
      clientMutationId: 'mut-gen-1',
      operation: 'MANUAL_SESSION_CREATE',
      clientTimestamp: new Date().toISOString(),
      payload: {
        userSkillId: GENERAL_FOCUS_SKILL_ID,
        mode: 'CUSTOM',
        startedAt: new Date(Date.now() - 120_000).toISOString(),
        endedAt: new Date().toISOString(),
        breakSeconds: 0,
        pausedSeconds: 0,
        idempotencyKey: 'mut-gen-1',
      },
    });

    const res = await queue.flush('dev-1');
    expect(res.remaining).toBe(0);
    expect(pushedBody).toContain('existing-general-uuid');
    expect(pushedBody).not.toContain(`"${GENERAL_FOCUS_SKILL_ID}"`);
  });
});
