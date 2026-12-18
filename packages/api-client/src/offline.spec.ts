import { describe, expect, it, vi } from 'vitest';
import { ApiClientError, MemoryTokenStorage, TenKSoatClient } from './client.js';
import { MemoryQueueStorage, OfflineSyncQueue } from './sync-queue.js';
import {
  NetworkError,
  isNetworkError,
  submitWithOfflineFallback,
  syncPendingMutations,
} from './offline.js';

function makeClient(fetchImpl: typeof fetch) {
  return new TenKSoatClient({
    baseUrl: 'http://localhost:3001/api/v1',
    tokenStorage: new MemoryTokenStorage(),
    fetchImpl,
  });
}

const mutation = {
  clientMutationId: 'offline-mutation-1',
  operation: 'MANUAL_SESSION_CREATE' as const,
  clientTimestamp: '2026-12-18T10:00:00.000Z',
  payload: { userSkillId: 'skill-1' },
};

describe('offline support', () => {
  it('wraps fetch transport failures in NetworkError', async () => {
    const client = makeClient((async () => {
      throw new TypeError('Failed to fetch');
    }) as unknown as typeof fetch);

    const err = await client.getMe().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(NetworkError);
    expect(isNetworkError(err)).toBe(true);
  });

  it('does not treat HTTP errors as network errors', () => {
    expect(isNetworkError(new ApiClientError('Bad', 422, 'VALIDATION_ERROR'))).toBe(false);
    expect(isNetworkError(new Error('other'))).toBe(false);
  });

  it('sends directly when online and the request succeeds', async () => {
    const queue = new OfflineSyncQueue(makeClient(vi.fn() as never), new MemoryQueueStorage());
    const send = vi.fn(async () => 'ok');

    const res = await submitWithOfflineFallback({ isOnline: true, send, queue, mutation });

    expect(res).toEqual({ status: 'sent', result: 'ok' });
    expect(await queue.pendingCount()).toBe(0);
  });

  it('queues without calling the API when offline', async () => {
    const queue = new OfflineSyncQueue(makeClient(vi.fn() as never), new MemoryQueueStorage());
    const send = vi.fn(async () => 'ok');

    const res = await submitWithOfflineFallback({ isOnline: false, send, queue, mutation });

    expect(send).not.toHaveBeenCalled();
    expect(res).toEqual({ status: 'queued', clientMutationId: 'offline-mutation-1' });
    expect(await queue.pendingCount()).toBe(1);
  });

  it('queues when the request fails with a network error', async () => {
    const queue = new OfflineSyncQueue(makeClient(vi.fn() as never), new MemoryQueueStorage());
    const send = vi.fn(async () => {
      throw new NetworkError('offline');
    });

    const res = await submitWithOfflineFallback({ isOnline: true, send, queue, mutation });

    expect(res.status).toBe('queued');
    expect(await queue.pendingCount()).toBe(1);
  });

  it('rethrows validation errors instead of queueing them', async () => {
    const queue = new OfflineSyncQueue(makeClient(vi.fn() as never), new MemoryQueueStorage());
    const send = vi.fn(async () => {
      throw new ApiClientError('Overlap', 409, 'CONFLICT');
    });

    await expect(
      submitWithOfflineFallback({ isOnline: true, send, queue, mutation }),
    ).rejects.toBeInstanceOf(ApiClientError);
    expect(await queue.pendingCount()).toBe(0);
  });

  it('clears pending mutations on sign-out', async () => {
    const queue = new OfflineSyncQueue(makeClient(vi.fn() as never), new MemoryQueueStorage());
    await queue.enqueue(mutation);
    await queue.clear();
    expect(await queue.pendingCount()).toBe(0);
  });

  it('skips device registration when nothing is pending', async () => {
    const queue = new OfflineSyncQueue(makeClient(vi.fn() as never), new MemoryQueueStorage());
    const resolveDeviceId = vi.fn(async () => 'device-1');

    const res = await syncPendingMutations(queue, resolveDeviceId);

    expect(res).toEqual({ pushed: 0, remaining: 0, receipts: [] });
    expect(resolveDeviceId).not.toHaveBeenCalled();
  });

  it('flushes pending mutations through the sync push endpoint', async () => {
    const fetchMock = vi.fn(async () =>
      new Response(
        JSON.stringify({
          data: {
            receipts: [{ clientMutationId: 'offline-mutation-1', status: 'APPLIED' }],
          },
        }),
        { status: 200 },
      ),
    );
    const queue = new OfflineSyncQueue(
      makeClient(fetchMock as unknown as typeof fetch),
      new MemoryQueueStorage(),
    );
    await queue.enqueue(mutation);

    const res = await syncPendingMutations(queue, async () => 'device-1');

    expect(res.pushed).toBe(1);
    expect(res.remaining).toBe(0);
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain('/sync/push');
  });
});
