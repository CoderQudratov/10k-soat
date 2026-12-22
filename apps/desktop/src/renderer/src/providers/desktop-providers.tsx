import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  LocalTimerController,
  OfflineSyncQueue,
  TenKSoatClient,
  computeLiveSessionMetrics,
  isNetworkError,
  type LocalFocusSession,
  type PracticeTaskResponse,
} from '@10k-soat/api-client';
import type { ApiSuccessResponse } from '@10k-soat/contracts';
import { formatTimerClock } from '@10k-soat/design-tokens';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { DesktopAppInfo, SqliteDbStats } from '../../../shared/desktop-bridge.js';
import {
  SqliteLocalTimerStorage,
  SqliteQueueStorage,
  SqliteTokenStorage,
  getDesktopBridge,
  getInitialApiBaseUrl,
  getOrCreateDeviceId,
  getPlatformLabel,
} from '../lib/desktop-runtime.js';
import { checkAndFireDesktopTaskReminders } from '../lib/local-reminders.js';
import { useRouter } from '../lib/router.js';

export interface DesktopAppContextValue {
  ready: boolean;
  client: TenKSoatClient;
  queue: OfflineSyncQueue;
  timer: LocalTimerController;
  timerSession: LocalFocusSession | null;
  hasToken: boolean;
  isOnline: boolean;
  isSyncing: boolean;
  pendingCount: number;
  lastSyncAt: string | null;
  lastSyncMessage: string | null;
  apiBaseUrl: string;
  deviceId: string;
  appInfo: DesktopAppInfo | null;
  platformLabel: string;
  dbStats: SqliteDbStats | null;
  refreshDbStats: () => Promise<void>;
  refreshPendingCount: () => Promise<void>;
  markAuthenticated: () => Promise<void>;
  signOut: () => Promise<void>;
  syncNow: () => Promise<void>;
  updateApiBaseUrl: (nextUrl: string) => Promise<void>;
  registerDesktopDevice: () => Promise<void>;
}

const DesktopAppContext = createContext<DesktopAppContextValue | null>(null);

function makeQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        networkMode: 'offlineFirst',
        staleTime: 5 * 60_000,
        gcTime: 24 * 60 * 60_000,
        refetchOnWindowFocus: false,
        retry: (failureCount, err) => {
          if (isNetworkError(err)) return false;
          return failureCount < 1;
        },
      },
      mutations: {
        networkMode: 'always',
      },
    },
  });
}

export function DesktopProviders({ children }: { children: React.ReactNode }) {
  const { navigate } = useRouter();
  const [queryClient] = useState(makeQueryClient);

  const [ready, setReady] = useState(false);
  const [hasToken, setHasToken] = useState(false);
  const [apiBaseUrl, setApiBaseUrl] = useState('https://10k-soat-api.vercel.app/api/v1');
  const [deviceId, setDeviceId] = useState('');
  const [appInfo, setAppInfo] = useState<DesktopAppInfo | null>(null);
  const [dbStats, setDbStats] = useState<SqliteDbStats | null>(null);
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [isSyncing, setIsSyncing] = useState(false);
  const [pendingCount, setPendingCount] = useState(0);
  const [lastSyncAt, setLastSyncAt] = useState<string | null>(null);
  const [lastSyncMessage, setLastSyncMessage] = useState<string | null>(null);
  const [timerSession, setTimerSession] = useState<LocalFocusSession | null>(null);

  const tokenStorageRef = useRef(new SqliteTokenStorage());
  const queueStorageRef = useRef(new SqliteQueueStorage());
  const timerStorageRef = useRef(new SqliteLocalTimerStorage());
  const notifiedKeysRef = useRef<Set<string>>(new Set());

  const [engineVersion, setEngineVersion] = useState(0);
  const clientRef = useRef<TenKSoatClient | null>(null);
  const queueRef = useRef<OfflineSyncQueue | null>(null);
  const timerRef = useRef<LocalTimerController | null>(null);

  const createEngines = useCallback(
    (baseUrl: string) => {
      const client = new TenKSoatClient({
        baseUrl,
        tokenStorage: tokenStorageRef.current,
        onUnauthorized: () => {
          setHasToken(false);
          navigate('/auth/login', { replace: true });
        },
      });
      const queue = new OfflineSyncQueue(client, queueStorageRef.current);
      const timer = new LocalTimerController(client, timerStorageRef.current, queue);
      clientRef.current = client;
      queueRef.current = queue;
      timerRef.current = timer;
      setEngineVersion((v) => v + 1);
      return { client, queue, timer };
    },
    [navigate],
  );

  // Initialize synchronously on first render with default URL, then hydrate from SQLite
  if (!clientRef.current || !queueRef.current || !timerRef.current) {
    const client = new TenKSoatClient({
      baseUrl: apiBaseUrl,
      tokenStorage: tokenStorageRef.current,
      onUnauthorized: () => {
        setHasToken(false);
      },
    });
    const queue = new OfflineSyncQueue(client, queueStorageRef.current);
    const timer = new LocalTimerController(client, timerStorageRef.current, queue);
    clientRef.current = client;
    queueRef.current = queue;
    timerRef.current = timer;
  }

  const refreshDbStats = useCallback(async () => {
    try {
      const stats = await getDesktopBridge().dbStats();
      setDbStats(stats);
    } catch {
      // ignore
    }
  }, []);

  const refreshPendingCount = useCallback(async () => {
    try {
      const count = (await queueRef.current?.pendingCount()) ?? 0;
      setPendingCount(count);
    } catch {
      // ignore
    }
  }, []);

  const registerDesktopDevice = useCallback(async () => {
    const client = clientRef.current;
    if (!client || !deviceId) return;
    const label = getPlatformLabel(appInfo);
    try {
      await client.registerDevice({
        deviceIdentifier: deviceId,
        platform: 'WEB',
        name: `10K SOAT Desktop (${label})`,
        appVersion: appInfo?.appVersion ?? '1.2.0',
      });
    } catch {
      // Best-effort registration; retries on next sync/launch
    }
  }, [appInfo, deviceId]);

  // Bootstrap from SQLite
  useEffect(() => {
    let active = true;
    (async () => {
      const bridge = getDesktopBridge();
      const [info, initialUrl, devId, tokens, syncAt] = await Promise.all([
        bridge.getInfo(),
        getInitialApiBaseUrl(),
        getOrCreateDeviceId(),
        tokenStorageRef.current.getTokens(),
        bridge.kvGet('last_sync_at'),
      ]);
      if (!active) return;

      setAppInfo(info);
      setApiBaseUrl(initialUrl);
      setDeviceId(devId);
      setLastSyncAt(syncAt);

      const { timer } = createEngines(initialUrl);
      const hydrated = await timer.hydrate();
      if (!active) return;
      setTimerSession(hydrated);
      setHasToken(Boolean(tokens?.accessToken));

      // Pre-hydrate cached SQLite snapshots into React Query for 0ms instant open
      if (tokens?.accessToken) {
        const seedEntries: Array<{ key: readonly unknown[]; entity: string; id: string }> = [
          { key: ['me'], entity: 'me', id: 'default' },
          { key: ['skills', 'active'], entity: 'skills', id: 'active' },
          { key: ['analytics', 'overview'], entity: 'overview', id: 'default' },
          { key: ['analytics', 'trends', 14], entity: 'trends', id: '14d' },
          { key: ['tasks', 'all'], entity: 'tasks', id: 'all' },
          { key: ['achievements', 'list'], entity: 'achievements', id: 'list' },
          { key: ['goals', 'list'], entity: 'goals', id: 'list' },
          { key: ['settings'], entity: 'settings', id: 'default' },
          { key: ['sessions', 'recent'], entity: 'sessions', id: 'recent' },
        ];
        await Promise.all(
          seedEntries.map(async (item) => {
            try {
              const cached = await bridge.cacheGet<unknown>(item.entity, item.id);
              if (cached && active) {
                const ts = Date.parse(cached.updatedAt);
                queryClient.setQueryData(item.key, cached.data, {
                  updatedAt: Number.isFinite(ts) ? ts : Date.now(),
                });
              }
            } catch {
              // Ignore missing or unreadable cache row
            }
          }),
        );
      }

      await Promise.all([refreshPendingCount(), refreshDbStats()]);
      if (active) setReady(true);
    })();
    return () => {
      active = false;
    };
  }, [createEngines, refreshDbStats, refreshPendingCount]);

  // Subscribe to local timer changes whenever timer instance changes
  useEffect(() => {
    const timer = timerRef.current;
    if (!timer) return;
    setTimerSession(timer.getSnapshot());
    return timer.subscribe((next) => {
      setTimerSession(next);
      void refreshPendingCount();
    });
  }, [engineVersion, refreshPendingCount]);

  // Push live timer updates to OS System Tray & fire native notification when countdown ends
  useEffect(() => {
    const bridge = getDesktopBridge();
    if (!timerSession) {
      void bridge.updateTrayStatus({ label: '10K SOAT', isRunning: false });
      return;
    }

    const updateTick = () => {
      const metrics = computeLiveSessionMetrics(
        {
          id: timerSession.serverId ?? timerSession.idempotencyKey,
          userSkillId: timerSession.userSkillId,
          status: timerSession.status,
          events: timerSession.events,
        },
        new Date(),
      );
      const planned = timerSession.plannedDurationSeconds;
      const clock =
        planned && planned > 0
          ? formatTimerClock(Math.max(0, planned - metrics.focusedSeconds))
          : formatTimerClock(metrics.focusedSeconds);
      const statusPrefix = timerSession.status === 'ACTIVE' ? '' : 'Paused · ';
      void bridge.updateTrayStatus({
        label: `${statusPrefix}${clock} · ${timerSession.skillName}`,
        isRunning: timerSession.status === 'ACTIVE',
      });

      if (
        planned &&
        planned > 0 &&
        metrics.focusedSeconds >= planned &&
        timerSession.status === 'ACTIVE' &&
        !notifiedKeysRef.current.has(timerSession.idempotencyKey)
      ) {
        notifiedKeysRef.current.add(timerSession.idempotencyKey);
        void bridge.showNotification({
          title: 'Focus target reached!',
          body: `${timerSession.skillName} (${Math.round(planned / 60)} min) is complete. Save your session to record progress.`,
        });
      }
    };

    updateTick();
    const id = window.setInterval(updateTick, 1000);
    return () => window.clearInterval(id);
  }, [timerSession]);

  // Check scheduled task reminders every 15s using local cached SQLite tasks (zero server load)
  useEffect(() => {
    if (!ready || !hasToken) return;
    const tick = () => {
      const cached = queryClient.getQueryData<ApiSuccessResponse<PracticeTaskResponse[]>>([
        'tasks',
        'all',
      ]);
      if (cached?.data) {
        checkAndFireDesktopTaskReminders(cached.data);
      }
    };
    tick();
    const id = window.setInterval(tick, 15_000);
    return () => window.clearInterval(id);
  }, [ready, hasToken, queryClient]);

  const syncNow = useCallback(async () => {
    if (!hasToken || isSyncing || !queueRef.current || !clientRef.current) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setLastSyncMessage('Offline — changes stay queued in local SQLite.');
      return;
    }
    setIsSyncing(true);
    setLastSyncMessage(null);
    try {
      const bridge = getDesktopBridge();
      const devId = deviceId || (await getOrCreateDeviceId());
      const { receipts, remaining } = await queueRef.current.flush(devId);
      setPendingCount(remaining);

      const cursor = (await bridge.kvGet('last_sync_cursor')) ?? undefined;
      try {
        await clientRef.current.pullSync({ cursor, deviceId: devId });
      } catch {
        // Non-fatal if pull fails; query invalidation below refreshes read endpoints
      }

      const nowIso = new Date().toISOString();
      await bridge.kvSet('last_sync_at', nowIso);
      await bridge.kvSet('last_sync_cursor', nowIso);
      setLastSyncAt(nowIso);

      await queryClient.invalidateQueries();
      await refreshDbStats();
      setLastSyncMessage(
        receipts.length > 0
          ? `Synced ${receipts.length} queued change${receipts.length === 1 ? '' : 's'}.`
          : 'All data up to date.',
      );
    } catch (err) {
      setLastSyncMessage(
        isNetworkError(err)
          ? 'Server unreachable — working offline from SQLite.'
          : err instanceof Error
            ? err.message
            : 'Sync failed',
      );
    } finally {
      setIsSyncing(false);
    }
  }, [deviceId, hasToken, isSyncing, queryClient, refreshDbStats]);

  // Listen for online/offline events & auto-sync when reconnecting
  useEffect(() => {
    const onOnline = () => {
      setIsOnline(true);
      void syncNow();
    };
    const onOffline = () => {
      setIsOnline(false);
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [syncNow]);

  // Handle OS System Tray actions
  useEffect(() => {
    return getDesktopBridge().onTrayAction((action) => {
      if (action === 'open-focus') navigate('/focus');
      else if (action === 'start-spark') navigate('/focus?preset=two_min');
      else if (action === 'sync-now') void syncNow();
    });
  }, [navigate, syncNow]);

  // Register device & hydrate active session on login/startup
  useEffect(() => {
    if (!ready || !hasToken || !clientRef.current) return;
    void registerDesktopDevice();
    void (async () => {
      try {
        const res = await clientRef.current?.getActiveSession();
        if (res && timerRef.current) {
          await timerRef.current.hydrateFromServer(res.data);
        }
      } catch {
        // Offline or unreachable — keep local SQLite timer state
      }
      if (pendingCount > 0 && navigator.onLine) {
        void syncNow();
      }
    })();
  }, [ready, hasToken, engineVersion]);

  const markAuthenticated = useCallback(async () => {
    setHasToken(true);
    await refreshPendingCount();
    await refreshDbStats();
  }, [refreshDbStats, refreshPendingCount]);

  const signOut = useCallback(async () => {
    try {
      if (navigator.onLine) {
        await clientRef.current?.logout().catch(() => undefined);
      }
    } catch {
      // ignore logout network errors
    }
    await timerRef.current?.clear();
    await queueRef.current?.clear();
    await getDesktopBridge().clearUserData();
    queryClient.clear();
    setHasToken(false);
    setPendingCount(0);
    setLastSyncAt(null);
    setLastSyncMessage(null);
    setTimerSession(null);
    await refreshDbStats();
    navigate('/auth/login', { replace: true });
  }, [navigate, queryClient, refreshDbStats]);

  const updateApiBaseUrl = useCallback(
    async (nextUrl: string) => {
      const cleaned = nextUrl.trim().replace(/\/+$/, '');
      if (!cleaned) return;
      await getDesktopBridge().kvSet('api_base_url', cleaned);
      setApiBaseUrl(cleaned);
      createEngines(cleaned);
      await refreshDbStats();
    },
    [createEngines, refreshDbStats],
  );

  const platformLabel = useMemo(() => getPlatformLabel(appInfo), [appInfo]);

  const value = useMemo<DesktopAppContextValue>(
    () => ({
      ready,
      client: clientRef.current!,
      queue: queueRef.current!,
      timer: timerRef.current!,
      timerSession,
      hasToken,
      isOnline,
      isSyncing,
      pendingCount,
      lastSyncAt,
      lastSyncMessage,
      apiBaseUrl,
      deviceId,
      appInfo,
      platformLabel,
      dbStats,
      refreshDbStats,
      refreshPendingCount,
      markAuthenticated,
      signOut,
      syncNow,
      updateApiBaseUrl,
      registerDesktopDevice,
    }),
    [
      apiBaseUrl,
      appInfo,
      dbStats,
      deviceId,
      hasToken,
      isOnline,
      isSyncing,
      lastSyncAt,
      lastSyncMessage,
      markAuthenticated,
      pendingCount,
      platformLabel,
      ready,
      refreshDbStats,
      refreshPendingCount,
      registerDesktopDevice,
      signOut,
      syncNow,
      timerSession,
      updateApiBaseUrl,
    ],
  );

  return (
    <QueryClientProvider client={queryClient}>
      <DesktopAppContext.Provider value={value}>{children}</DesktopAppContext.Provider>
    </QueryClientProvider>
  );
}

export function useDesktopApp(): DesktopAppContextValue {
  const ctx = useContext(DesktopAppContext);
  if (!ctx) throw new Error('useDesktopApp must be used inside DesktopProviders');
  return ctx;
}
