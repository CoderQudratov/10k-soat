import fs from 'node:fs';
import path from 'node:path';
import type { AuthTokens, QueuedMutation } from '@10k-soat/api-client';
import type { SyncOperation } from '@10k-soat/contracts';
import initSqlJs, { type SqlDatabase } from 'sql.js';
import type { CachedEntry, SqliteDbStats } from '../shared/desktop-bridge.js';

export interface LocalSqliteStoreOptions {
  wasmPath?: string;
  encrypt?: (plain: string) => string;
  decrypt?: (raw: string) => string;
}

const SCHEMA_SQL = `
  CREATE TABLE IF NOT EXISTS kv_store (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS sync_queue (
    client_mutation_id TEXT PRIMARY KEY,
    operation TEXT NOT NULL,
    entity_id TEXT,
    client_timestamp TEXT NOT NULL,
    expected_version INTEGER,
    payload_json TEXT NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0,
    enqueued_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_sync_queue_enqueued_at
    ON sync_queue (enqueued_at ASC);

  CREATE TABLE IF NOT EXISTS cache_entities (
    namespace TEXT NOT NULL,
    entity_id TEXT NOT NULL,
    payload_json TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (namespace, entity_id)
  );

  CREATE INDEX IF NOT EXISTS idx_cache_entities_namespace
    ON cache_entities (namespace);
`;

const AUTH_TOKENS_KEY = 'auth_tokens';

/**
 * Pure WASM SQLite store (sql.js) persisted atomically to disk.
 * Works identically on Linux x64, Windows x64, and Node 20 CI with zero native ABI rebuilds.
 */
export class LocalSqliteStore {
  private readonly dbPath: string;
  private readonly db: SqlDatabase;
  private readonly encrypt: (plain: string) => string;
  private readonly decrypt: (raw: string) => string;
  private closed = false;

  private constructor(
    dbPath: string,
    db: SqlDatabase,
    encrypt: (plain: string) => string,
    decrypt: (raw: string) => string,
  ) {
    this.dbPath = dbPath;
    this.db = db;
    this.encrypt = encrypt;
    this.decrypt = decrypt;
  }

  static async open(dbPath: string, options: LocalSqliteStoreOptions = {}): Promise<LocalSqliteStore> {
    const wasmBinary =
      options.wasmPath && fs.existsSync(options.wasmPath)
        ? fs.readFileSync(options.wasmPath)
        : undefined;

    const SQL = await initSqlJs(
      wasmBinary
        ? { wasmBinary: wasmBinary.buffer.slice(wasmBinary.byteOffset, wasmBinary.byteOffset + wasmBinary.byteLength) }
        : undefined,
    );

    fs.mkdirSync(path.dirname(dbPath), { recursive: true });

    let db: SqlDatabase;
    if (fs.existsSync(dbPath)) {
      try {
        const fileBytes = fs.readFileSync(dbPath);
        db = new SQL.Database(fileBytes);
      } catch (err) {
        console.warn('[LocalSqliteStore] Failed to load existing DB file, recreating:', err);
        db = new SQL.Database();
      }
    } else {
      db = new SQL.Database();
    }

    db.run(SCHEMA_SQL);

    const store = new LocalSqliteStore(
      dbPath,
      db,
      options.encrypt ?? ((plain) => plain),
      options.decrypt ?? ((raw) => raw),
    );
    store.flush();
    return store;
  }

  private assertOpen(): void {
    if (this.closed) {
      throw new Error('LocalSqliteStore is closed');
    }
  }

  getKv(key: string): string | null {
    this.assertOpen();
    const stmt = this.db.prepare('SELECT value FROM kv_store WHERE key = ? LIMIT 1');
    try {
      stmt.bind([key]);
      if (!stmt.step()) return null;
      const row = stmt.getAsObject();
      return typeof row.value === 'string' ? row.value : null;
    } finally {
      stmt.free();
    }
  }

  setKv(key: string, value: string): void {
    this.assertOpen();
    const now = new Date().toISOString();
    this.db.run(
      `INSERT INTO kv_store (key, value, updated_at)
       VALUES (?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
      [key, value, now],
    );
    this.flush();
  }

  deleteKv(key: string): void {
    this.assertOpen();
    this.db.run('DELETE FROM kv_store WHERE key = ?', [key]);
    this.flush();
  }

  getTokens(): AuthTokens | null {
    const raw = this.getKv(AUTH_TOKENS_KEY);
    if (!raw) return null;
    try {
      const json = this.decrypt(raw);
      const parsed = JSON.parse(json) as Partial<AuthTokens>;
      if (typeof parsed.accessToken === 'string' && typeof parsed.refreshToken === 'string') {
        return { accessToken: parsed.accessToken, refreshToken: parsed.refreshToken };
      }
      return null;
    } catch {
      return null;
    }
  }

  setTokens(tokens: AuthTokens): void {
    const encoded = this.encrypt(JSON.stringify(tokens));
    this.setKv(AUTH_TOKENS_KEY, encoded);
  }

  clearTokens(): void {
    this.deleteKv(AUTH_TOKENS_KEY);
  }

  loadSyncQueue(): QueuedMutation[] {
    this.assertOpen();
    const stmt = this.db.prepare(
      `SELECT client_mutation_id, operation, entity_id, client_timestamp, expected_version,
              payload_json, attempts, enqueued_at
       FROM sync_queue
       ORDER BY enqueued_at ASC, rowid ASC`,
    );
    const items: QueuedMutation[] = [];
    try {
      while (stmt.step()) {
        const row = stmt.getAsObject();
        const payloadRaw = typeof row.payload_json === 'string' ? row.payload_json : '{}';
        let payload: Record<string, unknown> = {};
        try {
          payload = JSON.parse(payloadRaw) as Record<string, unknown>;
        } catch {
          payload = {};
        }

        const item: QueuedMutation = {
          clientMutationId: String(row.client_mutation_id),
          operation: String(row.operation) as SyncOperation,
          clientTimestamp: String(row.client_timestamp),
          payload,
          attempts: typeof row.attempts === 'number' ? row.attempts : 0,
          enqueuedAt: String(row.enqueued_at),
        };
        if (typeof row.entity_id === 'string') {
          item.entityId = row.entity_id;
        }
        if (typeof row.expected_version === 'number') {
          item.expectedVersion = row.expected_version;
        }
        items.push(item);
      }
    } finally {
      stmt.free();
    }
    return items;
  }

  replaceSyncQueue(items: QueuedMutation[]): void {
    this.assertOpen();
    this.db.run('BEGIN TRANSACTION');
    try {
      this.db.run('DELETE FROM sync_queue');
      for (const item of items) {
        this.db.run(
          `INSERT INTO sync_queue (
             client_mutation_id, operation, entity_id, client_timestamp,
             expected_version, payload_json, attempts, enqueued_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            item.clientMutationId,
            item.operation,
            item.entityId ?? null,
            item.clientTimestamp,
            item.expectedVersion ?? null,
            JSON.stringify(item.payload ?? {}),
            item.attempts ?? 0,
            item.enqueuedAt ?? new Date().toISOString(),
          ],
        );
      }
      this.db.run('COMMIT');
    } catch (err) {
      this.db.run('ROLLBACK');
      throw err;
    }
    this.flush();
  }

  getCache<T = unknown>(namespace: string, entityId = 'default'): CachedEntry<T> | null {
    this.assertOpen();
    const stmt = this.db.prepare(
      'SELECT payload_json, updated_at FROM cache_entities WHERE namespace = ? AND entity_id = ? LIMIT 1',
    );
    try {
      stmt.bind([namespace, entityId]);
      if (!stmt.step()) return null;
      const row = stmt.getAsObject();
      if (typeof row.payload_json !== 'string' || typeof row.updated_at !== 'string') {
        return null;
      }
      return {
        data: JSON.parse(row.payload_json) as T,
        updatedAt: row.updated_at,
      };
    } catch {
      return null;
    } finally {
      stmt.free();
    }
  }

  setCache(namespace: string, entityId: string, data: unknown): void {
    this.assertOpen();
    const now = new Date().toISOString();
    this.db.run(
      `INSERT INTO cache_entities (namespace, entity_id, payload_json, updated_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(namespace, entity_id)
       DO UPDATE SET payload_json = excluded.payload_json, updated_at = excluded.updated_at`,
      [namespace, entityId, JSON.stringify(data), now],
    );
    this.flush();
  }

  clearCache(): void {
    this.assertOpen();
    this.db.run('DELETE FROM cache_entities');
    this.flush();
  }

  clearUserData(): void {
    this.assertOpen();
    this.db.run('BEGIN TRANSACTION');
    try {
      this.db.run(
        `DELETE FROM kv_store WHERE key IN (?, ?, ?, ?)`,
        [AUTH_TOKENS_KEY, 'active_timer', 'last_sync_at', 'last_sync_cursor'],
      );
      this.db.run('DELETE FROM sync_queue');
      this.db.run('DELETE FROM cache_entities');
      this.db.run('COMMIT');
    } catch (err) {
      this.db.run('ROLLBACK');
      throw err;
    }
    this.flush();
  }

  private countTable(table: 'kv_store' | 'sync_queue' | 'cache_entities'): number {
    const res = this.db.exec(`SELECT COUNT(*) AS cnt FROM ${table}`);
    const val = res[0]?.values[0]?.[0];
    return typeof val === 'number' ? val : 0;
  }

  getStats(): SqliteDbStats {
    this.assertOpen();
    const kvCount = this.countTable('kv_store');
    const syncQueueCount = this.countTable('sync_queue');
    const cacheCount = this.countTable('cache_entities');
    let fileSizeBytes = 0;
    try {
      fileSizeBytes = fs.statSync(this.dbPath).size;
    } catch {
      fileSizeBytes = 0;
    }
    return {
      dbPath: this.dbPath,
      fileSizeBytes,
      kvCount,
      syncQueueCount,
      cacheCount,
      tables: {
        kv_store: kvCount,
        sync_queue: syncQueueCount,
        cache_entities: cacheCount,
      },
    };
  }

  flush(): void {
    if (this.closed) return;
    const data = this.db.export();
    fs.mkdirSync(path.dirname(this.dbPath), { recursive: true });
    const tmpPath = `${this.dbPath}.tmp`;
    fs.writeFileSync(tmpPath, Buffer.from(data));
    fs.renameSync(tmpPath, this.dbPath);
  }

  close(): void {
    if (this.closed) return;
    this.flush();
    this.db.close();
    this.closed = true;
  }
}
