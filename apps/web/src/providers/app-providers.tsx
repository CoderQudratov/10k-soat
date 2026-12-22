'use client';

import { QueryClient, QueryClientProvider, onlineManager, type QueryKey } from '@tanstack/react-query';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  submitWithOfflineFallback,
  syncPendingMutations,
  type OfflineSubmitResult,
  type PracticeTaskResponse,
} from '@10k-soat/api-client';
import type { ApiSuccessResponse, SyncMutationItem } from '@10k-soat/contracts';
import {
  apiClient,
  getOrCreateWebDeviceIdentifier,
  localTimer,
  syncQueue,
  tokenStorage,
} from '@/lib/api';
import { checkAndFireWebTaskReminders } from '@/lib/local-reminders';

const WEB_CACHE_KEY = 'tenksoat_web_query_cache_v1';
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

function shouldPersistKey(queryKey: QueryKey): boolean {
  const root = queryKey[0];
  return typeof root === 'string' && PERSIST_ROOT_KEYS.has(root);
}

function hydrateWebQueryCache(queryClient: QueryClient): void {
  if (typeof window === 'undefined') return;
  try {
    const raw = window.localStorage.getItem(WEB_CACHE_KEY);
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
    // Ignore corrupted cache entries
  }
}

function bindWebQueryCachePersistence(queryClient: QueryClient): () => void {
  if (typeof window === 'undefined') return () => {};
  let timer: ReturnType<typeof setTimeout> | null = null;
  const flush = () => {
    try {
      const snapshot: PersistedSnapshot = [];
      for (const q of queryClient.getQueryCache().getAll()) {
        if (q.state.status === 'success' && q.state.data !== undefined && shouldPersistKey(q.queryKey)) {
          snapshot.push({
            key: q.queryKey,
            data: q.state.data,
            updatedAt: q.state.dataUpdatedAt,
          });
        }
      }
      window.localStorage.setItem(WEB_CACHE_KEY, JSON.stringify(snapshot));
    } catch {
      // Ignore storage quota limits
    }
  };
  return queryClient.getQueryCache().subscribe(() => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(flush, 500);
  });
}

export type SyncState = 'idle' | 'syncing' | 'error';

interface ApiContextValue {
  client: typeof apiClient;
  queue: typeof syncQueue;
  timer: typeof localTimer;
  hydrated: boolean;
  hasToken: boolean;
  isOnline: boolean;
  pendingCount: number;
  syncState: SyncState;
  refreshTokenPresence: () => Promise<void>;
  syncNow: () => Promise<void>;
  submitOffline: <T>(
    mutation: SyncMutationItem,
    send: () => Promise<T>,
  ) => Promise<OfflineSubmitResult<T>>;
}

const ApiContext = createContext<ApiContextValue | null>(null);

export function useApi(): ApiContextValue {
  const ctx = useContext(ApiContext);
  if (!ctx) throw new Error('useApi must be used inside <AppProviders>');
  return ctx;
}

async function resolveWebDeviceId(): Promise<string> {
  const device = await apiClient.registerDevice({
    deviceIdentifier: getOrCreateWebDeviceIdentifier(),
    platform: 'WEB',
    name: '10K SOAT Web',
  });
  return device.data.id;
}

export function AppProviders({ children }: { children: ReactNode }) {
  const [queryClient] = useState(() => {
    const client = new QueryClient({
      defaultOptions: {
        queries: {
          staleTime: 5 * 60_000,
          gcTime: 24 * 60 * 60_000,
          retry: 1,
          refetchOnWindowFocus: false,
          networkMode: 'offlineFirst',
        },
        mutations: {
          networkMode: 'always',
        },
      },
    });
    hydrateWebQueryCache(client);
    return client;
  });
  const [hydrated, setHydrated] = useState(false);
  const [hasToken, setHasToken] = useState(false);
  const [isOnline, setIsOnline] = useState(true);
  const [pendingCount, setPendingCount] = useState(0);
  const [syncState, setSyncState] = useState<SyncState>('idle');
  const syncingRef = useRef(false);

  const refreshTokenPresence = useCallback(async () => {
    const tokens = await tokenStorage.getTokens();
    const present = Boolean(tokens?.accessToken);
    setHasToken(present);
    if (!present && typeof window !== 'undefined') {
      window.localStorage.removeItem(WEB_CACHE_KEY);
      queryClient.clear();
    }
  }, [queryClient]);

  const syncNow = useCallback(async () => {
    if (syncingRef.current || !onlineManager.isOnline()) return;
    const tokens = await tokenStorage.getTokens();
    if (!tokens?.accessToken) return;
    syncingRef.current = true;
    setSyncState('syncing');
    try {
      const res = await syncPendingMutations(syncQueue, resolveWebDeviceId);
      setPendingCount(res.remaining);
      setSyncState('idle');
      if (res.pushed > 0) await queryClient.invalidateQueries();
    } catch {
      setPendingCount(await syncQueue.pendingCount());
      setSyncState('error');
    } finally {
      syncingRef.current = false;
    }
  }, [queryClient]);

  const submitOffline = useCallback(
    async <T,>(mutation: SyncMutationItem, send: () => Promise<T>) => {
      const result = await submitWithOfflineFallback({
        isOnline: onlineManager.isOnline(),
        send,
        queue: syncQueue,
        mutation,
      });
      setPendingCount(await syncQueue.pendingCount());
      return result;
    },
    [],
  );

  useEffect(() => {
    const unbind = bindWebQueryCachePersistence(queryClient);
    tokenStorage
      .getTokens()
      .then((t) => setHasToken(Boolean(t?.accessToken)))
      .finally(() => setHydrated(true));
    syncQueue.pendingCount().then(setPendingCount);
    setIsOnline(onlineManager.isOnline());
    const unsubOnline = onlineManager.subscribe((online) => setIsOnline(online));
    return () => {
      unbind();
      unsubOnline();
    };
  }, [queryClient]);

  // Flush offline mutations on sign-in, on reconnect, and when the tab regains focus.
  useEffect(() => {
    if (!hydrated || !hasToken || !isOnline) return;
    void syncNow();
    const onFocus = () => void syncNow();
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [hydrated, hasToken, isOnline, syncNow]);

  // Check scheduled task reminders every 15s using local cached tasks (zero extra server load).
  useEffect(() => {
    if (!hydrated || !hasToken) return;
    const tick = () => {
      const cached = queryClient.getQueryData<ApiSuccessResponse<PracticeTaskResponse[]>>(['tasks']);
      if (cached?.data) {
        checkAndFireWebTaskReminders(cached.data);
      }
    };
    tick();
    const id = window.setInterval(tick, 15_000);
    return () => window.clearInterval(id);
  }, [hydrated, hasToken, queryClient]);

  return (
    <QueryClientProvider client={queryClient}>
      <ApiContext.Provider
        value={{
          client: apiClient,
          queue: syncQueue,
          timer: localTimer,
          hydrated,
          hasToken,
          isOnline,
          pendingCount,
          syncState,
          refreshTokenPresence,
          syncNow,
          submitOffline,
        }}
      >
        {children}
      </ApiContext.Provider>
    </QueryClientProvider>
  );
}
