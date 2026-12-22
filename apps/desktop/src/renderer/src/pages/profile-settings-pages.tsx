import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Database, HardDrive, RefreshCw, ShieldCheck, Trash2 } from 'lucide-react';
import {
  createOfflineQueryFn,
  formatBytes,
  getDesktopBridge,
} from '../lib/desktop-runtime.js';
import { useDesktopApp } from '../providers/desktop-providers.js';
import { Badge, Button, Card, CardHeader, Input, LoadingState } from '../components/ui/index.js';

export function ProfilePage() {
  const {
    client,
    hasToken,
    dbStats,
    pendingCount,
    lastSyncAt,
    lastSyncMessage,
    isSyncing,
    appInfo,
    platformLabel,
    syncNow,
    refreshDbStats,
    refreshPendingCount,
  } = useDesktopApp();
  const queryClient = useQueryClient();

  const meQuery = useQuery({
    queryKey: ['me'],
    enabled: hasToken,
    queryFn: createOfflineQueryFn('me', 'default', () => client.getMe()),
  });

  const devicesQuery = useQuery({
    queryKey: ['devices'],
    enabled: hasToken,
    queryFn: createOfflineQueryFn('devices', 'default', () => client.listDevices()),
  });

  const pendingQueueQuery = useQuery({
    queryKey: ['sqlite', 'queue', pendingCount],
    queryFn: () => getDesktopBridge().syncQueueLoad(),
  });

  const user = meQuery.data?.data;
  const [displayName, setDisplayName] = useState('');
  const [bio, setBio] = useState('');
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  useEffect(() => {
    if (user?.profile) {
      setDisplayName(user.profile.displayName);
      setBio(user.profile.bio ?? '');
    }
  }, [user]);

  const updateProfileMutation = useMutation({
    mutationFn: () => client.updateProfile({ displayName: displayName.trim(), bio: bio.trim() }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['me'] });
      setSavedMsg('Profile saved.');
      window.setTimeout(() => setSavedMsg(null), 2500);
    },
  });

  const clearCacheOnly = async () => {
    await getDesktopBridge().cacheClear();
    await refreshDbStats();
    await refreshPendingCount();
    await queryClient.invalidateQueries();
  };

  if (meQuery.isLoading && !user) return <LoadingState label="Loading profile..." />;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-[24px] font-bold tracking-tight text-[#161B22]">
          Profile & SQLite Sync Inspector
        </h1>
        <p className="mt-1 text-[13px] text-[#57606A]">
          Manage your account, connected devices, and local offline SQLite database.
        </p>
      </div>

      {/* Local SQLite Inspector */}
      <Card>
        <CardHeader
          title="Local SQLite Offline Database"
          subtitle={`10K SOAT Desktop (${platformLabel} · ${appInfo?.arch ?? 'x64'})`}
          icon={<Database className="h-4 w-4 text-[#4F9A66]" />}
          action={
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" onClick={() => void clearCacheOnly()}>
                <Trash2 className="h-3.5 w-3.5" />
                Clear Cache
              </Button>
              <Button size="sm" loading={isSyncing} onClick={() => void syncNow()}>
                <RefreshCw className="h-3.5 w-3.5" />
                Sync Now
              </Button>
            </div>
          }
        />

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl border border-[#EEF1F4] bg-[#FAFBFB] p-3">
            <p className="text-[11px] text-[#8B949E]">SQLite File Size</p>
            <p className="mt-1 text-[16px] font-bold text-[#161B22] tabular-nums">
              {formatBytes(dbStats?.fileSizeBytes ?? 0)}
            </p>
          </div>
          <div className="rounded-xl border border-[#EEF1F4] bg-[#FAFBFB] p-3">
            <p className="text-[11px] text-[#8B949E]">Cached Entities</p>
            <p className="mt-1 text-[16px] font-bold text-[#161B22] tabular-nums">
              {dbStats?.cacheCount ?? 0}
            </p>
          </div>
          <div className="rounded-xl border border-[#EEF1F4] bg-[#FAFBFB] p-3">
            <p className="text-[11px] text-[#8B949E]">Pending Sync Queue</p>
            <p className="mt-1 text-[16px] font-bold text-[#2D6A43] tabular-nums">
              {pendingCount}
            </p>
          </div>
          <div className="rounded-xl border border-[#EEF1F4] bg-[#FAFBFB] p-3">
            <p className="text-[11px] text-[#8B949E]">Token Encryption</p>
            <p className="mt-1 flex items-center gap-1 text-[13px] font-semibold text-[#161B22]">
              <ShieldCheck className="h-4 w-4 text-[#4F9A66]" />
              {appInfo?.encryptionAvailable ? 'OS Keyring' : 'Local SQLite'}
            </p>
          </div>
        </div>

        <div className="mt-3 rounded-xl border border-[#EEF1F4] bg-[#F7F8FA] px-3 py-2 text-[11px] text-[#57606A] flex items-center gap-2">
          <HardDrive className="h-3.5 w-3.5 shrink-0" />
          <code className="truncate">{dbStats?.dbPath ?? appInfo?.dbPath ?? 'tenk-soat.sqlite'}</code>
        </div>

        <div className="mt-2 flex items-center justify-between text-[11px] text-[#8B949E]">
          <span>
            Last sync: {lastSyncAt ? new Date(lastSyncAt).toLocaleString() : 'Never yet'}
          </span>
          <span className="text-[#2D6A43]">{lastSyncMessage ?? ''}</span>
        </div>

        {(pendingQueueQuery.data?.length ?? 0) > 0 ? (
          <div className="mt-4 border-t border-[#EEF1F4] pt-3 space-y-1.5">
            <p className="text-[12px] font-semibold text-[#161B22]">Queued Offline Mutations</p>
            {pendingQueueQuery.data?.map((m) => (
              <div
                key={m.clientMutationId}
                className="flex items-center justify-between rounded-lg bg-[#FFFBE6] px-3 py-1.5 text-[11px] text-[#7A5200]"
              >
                <span className="font-semibold">{m.operation}</span>
                <span className="tabular-nums">
                  {new Date(m.clientTimestamp).toLocaleTimeString()} · attempts: {m.attempts}
                </span>
              </div>
            ))}
          </div>
        ) : null}
      </Card>

      {/* Profile Editor */}
      <Card>
        <CardHeader title="Account Profile" subtitle={user?.email} />
        <form
          className="space-y-3 max-w-lg"
          onSubmit={(e) => {
            e.preventDefault();
            updateProfileMutation.mutate();
          }}
        >
          <Input
            label="Display Name"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
          />
          <Input label="Bio" value={bio} onChange={(e) => setBio(e.target.value)} />
          <div className="flex items-center gap-3 pt-1">
            <Button type="submit" loading={updateProfileMutation.isPending}>
              Save Profile
            </Button>
            {savedMsg ? <span className="text-[12px] text-[#2D6A43]">{savedMsg}</span> : null}
          </div>
        </form>
      </Card>

      {/* Connected Devices */}
      <Card>
        <CardHeader title="Synced Devices" />
        <div className="divide-y divide-[#EEF1F4]">
          {(devicesQuery.data?.data ?? []).map((d) => (
            <div key={d.id} className="flex items-center justify-between py-2.5 text-[13px]">
              <div>
                <p className="font-semibold text-[#161B22]">{d.name}</p>
                <p className="text-[11px] text-[#8B949E]">
                  Last seen: {new Date(d.lastSeenAt).toLocaleString()}
                </p>
              </div>
              <Badge variant="neutral">{d.platform}</Badge>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}

export function SettingsPage() {
  const { client, hasToken, apiBaseUrl, updateApiBaseUrl, appInfo, platformLabel } = useDesktopApp();
  const queryClient = useQueryClient();

  const settingsQuery = useQuery({
    queryKey: ['settings'],
    enabled: hasToken,
    queryFn: createOfflineQueryFn('settings', 'default', () => client.getSettings()),
  });

  const meQuery = useQuery({
    queryKey: ['me'],
    enabled: hasToken,
    queryFn: createOfflineQueryFn('me', 'default', () => client.getMe()),
  });

  const [dailyTarget, setDailyTarget] = useState('120');
  const [pomodoroWork, setPomodoroWork] = useState('25');
  const [deepWork, setDeepWork] = useState('50');
  const [timezone, setTimezone] = useState('UTC');
  const [serverUrl, setServerUrl] = useState(apiBaseUrl);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [serverMsg, setServerMsg] = useState<string | null>(null);

  useEffect(() => {
    const s = settingsQuery.data?.data;
    if (s) {
      setDailyTarget(String(s.dailyTargetMinutes));
      setPomodoroWork(String(s.pomodoroWorkMinutes));
      setDeepWork(String(s.deepWorkMinutes));
    }
    const tz = meQuery.data?.data?.profile?.timezone;
    if (tz) setTimezone(tz);
  }, [settingsQuery.data, meQuery.data]);

  const savePrefsMutation = useMutation({
    mutationFn: async () => {
      await client.updateSettings({
        dailyTargetMinutes: Math.max(5, Number(dailyTarget) || 120),
        pomodoroWorkMinutes: Math.max(5, Number(pomodoroWork) || 25),
        deepWorkMinutes: Math.max(15, Number(deepWork) || 50),
      });
      if (timezone.trim()) {
        await client.updateProfile({ timezone: timezone.trim() });
      }
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['settings'] });
      await queryClient.invalidateQueries({ queryKey: ['me'] });
      setSavedMsg('Preferences updated.');
      window.setTimeout(() => setSavedMsg(null), 2500);
    },
  });

  return (
    <div className="space-y-5 max-w-2xl">
      <div>
        <h1 className="text-[24px] font-bold tracking-tight text-[#161B22]">Settings</h1>
        <p className="mt-1 text-[13px] text-[#57606A]">
          Customize focus durations, timezone, and desktop server endpoint.
        </p>
      </div>

      <Card>
        <CardHeader title="Focus & Timezone Preferences" />
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            savePrefsMutation.mutate();
          }}
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Input
              label="Daily Target (min)"
              type="number"
              min={5}
              value={dailyTarget}
              onChange={(e) => setDailyTarget(e.target.value)}
            />
            <Input
              label="Pomodoro (min)"
              type="number"
              min={5}
              value={pomodoroWork}
              onChange={(e) => setPomodoroWork(e.target.value)}
            />
            <Input
              label="Deep Work (min)"
              type="number"
              min={15}
              value={deepWork}
              onChange={(e) => setDeepWork(e.target.value)}
            />
          </div>
          <Input
            label="IANA Timezone"
            value={timezone}
            onChange={(e) => setTimezone(e.target.value)}
            placeholder="Asia/Tashkent"
          />
          <div className="flex items-center gap-3">
            <Button type="submit" loading={savePrefsMutation.isPending}>
              Save Preferences
            </Button>
            {savedMsg ? <span className="text-[12px] text-[#2D6A43]">{savedMsg}</span> : null}
          </div>
        </form>
      </Card>

      <Card>
        <CardHeader
          title="Backend API Server"
          subtitle="Defaults to 10K SOAT production backend. Change only for self-hosted or local dev."
        />
        <div className="space-y-3">
          <Input
            label="API Base URL"
            value={serverUrl}
            onChange={(e) => setServerUrl(e.target.value)}
            placeholder="https://10k-soat-api.vercel.app/api/v1"
          />
          <div className="flex items-center gap-3">
            <Button
              variant="outline"
              onClick={async () => {
                await updateApiBaseUrl(serverUrl);
                setServerMsg('Endpoint updated & persisted in SQLite.');
                window.setTimeout(() => setServerMsg(null), 2500);
              }}
            >
              Update Server URL
            </Button>
            {serverMsg ? <span className="text-[12px] text-[#2D6A43]">{serverMsg}</span> : null}
          </div>
        </div>
      </Card>

      <Card>
        <CardHeader title="About Desktop App" />
        <div className="grid grid-cols-2 gap-2 text-[12px] text-[#57606A]">
          <span>Platform</span>
          <span className="font-medium text-[#161B22]">
            {platformLabel} ({appInfo?.arch ?? 'x64'})
          </span>
          <span>App Version</span>
          <span className="font-medium text-[#161B22]">{appInfo?.appVersion ?? '1.0.0'}</span>
          <span>Electron</span>
          <span className="font-medium text-[#161B22]">{appInfo?.electronVersion ?? '—'}</span>
          <span>Global Shortcut</span>
          <span className="font-medium text-[#161B22]">Ctrl+Shift+F / Cmd+Shift+F</span>
        </div>
      </Card>
    </div>
  );
}
