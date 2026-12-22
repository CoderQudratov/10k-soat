'use client';

import {
  LocalTimerController,
  OfflineSyncQueue,
  TenKSoatClient,
  type AuthTokens,
  type LocalFocusSession,
  type LocalTimerStorage,
  type QueuedMutation,
  type QueueStorage,
  type TokenStorage,
} from '@10k-soat/api-client';

const TOKEN_STORAGE_KEY = '10ksoat_auth_tokens';
const SYNC_QUEUE_KEY = '10ksoat_sync_queue';
const DEVICE_ID_KEY = '10ksoat_device_id';
const ACTIVE_TIMER_KEY = '10ksoat_active_timer';

export class BrowserTokenStorage implements TokenStorage {
  async getTokens(): Promise<AuthTokens | null> {
    if (typeof window === 'undefined') return null;
    const raw = window.localStorage.getItem(TOKEN_STORAGE_KEY);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as AuthTokens;
    } catch {
      return null;
    }
  }

  async setTokens(tokens: AuthTokens): Promise<void> {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(TOKEN_STORAGE_KEY, JSON.stringify(tokens));
  }

  async clearTokens(): Promise<void> {
    if (typeof window === 'undefined') return;
    window.localStorage.removeItem(TOKEN_STORAGE_KEY);
  }
}

export class BrowserQueueStorage implements QueueStorage {
  async load(): Promise<QueuedMutation[]> {
    if (typeof window === 'undefined') return [];
    const raw = window.localStorage.getItem(SYNC_QUEUE_KEY);
    if (!raw) return [];
    try {
      return JSON.parse(raw) as QueuedMutation[];
    } catch {
      return [];
    }
  }

  async save(items: QueuedMutation[]): Promise<void> {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(SYNC_QUEUE_KEY, JSON.stringify(items));
  }
}

export class BrowserLocalTimerStorage implements LocalTimerStorage {
  async load(): Promise<LocalFocusSession | null> {
    if (typeof window === 'undefined') return null;
    const raw = window.localStorage.getItem(ACTIVE_TIMER_KEY);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as LocalFocusSession;
    } catch {
      return null;
    }
  }

  async save(session: LocalFocusSession | null): Promise<void> {
    if (typeof window === 'undefined') return;
    if (!session) {
      window.localStorage.removeItem(ACTIVE_TIMER_KEY);
      return;
    }
    window.localStorage.setItem(ACTIVE_TIMER_KEY, JSON.stringify(session));
  }
}

export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001/api/v1';

export const tokenStorage = new BrowserTokenStorage();
export const apiClient = new TenKSoatClient({
  baseUrl: API_BASE_URL,
  tokenStorage,
});
export const syncQueue = new OfflineSyncQueue(apiClient, new BrowserQueueStorage());
export const localTimer = new LocalTimerController(
  apiClient,
  new BrowserLocalTimerStorage(),
  syncQueue,
);

export function getOrCreateWebDeviceIdentifier(): string {
  if (typeof window === 'undefined') return 'web-ssr';
  const existing = window.localStorage.getItem(DEVICE_ID_KEY);
  if (existing) return existing;
  const generated = `web-${crypto.randomUUID()}`;
  window.localStorage.setItem(DEVICE_ID_KEY, generated);
  return generated;
}
