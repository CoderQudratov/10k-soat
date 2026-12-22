import type { AuthTokens, QueuedMutation } from '@10k-soat/api-client';

export interface DesktopAppInfo {
  platform: string;
  arch: string;
  appVersion: string;
  electronVersion: string;
  dbPath: string;
  defaultApiUrl: string;
  encryptionAvailable: boolean;
}

export interface SqliteDbStats {
  dbPath: string;
  fileSizeBytes: number;
  kvCount: number;
  syncQueueCount: number;
  cacheCount: number;
  tables: Record<string, number>;
}

export interface CachedEntry<T = unknown> {
  data: T;
  updatedAt: string;
}

export type TrayAction = 'open-focus' | 'start-spark' | 'sync-now';

export interface DesktopBridgeApi {
  getInfo(): Promise<DesktopAppInfo>;
  kvGet(key: string): Promise<string | null>;
  kvSet(key: string, value: string): Promise<void>;
  kvDelete(key: string): Promise<void>;
  tokensGet(): Promise<AuthTokens | null>;
  tokensSet(tokens: AuthTokens): Promise<void>;
  tokensClear(): Promise<void>;
  syncQueueLoad(): Promise<QueuedMutation[]>;
  syncQueueSave(items: QueuedMutation[]): Promise<void>;
  cacheGet<T = unknown>(namespace: string, entityId?: string): Promise<CachedEntry<T> | null>;
  cacheSet(namespace: string, entityId: string, data: unknown): Promise<void>;
  cacheClear(): Promise<void>;
  clearUserData(): Promise<void>;
  dbStats(): Promise<SqliteDbStats>;
  showNotification(payload: { title: string; body: string }): Promise<void>;
  updateTrayStatus(payload: { label: string; isRunning: boolean }): Promise<void>;
  onTrayAction(handler: (action: TrayAction) => void): () => void;
  openExternal(url: string): Promise<void>;
}

declare global {
  interface Window {
    tenkDesktop?: DesktopBridgeApi;
  }
}

export const DEFAULT_DESKTOP_API_URL = 'https://10k-soat-api.vercel.app/api/v1';
