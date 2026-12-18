import { describe, expect, it, vi } from 'vitest';
import { MemoryTokenStorage, TenKSoatClient } from './client.js';
import { MemoryQueueStorage, OfflineSyncQueue } from './sync-queue.js';
import { computeLiveSessionMetrics } from './timer-engine.js';

describe('@10k-soat/api-client', () => {
  it('coalesces concurrent 401 token refreshes with a single-flight mutex', async () => {
    const storage = new MemoryTokenStorage();
    await storage.setTokens({ accessToken: 'old-access', refreshToken: 'old-refresh' });

    let refreshCalls = 0;
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/auth/refresh')) {
        refreshCalls += 1;
        return new Response(
          JSON.stringify({
            data: { tokens: { accessToken: 'new-access', refreshToken: 'new-refresh' } },
          }),
          { status: 200 },
        );
      }
      const authHeader = new Headers(init?.headers).get('Authorization');
      if (authHeader === 'Bearer old-access') {
        return new Response(
          JSON.stringify({
            error: { code: 'UNAUTHORIZED', message: 'Expired', statusCode: 401, timestamp: '' },
          }),
          { status: 401 },
        );
      }
      return new Response(JSON.stringify({ data: { ok: true } }), { status: 200 });
    });

    const client = new TenKSoatClient({
      baseUrl: 'http://localhost:3001/api/v1',
      tokenStorage: storage,
      fetchImpl: fetchMock as unknown as typeof fetch,
    });

    const [r1, r2] = await Promise.all([client.getMe(), client.getMe()]);
    expect(r1.data).toEqual({ ok: true });
    expect(r2.data).toEqual({ ok: true });
    expect(refreshCalls).toBe(1);
    expect(await storage.getTokens()).toEqual({
      accessToken: 'new-access',
      refreshToken: 'new-refresh',
    });
  });

  it('buffers offline mutations idempotently and clears settled items on flush', async () => {
    const tokenStorage = new MemoryTokenStorage();
    await tokenStorage.setTokens({ accessToken: 'a', refreshToken: 'r' });

    const fetchMock = vi.fn(async () => {
      return new Response(
        JSON.stringify({
          data: {
            receipts: [{ clientMutationId: 'mut-1', status: 'APPLIED', serverEntityId: 'srv-1' }],
          },
        }),
        { status: 200 },
      );
    });

    const client = new TenKSoatClient({
      baseUrl: 'http://localhost:3001/api/v1',
      tokenStorage,
      fetchImpl: fetchMock as unknown as typeof fetch,
    });
    const queue = new OfflineSyncQueue(client, new MemoryQueueStorage());

    await queue.enqueue({
      clientMutationId: 'mut-1',
      operation: 'JOURNAL_CREATE',
      clientTimestamp: '2026-12-18T12:00:00.000Z',
      payload: { title: 'Offline Practice' },
    });
    // Duplicate clientMutationId ignored locally
    await queue.enqueue({
      clientMutationId: 'mut-1',
      operation: 'JOURNAL_CREATE',
      clientTimestamp: '2026-12-18T12:00:00.000Z',
      payload: { title: 'Offline Practice' },
    });

    expect(await queue.pendingCount()).toBe(1);
    const result = await queue.flush('11111111-1111-1111-1111-111111111111');
    expect(result.remaining).toBe(0);
    expect(result.receipts[0]?.status).toBe('APPLIED');
  });

  it('computes live timer metrics from hydrated server events', () => {
    const metrics = computeLiveSessionMetrics(
      {
        id: 'sess-1',
        userSkillId: 'skill-1',
        status: 'ACTIVE',
        events: [
          { eventType: 'STARTED', occurredAt: '2026-12-18T10:00:00.000Z' },
          { eventType: 'BREAK_STARTED', occurredAt: '2026-12-18T10:25:00.000Z' },
          { eventType: 'BREAK_ENDED', occurredAt: '2026-12-18T10:30:00.000Z' },
        ],
      },
      new Date('2026-12-18T10:40:00.000Z'),
    );

    expect(metrics.focusedSeconds).toBe(2100);
    expect(metrics.breakSeconds).toBe(300);
  });
});
