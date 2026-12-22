import type { SyncMutationItem, SyncMutationReceipt } from '@10k-soat/contracts';
import type { TenKSoatClient } from './client.js';
import { ensureGeneralFocusSkillId, GENERAL_FOCUS_SKILL_ID } from './local-timer.js';

export interface QueuedMutation extends SyncMutationItem {
  attempts: number;
  enqueuedAt: string;
}

export interface QueueStorage {
  load(): Promise<QueuedMutation[]>;
  save(items: QueuedMutation[]): Promise<void>;
}

export class MemoryQueueStorage implements QueueStorage {
  private items: QueuedMutation[] = [];

  async load(): Promise<QueuedMutation[]> {
    return [...this.items];
  }

  async save(items: QueuedMutation[]): Promise<void> {
    this.items = [...items];
  }
}

export class OfflineSyncQueue {
  constructor(
    private readonly client: TenKSoatClient,
    private readonly storage: QueueStorage,
  ) {}

  async enqueue(item: SyncMutationItem): Promise<void> {
    const queue = await this.storage.load();
    if (queue.some((q) => q.clientMutationId === item.clientMutationId)) {
      return;
    }
    queue.push({
      ...item,
      attempts: 0,
      enqueuedAt: new Date().toISOString(),
    });
    await this.storage.save(queue);
  }

  async pendingCount(): Promise<number> {
    const queue = await this.storage.load();
    return queue.length;
  }

  async listPending(): Promise<QueuedMutation[]> {
    return this.storage.load();
  }

  /** Drops all pending mutations (used on sign-out so data never leaks across accounts). */
  async clear(): Promise<void> {
    await this.storage.save([]);
  }

  async flush(deviceId: string): Promise<{
    receipts: SyncMutationReceipt[];
    remaining: number;
  }> {
    const queue = await this.storage.load();
    if (queue.length === 0) {
      return { receipts: [], remaining: 0 };
    }

    let batch = queue.slice(0, 50);
    const hasGeneralSkill = batch.some(
      (item) => item.payload && item.payload.userSkillId === GENERAL_FOCUS_SKILL_ID,
    );
    if (hasGeneralSkill) {
      const realSkillId = await ensureGeneralFocusSkillId(this.client);
      batch = batch.map((item) =>
        item.payload && item.payload.userSkillId === GENERAL_FOCUS_SKILL_ID
          ? { ...item, payload: { ...item.payload, userSkillId: realSkillId } }
          : item,
      );
      const patchedIds = new Map(batch.map((b) => [b.clientMutationId, b]));
      const updatedQueue = queue.map((q) => patchedIds.get(q.clientMutationId) ?? q);
      await this.storage.save(updatedQueue);
    }

    try {
      const response = await this.client.pushSync({
        deviceId,
        mutations: batch.map(({ attempts: _a, enqueuedAt: _e, ...rest }) => rest),
      });
      const receipts = response.data.receipts as SyncMutationReceipt[];
      const settledIds = new Set(
        receipts
          .filter(
            (r) =>
              r.status === 'APPLIED' ||
              r.status === 'DUPLICATE' ||
              r.status === 'CONFLICT' ||
              r.status === 'REJECTED',
          )
          .map((r) => r.clientMutationId),
      );
      const nextQueue = queue.filter((q) => !settledIds.has(q.clientMutationId));
      await this.storage.save(nextQueue);
      return { receipts, remaining: nextQueue.length };
    } catch (err) {
      const nextQueue = queue.map((q) =>
        batch.some((b) => b.clientMutationId === q.clientMutationId)
          ? { ...q, attempts: q.attempts + 1 }
          : q,
      );
      await this.storage.save(nextQueue);
      throw err;
    }
  }
}
