import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  LocalTimerController,
  OfflineSyncQueue,
  TenKSoatClient,
  type LocalFocusSession,
  type LocalTimerStorage,
} from '@10k-soat/api-client';
import { MobileQueueStorage } from './sync-storage';
import { MobileSecureTokenStorage } from './token-storage';

const PRODUCTION_API_URL = 'https://10k-soat-api.vercel.app/api/v1';
const ACTIVE_TIMER_KEY = 'tenksoat_active_timer';

class MobileLocalTimerStorage implements LocalTimerStorage {
  async load(): Promise<LocalFocusSession | null> {
    const raw = await AsyncStorage.getItem(ACTIVE_TIMER_KEY);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as LocalFocusSession;
    } catch {
      return null;
    }
  }

  async save(session: LocalFocusSession | null): Promise<void> {
    if (!session) {
      await AsyncStorage.removeItem(ACTIVE_TIMER_KEY);
      return;
    }
    await AsyncStorage.setItem(ACTIVE_TIMER_KEY, JSON.stringify(session));
  }
}

export const MOBILE_API_BASE_URL =
  process.env.EXPO_PUBLIC_API_URL ??
  (__DEV__ ? 'http://localhost:3001/api/v1' : PRODUCTION_API_URL);

export const mobileTokenStorage = new MobileSecureTokenStorage();
export const mobileApiClient = new TenKSoatClient({
  baseUrl: MOBILE_API_BASE_URL,
  tokenStorage: mobileTokenStorage,
});
export const mobileSyncQueue = new OfflineSyncQueue(
  mobileApiClient,
  new MobileQueueStorage(),
);
export const mobileLocalTimer = new LocalTimerController(
  mobileApiClient,
  new MobileLocalTimerStorage(),
  mobileSyncQueue,
);
