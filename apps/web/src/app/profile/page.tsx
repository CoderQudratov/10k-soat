'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Globe, Laptop, RefreshCw, Shield, Smartphone, Trash2 } from 'lucide-react';
import { formatDuration, formatRelativeDateTime } from '@10k-soat/design-tokens';
import { computeValorRank } from '@10k-soat/domain';
import { getOrCreateWebDeviceIdentifier } from '@/lib/api';
import { useApi } from '@/providers/app-providers';
import { AppShell } from '@/components/layout/app-shell';
import { Card, CardHeader } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input, Textarea } from '@/components/ui/input';
import { ValorCrest } from '@/components/ui/valor-crest';
import { ErrorState, SkeletonCard } from '@/components/ui/states';

const COMMON_TIMEZONES = ['Asia/Tashkent', 'UTC', 'Europe/London', 'America/New_York'] as const;

export default function ProfilePage() {
  const queryClient = useQueryClient();
  const { client, queue, hydrated, hasToken } = useApi();

  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [bio, setBio] = useState('');
  const [timezone, setTimezone] = useState('UTC');
  const [saveMessage, setSaveMessage] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [syncResult, setSyncResult] = useState('');
  const [pendingQueueCount, setPendingQueueCount] = useState(0);

  const meQuery = useQuery({
    queryKey: ['me'],
    queryFn: () => client.getMe(),
    enabled: hydrated && hasToken,
  });

  const sessionsQuery = useQuery({
    queryKey: ['auth-sessions'],
    queryFn: () => client.listAuthSessions(),
    enabled: hydrated && hasToken,
  });

  const devicesQuery = useQuery({
    queryKey: ['devices'],
    queryFn: () => client.listDevices(),
    enabled: hydrated && hasToken,
  });

  const overviewQuery = useQuery({
    queryKey: ['analytics-overview'],
    queryFn: () => client.getAnalyticsOverview(),
    enabled: hydrated && hasToken,
  });

  const achievementsQuery = useQuery({
    queryKey: ['achievements'],
    queryFn: () => client.listAchievements(),
    enabled: hydrated && hasToken,
  });

  const totalSeconds = overviewQuery.data?.data?.totalFocusedSeconds ?? 0;
  const currentStreak = overviewQuery.data?.data?.streak.currentStreak ?? 0;
  const unlockedCount = (achievementsQuery.data?.data ?? []).filter((a) => a.unlocked).length;
  const rank = useMemo(
    () =>
      computeValorRank({
        totalFocusedHours: totalSeconds / 3600,
        currentStreak,
        unlockedAchievements: unlockedCount,
      }),
    [totalSeconds, currentStreak, unlockedCount],
  );
  const browserTimezone =
    typeof Intl !== 'undefined' ? Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC' : 'UTC';

  useEffect(() => {
    const profile = meQuery.data?.data?.profile;
    if (!profile) return;
    setDisplayName(profile.displayName);
    setUsername(profile.username ?? '');
    setBio(profile.bio ?? '');
    setTimezone(profile.timezone || 'UTC');
  }, [meQuery.data]);

  useEffect(() => {
    queue.pendingCount().then(setPendingQueueCount);
  }, [queue]);

  const saveProfileMutation = useMutation({
    mutationFn: () =>
      client.updateProfile({
        displayName: displayName.trim(),
        ...(username.trim() ? { username: username.trim() } : {}),
        ...(bio.trim() ? { bio: bio.trim() } : {}),
        timezone: timezone.trim(),
      }),
    onSuccess: async () => {
      setErrorMsg('');
      setSaveMessage('Profile updated.');
      await queryClient.invalidateQueries({ queryKey: ['me'] });
    },
    onError: (err) => {
      setSaveMessage('');
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update profile');
    },
  });

  const syncMutation = useMutation({
    mutationFn: async () => {
      const dev = await client.registerDevice({
        deviceIdentifier: getOrCreateWebDeviceIdentifier(),
        platform: 'WEB',
        name: '10K SOAT Web',
      });
      const pushRes = await queue.flush(dev.data.id);
      const pullRes = await client.pullSync({ deviceId: dev.data.id });
      const remaining = await queue.pendingCount();
      setPendingQueueCount(remaining);
      return { pushRes, serverTimestamp: (pullRes.data as { serverTimestamp?: string }).serverTimestamp };
    },
    onSuccess: async (res) => {
      setSyncResult(
        `Synced at ${res.serverTimestamp ?? new Date().toISOString()} (${res.pushRes.receipts.length} pushed)`,
      );
      await queryClient.invalidateQueries();
    },
    onError: (err) => {
      setSyncResult(err instanceof Error ? err.message : 'Sync failed');
    },
  });

  const revokeSessionMutation = useMutation({
    mutationFn: (id: string) => client.revokeAuthSession(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['auth-sessions'] }),
  });

  const removeDeviceMutation = useMutation({
    mutationFn: (id: string) => client.removeDevice(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['devices'] }),
  });

  return (
    <AppShell>
      <div className="mx-auto max-w-3xl space-y-6">
        <div>
          <h1 className="text-[22px] font-bold tracking-tight text-[#161B22]">
            Profile &amp; Cross-Device Sync
          </h1>
          <p className="mt-1 text-[13px] text-[#57606A]">
            Manage your identity, timezone, active sessions, and connected devices.
          </p>
        </div>

        {/* Valor Identity Hero */}
        <Card className="border-[#E5E8EB] bg-white">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <ValorCrest crest={rank.crest} size={56} unlocked />
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-[18px] font-bold text-[#161B22]">
                    {(meQuery.data?.data?.profile?.displayName ?? displayName) || 'Your Profile'}
                  </h2>
                  <Badge tone="green">
                    Rank {rank.tier} · {rank.title}
                  </Badge>
                </div>
                <p className="mt-0.5 text-[12px] text-[#57606A]">
                  {meQuery.data?.data?.email ?? ''}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-5 text-right tabular-nums">
              <div>
                <p className="text-[11px] text-[#8B949E]">Total</p>
                <p className="text-[15px] font-bold text-[#161B22]">{formatDuration(totalSeconds)}</p>
              </div>
              <div>
                <p className="text-[11px] text-[#8B949E]">Streak</p>
                <p className="text-[15px] font-bold text-[#161B22]">
                  {overviewQuery.data?.data?.streak.currentStreak ?? 0}d
                </p>
              </div>
              <div>
                <p className="text-[11px] text-[#8B949E]">Crests</p>
                <p className="text-[15px] font-bold text-[#2D6A43]">{unlockedCount}</p>
              </div>
            </div>
          </div>
        </Card>

        {meQuery.isLoading && !meQuery.data ? (
          <SkeletonCard />
        ) : meQuery.isError && !meQuery.data ? (
          <ErrorState message="Failed to load profile." onRetry={() => meQuery.refetch()} />
        ) : (
          <Card>
            <CardHeader title="Personal Identity" subtitle={meQuery.data?.data?.email} />
            <form
              onSubmit={(e) => {
                e.preventDefault();
                saveProfileMutation.mutate();
              }}
              className="mt-4 space-y-4"
            >
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Input
                  label="Display Name"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  required
                />
                <Input
                  label="Username"
                  placeholder="doston_dev"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-[12px] font-medium text-[#161B22]">Timezone (IANA)</label>
                  <button
                    type="button"
                    onClick={() => setTimezone(browserTimezone)}
                    className="inline-flex items-center gap-1 rounded-full border border-[#C8E6CE] bg-[#EAF5ED] px-2.5 py-0.5 text-[11px] font-medium text-[#2D6A43] hover:bg-[#DCF0E2] cursor-pointer"
                  >
                    <Globe className="h-3 w-3" />
                    Use Browser Timezone ({browserTimezone})
                  </button>
                </div>
                <Input
                  value={timezone}
                  onChange={(e) => setTimezone(e.target.value)}
                  hint="Used for streak boundaries and midnight session splitting."
                />
                <div className="flex flex-wrap gap-1.5">
                  {COMMON_TIMEZONES.map((tz) => (
                    <button
                      key={tz}
                      type="button"
                      onClick={() => setTimezone(tz)}
                      className={`rounded-full border px-2.5 py-1 text-[11px] font-medium cursor-pointer transition-colors ${
                        timezone === tz
                          ? 'border-[#4F9A66] bg-[#EAF5ED] text-[#2D6A43]'
                          : 'border-[#E5E8EB] bg-white text-[#57606A] hover:bg-[#F7F8FA]'
                      }`}
                    >
                      {tz}
                    </button>
                  ))}
                </div>
              </div>
              <Textarea
                label="Bio"
                placeholder="What skills are you pursuing?"
                value={bio}
                onChange={(e) => setBio(e.target.value)}
              />

              {errorMsg ? <p className="text-[12px] text-[#DC2626]">{errorMsg}</p> : null}
              {saveMessage ? <p className="text-[12px] text-[#2D6A43]">{saveMessage}</p> : null}

              <div className="flex justify-end">
                <Button type="submit" loading={saveProfileMutation.isPending}>
                  Save Profile
                </Button>
              </div>
            </form>
          </Card>
        )}

        {/* Sync Status */}
        <Card>
          <CardHeader
            title="Synchronization"
            subtitle={`Offline mutation queue: ${pendingQueueCount} pending`}
            action={
              <Button
                variant="secondary"
                size="sm"
                loading={syncMutation.isPending}
                onClick={() => syncMutation.mutate()}
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Sync Now
              </Button>
            }
          />
          {syncResult ? (
            <p className="mt-3 text-[12px] text-[#2D6A43]">{syncResult}</p>
          ) : null}
        </Card>

        {/* Registered Devices */}
        <Card>
          <CardHeader title="Registered Devices" />
          <div className="mt-4 divide-y divide-[#EEF1F4]">
            {(devicesQuery.data?.data ?? []).map((dev) => (
              <div key={dev.id} className="flex items-center justify-between gap-3 py-3">
                <div className="flex items-center gap-3">
                  {dev.platform === 'WEB' ? (
                    <Laptop className="h-4 w-4 text-[#57606A]" />
                  ) : (
                    <Smartphone className="h-4 w-4 text-[#4F9A66]" />
                  )}
                  <div>
                    <p className="text-[13px] font-medium text-[#161B22]">
                      {dev.name} <Badge className="ml-1.5">{dev.platform}</Badge>
                    </p>
                    <p className="text-[11px] text-[#8B949E] tabular-nums">
                      Last seen {formatRelativeDateTime(dev.lastSeenAt)}
                    </p>
                  </div>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  className="text-[#DC2626] hover:bg-[#FEF2F2]"
                  onClick={() => removeDeviceMutation.mutate(dev.id)}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>
            ))}
          </div>
        </Card>

        {/* Active Auth Sessions */}
        <Card>
          <CardHeader title="Active Auth Sessions" icon={<Shield className="h-4 w-4" />} />
          <div className="mt-4 divide-y divide-[#EEF1F4]">
            {(sessionsQuery.data?.data ?? []).map((s) => (
              <div key={s.id} className="flex items-center justify-between gap-3 py-3">
                <div>
                  <p className="text-[13px] font-medium text-[#161B22]">
                    {s.device?.name ?? 'Browser / API Session'}{' '}
                    {s.isCurrent ? <Badge tone="green">Current</Badge> : null}
                  </p>
                  <p className="text-[11px] text-[#8B949E] tabular-nums">
                    Last used {formatRelativeDateTime(s.lastUsedAt)} · {s.ipAddress ?? 'Unknown IP'}
                  </p>
                </div>
                {!s.isCurrent ? (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => revokeSessionMutation.mutate(s.id)}
                  >
                    Revoke
                  </Button>
                ) : null}
              </div>
            ))}
          </div>
        </Card>
      </div>
    </AppShell>
  );
}
