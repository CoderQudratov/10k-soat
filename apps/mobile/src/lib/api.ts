import { OfflineSyncQueue, TenKSoatClient } from '@10k-soat/api-client';
import { MobileQueueStorage } from './sync-storage';
import { MobileSecureTokenStorage } from './token-storage';

export const MOBILE_API_BASE_URL =
  process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:3001/api/v1';

export const mobileTokenStorage = new MobileSecureTokenStorage();
export const mobileApiClient = new TenKSoatClient({
  baseUrl: MOBILE_API_BASE_URL,
  tokenStorage: mobileTokenStorage,
});
export const mobileSyncQueue = new OfflineSyncQueue(
  mobileApiClient,
  new MobileQueueStorage(),
);
