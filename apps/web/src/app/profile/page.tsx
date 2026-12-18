'use client';

import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Laptop, RefreshCw, Shield, Smartphone, Trash2 } from 'lucide-react';
import { formatRelativeDateTime } from '@10k-soat/design-tokens';
import { getOrCreateWebDeviceIdentifier } from '@/lib/api';
import { useApi } from '@/providers/app-providers';
import { AppShell } from '@/components/layout/app-shell';
import { Card, CardHeader } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input, Textarea } from '@/components/ui/input';
import { ErrorState, SkeletonCard } from '@/components/ui/states';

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

        {meQuery.isLoading ? (
          <SkeletonCard />
        ) : meQuery.isError ? (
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
              <Input
                label="Timezone (IANA)"
                value={timezone}
                onChange={(e) => setTimezone(e.target.value)}
                hint="Used for streak boundaries and midnight session splitting."
              />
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
