import type { SyncMutationItem, SyncMutationReceipt } from '@10k-soat/contracts';
import type { OfflineSyncQueue } from './sync-queue.js';

/**
 * Thrown when the HTTP request never reached the API (offline, DNS failure,
 * connection refused). HTTP error responses are surfaced as ApiClientError instead.
 */
export class NetworkError extends Error {
  constructor(message = 'Network request failed', options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'NetworkError';
  }
}

export function isNetworkError(err: unknown): boolean {
  return err instanceof NetworkError || (err instanceof Error && err.name === 'NetworkError');
}

export type OfflineSubmitResult<T> =
  | { status: 'sent'; result: T }
  | { status: 'queued'; clientMutationId: string };

/**
 * Shared Web + Mobile write path for operations the sync API supports offline.
 * Sends immediately when online; queues for `/sync/push` when offline or when the
 * request fails at the transport layer. Validation/conflict errors are rethrown so
 * the UI can show them instead of silently queueing invalid data.
 */
export async function submitWithOfflineFallback<T>(options: {
  isOnline: boolean;
  send: () => Promise<T>;
  queue: OfflineSyncQueue;
  mutation: SyncMutationItem;
}): Promise<OfflineSubmitResult<T>> {
  const { isOnline, send, queue, mutation } = options;
  if (isOnline) {
    try {
      return { status: 'sent', result: await send() };
    } catch (err) {
      if (!isNetworkError(err)) throw err;
    }
  }
  await queue.enqueue(mutation);
  return { status: 'queued', clientMutationId: mutation.clientMutationId };
}

export async function syncPendingMutations(
  queue: OfflineSyncQueue,
  resolveDeviceId: () => Promise<string>,
): Promise<{ pushed: number; remaining: number; receipts: SyncMutationReceipt[] }> {
  if ((await queue.pendingCount()) === 0) {
    return { pushed: 0, remaining: 0, receipts: [] };
  }
  const deviceId = await resolveDeviceId();
  const { receipts, remaining } = await queue.flush(deviceId);
  return { pushed: receipts.length, remaining, receipts };
}
