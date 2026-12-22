'use client';

import { QueryClient, QueryClientProvider, onlineManager } from '@tanstack/react-query';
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
} from '@10k-soat/api-client';
import type { SyncMutationItem } from '@10k-soat/contracts';
import {
  apiClient,
  getOrCreateWebDeviceIdentifier,
  localTimer,
  syncQueue,
  tokenStorage,
} from '@/lib/api';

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
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 30_000,
            retry: 1,
          },
        },
      }),
  );
  const [hydrated, setHydrated] = useState(false);
  const [hasToken, setHasToken] = useState(false);
  const [isOnline, setIsOnline] = useState(true);
  const [pendingCount, setPendingCount] = useState(0);
  const [syncState, setSyncState] = useState<SyncState>('idle');
  const syncingRef = useRef(false);

  const refreshTokenPresence = useCallback(async () => {
    const tokens = await tokenStorage.getTokens();
    setHasToken(Boolean(tokens?.accessToken));
  }, []);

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
    tokenStorage
      .getTokens()
      .then((t) => setHasToken(Boolean(t?.accessToken)))
      .finally(() => setHydrated(true));
    syncQueue.pendingCount().then(setPendingCount);
    setIsOnline(onlineManager.isOnline());
    return onlineManager.subscribe((online) => setIsOnline(online));
  }, []);

  // Flush offline mutations on sign-in, on reconnect, and when the tab regains focus.
  useEffect(() => {
    if (!hydrated || !hasToken || !isOnline) return;
    void syncNow();
    const onFocus = () => void syncNow();
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [hydrated, hasToken, isOnline, syncNow]);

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
