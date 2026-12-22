import AsyncStorage from '@react-native-async-storage/async-storage';
import type { QueryClient, QueryKey } from '@tanstack/react-query';

const CACHE_STORAGE_KEY = 'tenksoat_query_cache_v1';
const PERSIST_ROOT_KEYS = new Set([
  'me',
  'skills',
  'tasks',
  'analytics-overview',
  'analytics-trends',
  'calendar-heatmap',
  'goals',
  'achievements',
  'notifications',
  'notifications-unread',
  'sessions',
  'journals',
]);

type PersistedSnapshot = Array<{ key: QueryKey; data: unknown; updatedAt: number }>;

let persistTimer: ReturnType<typeof setTimeout> | null = null;

function shouldPersistKey(queryKey: QueryKey): boolean {
  const root = queryKey[0];
  return typeof root === 'string' && PERSIST_ROOT_KEYS.has(root);
}

export async function hydrateMobileQueryCache(queryClient: QueryClient): Promise<void> {
  try {
    const raw = await AsyncStorage.getItem(CACHE_STORAGE_KEY);
    if (!raw) return;
    const entries = JSON.parse(raw) as PersistedSnapshot;
    if (!Array.isArray(entries)) return;
    for (const entry of entries) {
      if (!entry || !Array.isArray(entry.key) || entry.data === undefined) continue;
      queryClient.setQueryData(entry.key, entry.data, {
        updatedAt: typeof entry.updatedAt === 'number' ? entry.updatedAt : Date.now(),
      });
    }
  } catch {
    // Corrupted cache should never crash app startup
  }
}

export function bindMobileQueryCachePersistence(queryClient: QueryClient): () => void {
  const flush = async () => {
    try {
      const queries = queryClient.getQueryCache().getAll();
      const snapshot: PersistedSnapshot = [];
      for (const q of queries) {
        if (q.state.status === 'success' && q.state.data !== undefined && shouldPersistKey(q.queryKey)) {
          snapshot.push({
            key: q.queryKey,
            data: q.state.data,
            updatedAt: q.state.dataUpdatedAt,
          });
        }
      }
      await AsyncStorage.setItem(CACHE_STORAGE_KEY, JSON.stringify(snapshot));
    } catch {
      // Ignore quota errors
    }
  };

  return queryClient.getQueryCache().subscribe(() => {
    if (persistTimer) clearTimeout(persistTimer);
    persistTimer = setTimeout(() => {
      void flush();
    }, 500);
  });
}

export async function clearPersistedMobileQueryCache(): Promise<void> {
  if (persistTimer) {
    clearTimeout(persistTimer);
    persistTimer = null;
  }
  try {
    await AsyncStorage.removeItem(CACHE_STORAGE_KEY);
  } catch {
    // Ignore storage cleanup errors
  }
}
