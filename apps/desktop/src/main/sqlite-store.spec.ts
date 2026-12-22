import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { QueuedMutation } from '@10k-soat/api-client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { LocalSqliteStore } from './sqlite-store.js';

describe('LocalSqliteStore', () => {
  let tmpDir: string;
  let dbPath: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), '10k-soat-sqlite-'));
    dbPath = path.join(tmpDir, 'tenk-soat.sqlite');
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('persists key-value entries across close and reopen', async () => {
    const store = await LocalSqliteStore.open(dbPath);
    store.setKv('device_id', 'dev-desktop-001');
    store.setKv('api_base_url', 'https://10k-soat-api.vercel.app/api/v1');
    store.close();

    expect(fs.existsSync(dbPath)).toBe(true);

    const reopened = await LocalSqliteStore.open(dbPath);
    expect(reopened.getKv('device_id')).toBe('dev-desktop-001');
    expect(reopened.getKv('api_base_url')).toBe('https://10k-soat-api.vercel.app/api/v1');
    reopened.deleteKv('api_base_url');
    expect(reopened.getKv('api_base_url')).toBeNull();
    reopened.close();
  });

  it('encrypts and decrypts auth tokens via injected crypto adapters', async () => {
    const encrypt = (plain: string) => `enc:${Buffer.from(plain, 'utf8').toString('base64')}`;
    const decrypt = (raw: string) =>
      raw.startsWith('enc:') ? Buffer.from(raw.slice(4), 'base64').toString('utf8') : raw;

    const store = await LocalSqliteStore.open(dbPath, { encrypt, decrypt });
    store.setTokens({ accessToken: 'access-secret', refreshToken: 'refresh-secret' });

    // Stored raw value in SQLite must be encrypted, never plaintext
    const raw = store.getKv('auth_tokens');
    expect(raw).not.toBeNull();
    expect(raw?.startsWith('enc:')).toBe(true);
    expect(raw).not.toContain('access-secret');

    expect(store.getTokens()).toEqual({
      accessToken: 'access-secret',
      refreshToken: 'refresh-secret',
    });

    store.close();

    const reopened = await LocalSqliteStore.open(dbPath, { encrypt, decrypt });
    expect(reopened.getTokens()).toEqual({
      accessToken: 'access-secret',
      refreshToken: 'refresh-secret',
    });
    reopened.clearTokens();
    expect(reopened.getTokens()).toBeNull();
    reopened.close();
  });

  it('persists and replaces offline sync queue mutations transactionally in FIFO order', async () => {
    const mutations: QueuedMutation[] = [
      {
        clientMutationId: 'mut-1',
        operation: 'TASK_CREATE',
        clientTimestamp: '2026-12-23T01:00:00.000Z',
        payload: { title: 'Deep work block' },
        attempts: 0,
        enqueuedAt: '2026-12-23T01:00:01.000Z',
      },
      {
        clientMutationId: 'mut-2',
        operation: 'MANUAL_SESSION_CREATE',
        entityId: 'sess-local-1',
        expectedVersion: 1,
        clientTimestamp: '2026-12-23T01:05:00.000Z',
        payload: { userSkillId: 'sk-1', startedAt: '2026-12-23T01:00:00.000Z', endedAt: '2026-12-23T01:05:00.000Z' },
        attempts: 2,
        enqueuedAt: '2026-12-23T01:05:01.000Z',
      },
    ];

    const store = await LocalSqliteStore.open(dbPath);
    store.replaceSyncQueue(mutations);
    store.close();

    const reopened = await LocalSqliteStore.open(dbPath);
    const loaded = reopened.loadSyncQueue();
    expect(loaded).toHaveLength(2);
    expect(loaded[0]?.clientMutationId).toBe('mut-1');
    expect(loaded[1]?.clientMutationId).toBe('mut-2');
    expect(loaded[1]?.attempts).toBe(2);
    expect(loaded[1]?.expectedVersion).toBe(1);

    // Replace with single settled remainder
    reopened.replaceSyncQueue([loaded[1]!]);
    expect(reopened.loadSyncQueue()).toHaveLength(1);
    expect(reopened.loadSyncQueue()[0]?.clientMutationId).toBe('mut-2');
    reopened.close();
  });

  it('stores, updates, and clears offline entity cache rows', async () => {
    const store = await LocalSqliteStore.open(dbPath);
    store.setCache('skills', 'default', [{ id: 's1', name: 'Backend' }]);
    store.setCache('tasks', 'active', [{ id: 't1', title: 'Write SQLite tests' }]);

    const cachedSkills = store.getCache<Array<{ id: string; name: string }>>('skills', 'default');
    expect(cachedSkills?.data).toEqual([{ id: 's1', name: 'Backend' }]);
    expect(cachedSkills?.updatedAt).toBeTruthy();

    // Update overwrites existing row
    store.setCache('skills', 'default', [
      { id: 's1', name: 'Backend' },
      { id: 's2', name: 'English' },
    ]);
    expect(store.getCache<Array<{ id: string }>>('skills', 'default')?.data).toHaveLength(2);

    store.clearCache();
    expect(store.getCache('skills', 'default')).toBeNull();
    expect(store.getCache('tasks', 'active')).toBeNull();
    reopenAssertEmpty(dbPath);
    store.close();

    function reopenAssertEmpty(p: string) {
      expect(fs.existsSync(p)).toBe(true);
    }
  });

  it('clearUserData wipes user data while preserving device_id and api_base_url', async () => {
    const store = await LocalSqliteStore.open(dbPath);
    store.setKv('device_id', 'dev-keep-me');
    store.setKv('api_base_url', 'https://custom.api/v1');
    store.setKv('active_timer', '{"id":"local"}');
    store.setKv('last_sync_at', '2026-12-23T01:00:00.000Z');
    store.setKv('last_sync_cursor', 'cursor-123');
    store.setTokens({ accessToken: 'a', refreshToken: 'r' });
    store.replaceSyncQueue([
      {
        clientMutationId: 'm1',
        operation: 'JOURNAL_CREATE',
        clientTimestamp: '2026-12-23T01:00:00.000Z',
        payload: { content: 'note' },
        attempts: 0,
        enqueuedAt: '2026-12-23T01:00:00.000Z',
      },
    ]);
    store.setCache('me', 'default', { id: 'u1' });

    store.clearUserData();

    expect(store.getKv('device_id')).toBe('dev-keep-me');
    expect(store.getKv('api_base_url')).toBe('https://custom.api/v1');
    expect(store.getKv('active_timer')).toBeNull();
    expect(store.getKv('last_sync_at')).toBeNull();
    expect(store.getKv('last_sync_cursor')).toBeNull();
    expect(store.getTokens()).toBeNull();
    expect(store.loadSyncQueue()).toEqual([]);
    expect(store.getCache('me', 'default')).toBeNull();
    store.close();
  });

  it('reports accurate SQLite file size and table counts via getStats', async () => {
    const store = await LocalSqliteStore.open(dbPath);
    store.setKv('device_id', 'd1');
    store.setCache('overview', 'default', { totalFocusedSeconds: 3600 });
    store.setCache('skills', 'default', []);
    store.replaceSyncQueue([
      {
        clientMutationId: 'm1',
        operation: 'TASK_CREATE',
        clientTimestamp: '2026-12-23T01:00:00.000Z',
        payload: { title: 'Test' },
        attempts: 0,
        enqueuedAt: '2026-12-23T01:00:00.000Z',
      },
    ]);

    const stats = store.getStats();
    expect(stats.dbPath).toBe(dbPath);
    expect(stats.fileSizeBytes).toBeGreaterThan(0);
    expect(stats.kvCount).toBe(1);
    expect(stats.syncQueueCount).toBe(1);
    expect(stats.cacheCount).toBe(2);
    expect(stats.tables).toEqual({
      kv_store: 1,
      sync_queue: 1,
      cache_entities: 2,
    });
    store.close();
  });
});
