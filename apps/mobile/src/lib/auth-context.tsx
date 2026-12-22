import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { onlineManager, useQueryClient } from '@tanstack/react-query';
import {
  submitWithOfflineFallback,
  syncPendingMutations,
  type OfflineSubmitResult,
} from '@10k-soat/api-client';
import type { SyncMutationItem } from '@10k-soat/contracts';
import { mobileApiClient, mobileLocalTimer, mobileSyncQueue, mobileTokenStorage } from './api';
import {
  bindMobileQueryCachePersistence,
  clearPersistedMobileQueryCache,
  hydrateMobileQueryCache,
} from './query-persistence';
import { bindMobileNetworkListener, getOrCreateMobileDeviceIdentifier } from './sync-storage';

export type MobileSyncState = 'idle' | 'syncing' | 'error';

interface MobileAuthContextValue {
  hydrated: boolean;
  hasToken: boolean;
  isOnline: boolean;
  pendingCount: number;
  syncState: MobileSyncState;
  refreshTokenPresence: () => Promise<void>;
  signOut: () => Promise<void>;
  syncNow: () => Promise<void>;
  submitOffline: <T>(
    mutation: SyncMutationItem,
    send: () => Promise<T>,
  ) => Promise<OfflineSubmitResult<T>>;
}

const MobileAuthContext = createContext<MobileAuthContextValue | null>(null);

export function useMobileAuth(): MobileAuthContextValue {
  const ctx = useContext(MobileAuthContext);
  if (!ctx) throw new Error('useMobileAuth must be used inside <MobileProviders>');
  return ctx;
}

export async function resolveMobileDeviceId(): Promise<string> {
  const deviceIdentifier = await getOrCreateMobileDeviceIdentifier();
  const platform = Platform.OS === 'ios' ? 'IOS' : Platform.OS === 'android' ? 'ANDROID' : 'WEB';
  const dev = await mobileApiClient.registerDevice({
    deviceIdentifier,
    platform,
    name: `10K SOAT (${Platform.OS})`,
  });
  return dev.data.id;
}

// Bind once at module load so React Query pauses/resumes with real connectivity.
bindMobileNetworkListener();

export function MobileProviders({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();
  const [hydrated, setHydrated] = useState(false);
  const [hasToken, setHasToken] = useState(false);
  const [isOnline, setIsOnline] = useState(onlineManager.isOnline());
  const [pendingCount, setPendingCount] = useState(0);
  const [syncState, setSyncState] = useState<MobileSyncState>('idle');
  const syncingRef = useRef(false);

  const refreshTokenPresence = useCallback(async () => {
    const t = await mobileTokenStorage.getTokens();
    setHasToken(Boolean(t?.accessToken));
  }, []);

  const syncNow = useCallback(async () => {
    if (syncingRef.current || !onlineManager.isOnline()) return;
    const tokens = await mobileTokenStorage.getTokens();
    if (!tokens?.accessToken) return;
    syncingRef.current = true;
    setSyncState('syncing');
    try {
      const res = await syncPendingMutations(mobileSyncQueue, resolveMobileDeviceId);
      setPendingCount(res.remaining);
      setSyncState('idle');
      if (res.pushed > 0) await queryClient.invalidateQueries();
    } catch {
      setPendingCount(await mobileSyncQueue.pendingCount());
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
        queue: mobileSyncQueue,
        mutation,
      });
      setPendingCount(await mobileSyncQueue.pendingCount());
      return result;
    },
    [],
  );

  const signOut = useCallback(async () => {
    // Push offline changes first, then drop the queue so it never leaks to another account.
    await syncNow().catch(() => undefined);
    await mobileApiClient.logout().catch(() => undefined);
    await mobileLocalTimer.clear();
    await mobileSyncQueue.clear();
    await clearPersistedMobileQueryCache();
    setPendingCount(0);
    queryClient.clear();
    setHasToken(false);
  }, [queryClient, syncNow]);

  useEffect(() => {
    const unsubCache = bindMobileQueryCachePersistence(queryClient);
    Promise.all([
      mobileTokenStorage.getTokens().then((t) => setHasToken(Boolean(t?.accessToken))).catch(() => setHasToken(false)),
      hydrateMobileQueryCache(queryClient),
      mobileSyncQueue.pendingCount().then(setPendingCount),
    ]).finally(() => setHydrated(true));
    const unsubNet = onlineManager.subscribe((online) => setIsOnline(online));
    return () => {
      unsubCache();
      unsubNet();
    };
  }, [queryClient]);

  // Flush offline mutations on sign-in, on reconnect, and when the app returns to foreground.
  useEffect(() => {
    if (!hydrated || !hasToken || !isOnline) return;
    void syncNow();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void syncNow();
    });
    return () => sub.remove();
  }, [hydrated, hasToken, isOnline, syncNow]);

  return (
    <MobileAuthContext.Provider
      value={{
        hydrated,
        hasToken,
        isOnline,
        pendingCount,
        syncState,
        refreshTokenPresence,
        signOut,
        syncNow,
        submitOffline,
      }}
    >
      {children}
    </MobileAuthContext.Provider>
  );
}
