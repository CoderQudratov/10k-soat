import {
  isNetworkError,
  type AuthTokens,
  type LocalFocusSession,
  type LocalTimerStorage,
  type QueuedMutation,
  type QueueStorage,
  type TokenStorage,
} from '@10k-soat/api-client';
import {
  DEFAULT_DESKTOP_API_URL,
  type CachedEntry,
  type DesktopAppInfo,
  type DesktopBridgeApi,
  type SqliteDbStats,
  type TrayAction,
} from '../../../shared/desktop-bridge.js';

const LS_PREFIX = 'tenk_desktop_';

function safeLsGet(key: string): string | null {
  try {
    return window.localStorage.getItem(LS_PREFIX + key);
  } catch {
    return null;
  }
}

function safeLsSet(key: string, value: string): void {
  try {
    window.localStorage.setItem(LS_PREFIX + key, value);
  } catch {
    // ignore storage quota errors
  }
}

function safeLsDel(key: string): void {
  try {
    window.localStorage.removeItem(LS_PREFIX + key);
  } catch {
    // ignore
  }
}

function createBrowserFallbackBridge(): DesktopBridgeApi {
  return {
    async getInfo(): Promise<DesktopAppInfo> {
      return {
        platform: navigator.platform || 'browser',
        arch: 'web',
        appVersion: '1.0.0',
        electronVersion: 'browser-preview',
        dbPath: 'localStorage (browser preview)',
        defaultApiUrl: DEFAULT_DESKTOP_API_URL,
        encryptionAvailable: false,
      };
    },
    async kvGet(key) {
      return safeLsGet(`kv_${key}`);
    },
    async kvSet(key, value) {
      safeLsSet(`kv_${key}`, value);
    },
    async kvDelete(key) {
      safeLsDel(`kv_${key}`);
    },
    async tokensGet() {
      const raw = safeLsGet('tokens');
      if (!raw) return null;
      try {
        return JSON.parse(raw) as AuthTokens;
      } catch {
        return null;
      }
    },
    async tokensSet(tokens) {
      safeLsSet('tokens', JSON.stringify(tokens));
    },
    async tokensClear() {
      safeLsDel('tokens');
    },
    async syncQueueLoad() {
      const raw = safeLsGet('sync_queue');
      if (!raw) return [];
      try {
        return JSON.parse(raw) as QueuedMutation[];
      } catch {
        return [];
      }
    },
    async syncQueueSave(items) {
      safeLsSet('sync_queue', JSON.stringify(items));
    },
    async cacheGet<T>(namespace: string, entityId = 'default'): Promise<CachedEntry<T> | null> {
      const raw = safeLsGet(`cache_${namespace}_${entityId}`);
      if (!raw) return null;
      try {
        return JSON.parse(raw) as CachedEntry<T>;
      } catch {
        return null;
      }
    },
    async cacheSet(namespace, entityId, data) {
      const entry: CachedEntry = { data, updatedAt: new Date().toISOString() };
      safeLsSet(`cache_${namespace}_${entityId}`, JSON.stringify(entry));
    },
    async cacheClear() {
      try {
        const toRemove: string[] = [];
        for (let i = 0; i < window.localStorage.length; i++) {
          const k = window.localStorage.key(i);
          if (k && k.startsWith(`${LS_PREFIX}cache_`)) toRemove.push(k);
        }
        toRemove.forEach((k) => window.localStorage.removeItem(k));
      } catch {
        // ignore
      }
    },
    async clearUserData() {
      safeLsDel('tokens');
      safeLsDel('kv_active_timer');
      safeLsDel('kv_last_sync_at');
      safeLsDel('kv_last_sync_cursor');
      safeLsDel('sync_queue');
      await this.cacheClear();
    },
    async dbStats(): Promise<SqliteDbStats> {
      let cacheCount = 0;
      let kvCount = 0;
      try {
        for (let i = 0; i < window.localStorage.length; i++) {
          const k = window.localStorage.key(i);
          if (k?.startsWith(`${LS_PREFIX}cache_`)) cacheCount++;
          if (k?.startsWith(`${LS_PREFIX}kv_`)) kvCount++;
        }
      } catch {
        // ignore
      }
      const q = await this.syncQueueLoad();
      return {
        dbPath: 'localStorage (browser preview)',
        fileSizeBytes: 0,
        kvCount,
        syncQueueCount: q.length,
        cacheCount,
        tables: {
          kv_store: kvCount,
          sync_queue: q.length,
          cache_entities: cacheCount,
        },
      };
    },
    async showNotification(payload) {
      if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
        new Notification(payload.title, { body: payload.body });
      }
    },
    async updateTrayStatus() {
      // no-op in browser preview
    },
    onTrayAction(_handler: (action: TrayAction) => void) {
      return () => undefined;
    },
    async openExternal(url) {
      window.open(url, '_blank', 'noopener,noreferrer');
    },
  };
}

let cachedBridge: DesktopBridgeApi | null = null;

export function getDesktopBridge(): DesktopBridgeApi {
  if (cachedBridge) return cachedBridge;
  if (typeof window !== 'undefined' && window.tenkDesktop) {
    cachedBridge = window.tenkDesktop;
    return cachedBridge;
  }
  cachedBridge = createBrowserFallbackBridge();
  return cachedBridge;
}

export function isNativeElectron(): boolean {
  return typeof window !== 'undefined' && Boolean(window.tenkDesktop);
}

export class SqliteTokenStorage implements TokenStorage {
  async getTokens(): Promise<AuthTokens | null> {
    return getDesktopBridge().tokensGet();
  }
  async setTokens(tokens: AuthTokens): Promise<void> {
    await getDesktopBridge().tokensSet(tokens);
  }
  async clearTokens(): Promise<void> {
    await getDesktopBridge().tokensClear();
  }
}

export class SqliteQueueStorage implements QueueStorage {
  async load(): Promise<QueuedMutation[]> {
    return getDesktopBridge().syncQueueLoad();
  }
  async save(items: QueuedMutation[]): Promise<void> {
    await getDesktopBridge().syncQueueSave(items);
  }
}

const ACTIVE_TIMER_KV_KEY = 'active_timer';

export class SqliteLocalTimerStorage implements LocalTimerStorage {
  async load(): Promise<LocalFocusSession | null> {
    const raw = await getDesktopBridge().kvGet(ACTIVE_TIMER_KV_KEY);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as LocalFocusSession;
    } catch {
      return null;
    }
  }
  async save(session: LocalFocusSession | null): Promise<void> {
    if (!session) {
      await getDesktopBridge().kvDelete(ACTIVE_TIMER_KV_KEY);
    } else {
      await getDesktopBridge().kvSet(ACTIVE_TIMER_KV_KEY, JSON.stringify(session));
    }
  }
}

export async function getInitialApiBaseUrl(): Promise<string> {
  const saved = await getDesktopBridge().kvGet('api_base_url');
  if (saved && saved.trim()) return saved.trim().replace(/\/+$/, '');
  const envUrl = import.meta.env.VITE_API_URL as string | undefined;
  if (envUrl && envUrl.trim()) return envUrl.trim().replace(/\/+$/, '');
  return DEFAULT_DESKTOP_API_URL;
}

export async function getOrCreateDeviceId(): Promise<string> {
  const bridge = getDesktopBridge();
  const existing = await bridge.kvGet('device_id');
  if (existing && existing.trim()) return existing;
  const generated =
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? `desktop-${crypto.randomUUID()}`
      : `desktop-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  await bridge.kvSet('device_id', generated);
  return generated;
}

export function generateUuid(): string {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `mut-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Offline-first read-through SQLite cache wrapper for TanStack Query.
 * Attempts network fetch, updates SQLite cache on success, and transparently
 * returns cached SQLite data when offline or when a network error occurs.
 */
export function createOfflineQueryFn<T>(
  namespace: string,
  entityId: string,
  fetcher: () => Promise<T>,
): () => Promise<T> {
  return async () => {
    const bridge = getDesktopBridge();
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      const cached = await bridge.cacheGet<T>(namespace, entityId);
      if (cached) return cached.data;
    }

    try {
      const data = await fetcher();
      void bridge.cacheSet(namespace, entityId, data);
      return data;
    } catch (err) {
      if (isNetworkError(err)) {
        const cached = await bridge.cacheGet<T>(namespace, entityId);
        if (cached) return cached.data;
      }
      throw err;
    }
  };
}

export function getPlatformLabel(info: DesktopAppInfo | null): string {
  const p = info?.platform ?? (typeof navigator !== 'undefined' ? navigator.platform : 'linux');
  if (/win/i.test(p)) return 'Windows';
  if (/darwin|mac/i.test(p)) return 'macOS';
  if (/linux/i.test(p)) return 'Linux';
  return 'Desktop';
}

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function cn(...classes: Array<string | false | null | undefined>): string {
  return classes.filter(Boolean).join(' ');
}
