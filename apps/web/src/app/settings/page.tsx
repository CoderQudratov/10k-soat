'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Mail, ShieldAlert } from 'lucide-react';
import type { FocusMode } from '@10k-soat/contracts';
import { useApi } from '@/providers/app-providers';
import { AppShell } from '@/components/layout/app-shell';
import { Card, CardHeader } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/input';
import { ErrorState, SkeletonCard } from '@/components/ui/states';

export default function SettingsPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { client, hydrated, hasToken, refreshTokenPresence, submitOffline } = useApi();

  const [defaultFocusMode, setDefaultFocusMode] = useState<FocusMode>('POMODORO');
  const [pomodoroWorkMinutes, setPomodoroWorkMinutes] = useState('25');
  const [pomodoroBreakMinutes, setPomodoroBreakMinutes] = useState('5');
  const [deepWorkMinutes, setDeepWorkMinutes] = useState('50');
  const [dailyTargetMinutes, setDailyTargetMinutes] = useState('60');
  const [weekStartsOn, setWeekStartsOn] = useState('1');
  const [notificationsEnabled, setNotificationsEnabled] = useState(true);
  const [pushNotificationsEnabled, setPushNotificationsEnabled] = useState(true);
  const [emailDigestEnabled, setEmailDigestEnabled] = useState(false);

  const [verifyToken, setVerifyToken] = useState('');
  const [verifyStatus, setVerifyStatus] = useState('');
  const [saveMessage, setSaveMessage] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  const meQuery = useQuery({
    queryKey: ['me'],
    queryFn: () => client.getMe(),
    enabled: hydrated && hasToken,
  });

  useEffect(() => {
    const s = meQuery.data?.data?.settings;
    if (!s) return;
    setDefaultFocusMode(s.defaultFocusMode);
    setPomodoroWorkMinutes(String(s.pomodoroWorkMinutes));
    setPomodoroBreakMinutes(String(s.pomodoroBreakMinutes));
    setDeepWorkMinutes(String(s.deepWorkMinutes));
    setDailyTargetMinutes(String(s.dailyTargetMinutes));
    setWeekStartsOn(String(s.weekStartsOn));
    setNotificationsEnabled(s.notificationsEnabled);
    setPushNotificationsEnabled(s.pushNotificationsEnabled);
    setEmailDigestEnabled(s.emailDigestEnabled);
  }, [meQuery.data]);

  const saveSettingsMutation = useMutation({
    networkMode: 'always',
    mutationFn: () => {
      const payload = {
        defaultFocusMode,
        pomodoroWorkMinutes: Math.max(5, Math.min(180, Number(pomodoroWorkMinutes) || 25)),
        pomodoroBreakMinutes: Math.max(1, Math.min(60, Number(pomodoroBreakMinutes) || 5)),
        deepWorkMinutes: Math.max(15, Math.min(240, Number(deepWorkMinutes) || 50)),
        dailyTargetMinutes: Math.max(5, Math.min(1440, Number(dailyTargetMinutes) || 60)),
        weekStartsOn: Number(weekStartsOn) || 1,
        notificationsEnabled,
        pushNotificationsEnabled,
        emailDigestEnabled,
      };
      return submitOffline(
        {
          clientMutationId: crypto.randomUUID(),
          operation: 'SETTINGS_UPDATE',
          clientTimestamp: new Date().toISOString(),
          payload,
        },
        () => client.updateSettings(payload),
      );
    },
    onSuccess: async (res) => {
      setSaveMessage(
        res.status === 'queued'
          ? 'Saved offline — will sync when reconnected.'
          : 'Settings saved.',
      );
      if (res.status !== 'queued') {
        await queryClient.invalidateQueries({ queryKey: ['me'] });
      }
    },
  });

  const requestVerifyMutation = useMutation({
    mutationFn: () => client.requestEmailVerification(),
    onSuccess: (res) => {
      if (res.data.tokenPreview) setVerifyToken(res.data.tokenPreview);
      setVerifyStatus('Verification token issued.');
    },
  });

  const confirmVerifyMutation = useMutation({
    mutationFn: () => client.confirmEmailVerification(verifyToken.trim()),
    onSuccess: async () => {
      setVerifyStatus('Email verified!');
      await queryClient.invalidateQueries({ queryKey: ['me'] });
    },
  });

  const logoutAllMutation = useMutation({
    mutationFn: () => client.logoutAll(),
    onSuccess: async () => {
      await queryClient.clear();
      await refreshTokenPresence();
      router.replace('/auth/login');
    },
  });

  const deleteAccountMutation = useMutation({
    mutationFn: () => client.deleteMe(),
    onSuccess: async () => {
      await queryClient.clear();
      await refreshTokenPresence();
      router.replace('/');
    },
  });

  const isVerified = Boolean(meQuery.data?.data?.emailVerifiedAt);

  return (
    <AppShell>
      <div className="mx-auto max-w-3xl space-y-6">
        <div>
          <h1 className="text-[22px] font-bold tracking-tight text-[#161B22]">Settings</h1>
          <p className="mt-1 text-[13px] text-[#57606A]">
            Configure timer presets, daily targets, notifications, and account security.
          </p>
        </div>

        {meQuery.isLoading && !meQuery.data ? (
          <SkeletonCard />
        ) : meQuery.isError && !meQuery.data ? (
          <ErrorState message="Failed to load settings." onRetry={() => meQuery.refetch()} />
        ) : (
          <>
            <Card>
              <CardHeader title="Focus Timer & Goal Defaults" />
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  saveSettingsMutation.mutate();
                }}
                className="mt-4 space-y-4"
              >
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <Select
                    label="Default Focus Mode"
                    value={defaultFocusMode}
                    onChange={(e) => setDefaultFocusMode(e.target.value as FocusMode)}
                  >
                    <option value="POMODORO">Pomodoro</option>
                    <option value="DEEP_WORK">Deep Work</option>
                    <option value="FLOWTIME">Flowtime</option>
                    <option value="STOPWATCH">Stopwatch</option>
                    <option value="CUSTOM">Custom</option>
                  </Select>
                  <Input
                    label="Daily Goal Target (Minutes)"
                    type="number"
                    min={5}
                    max={1440}
                    value={dailyTargetMinutes}
                    onChange={(e) => setDailyTargetMinutes(e.target.value)}
                  />
                  <Input
                    label="Pomodoro Work (Minutes)"
                    type="number"
                    min={5}
                    max={180}
                    value={pomodoroWorkMinutes}
                    onChange={(e) => setPomodoroWorkMinutes(e.target.value)}
                  />
                  <Input
                    label="Pomodoro Break (Minutes)"
                    type="number"
                    min={1}
                    max={60}
                    value={pomodoroBreakMinutes}
                    onChange={(e) => setPomodoroBreakMinutes(e.target.value)}
                  />
                  <Input
                    label="Deep Work Block (Minutes)"
                    type="number"
                    min={15}
                    max={240}
                    value={deepWorkMinutes}
                    onChange={(e) => setDeepWorkMinutes(e.target.value)}
                  />
                  <Select
                    label="Week Starts On"
                    value={weekStartsOn}
                    onChange={(e) => setWeekStartsOn(e.target.value)}
                  >
                    <option value="1">Monday</option>
                    <option value="0">Sunday</option>
                    <option value="6">Saturday</option>
                  </Select>
                </div>

                <div className="space-y-2 border-t border-[#EEF1F4] pt-4">
                  <p className="text-[12px] font-semibold text-[#161B22]">Notifications</p>
                  <label className="flex items-center gap-2.5 text-[13px] text-[#161B22]">
                    <input
                      type="checkbox"
                      checked={notificationsEnabled}
                      onChange={(e) => setNotificationsEnabled(e.target.checked)}
                      className="accent-[#4F9A66]"
                    />
                    In-app milestone &amp; achievement notifications
                  </label>
                  <label className="flex items-center gap-2.5 text-[13px] text-[#161B22]">
                    <input
                      type="checkbox"
                      checked={pushNotificationsEnabled}
                      onChange={(e) => setPushNotificationsEnabled(e.target.checked)}
                      className="accent-[#4F9A66]"
                    />
                    Mobile push notifications
                  </label>
                  <label className="flex items-center gap-2.5 text-[13px] text-[#161B22]">
                    <input
                      type="checkbox"
                      checked={emailDigestEnabled}
                      onChange={(e) => setEmailDigestEnabled(e.target.checked)}
                      className="accent-[#4F9A66]"
                    />
                    Weekly email progress digest
                  </label>
                </div>

                {saveMessage ? (
                  <p className="text-[12px] text-[#2D6A43]">{saveMessage}</p>
                ) : null}

                <div className="flex justify-end">
                  <Button type="submit" loading={saveSettingsMutation.isPending}>
                    Save Settings
                  </Button>
                </div>
              </form>
            </Card>

            {/* Email Verification */}
            <Card>
              <CardHeader
                title="Email Verification"
                icon={<Mail className="h-4 w-4" />}
                action={
                  <Badge tone={isVerified ? 'green' : 'amber'}>
                    {isVerified ? (
                      <>
                        <CheckCircle2 className="h-3 w-3" /> Verified
                      </>
                    ) : (
                      'Pending Verification'
                    )}
                  </Badge>
                }
              />
              {!isVerified ? (
                <div className="mt-4 space-y-3">
                  <Button
                    variant="secondary"
                    size="sm"
                    loading={requestVerifyMutation.isPending}
                    onClick={() => requestVerifyMutation.mutate()}
                  >
                    Send Verification Token
                  </Button>
                  <div className="flex gap-2">
                    <Input
                      placeholder="Paste verification token..."
                      value={verifyToken}
                      onChange={(e) => setVerifyToken(e.target.value)}
                    />
                    <Button
                      size="md"
                      disabled={!verifyToken.trim()}
                      loading={confirmVerifyMutation.isPending}
                      onClick={() => confirmVerifyMutation.mutate()}
                    >
                      Verify
                    </Button>
                  </div>
                  {verifyStatus ? <p className="text-[12px] text-[#2D6A43]">{verifyStatus}</p> : null}
                </div>
              ) : (
                <p className="mt-2 text-[13px] text-[#57606A]">
                  Your email ({meQuery.data?.data?.email}) is verified.
                </p>
              )}
            </Card>

            {/* Security & Danger Zone */}
            <Card className="border-[#FECACA]">
              <CardHeader
                title="Security & Account Lifecycle"
                icon={<ShieldAlert className="h-4 w-4 text-[#DC2626]" />}
              />
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                <Button
                  variant="secondary"
                  loading={logoutAllMutation.isPending}
                  onClick={() => logoutAllMutation.mutate()}
                >
                  Sign Out All Devices
                </Button>

                {!confirmDelete ? (
                  <Button
                    variant="danger"
                    onClick={() => setConfirmDelete(true)}
                  >
                    Delete Account
                  </Button>
                ) : (
                  <div className="flex items-center gap-2">
                    <Button
                      variant="danger"
                      loading={deleteAccountMutation.isPending}
                      onClick={() => deleteAccountMutation.mutate()}
                    >
                      Confirm Permanent Delete
                    </Button>
                    <Button variant="secondary" onClick={() => setConfirmDelete(false)}>
                      Cancel
                    </Button>
                  </div>
                )}
              </div>
            </Card>
          </>
        )}
      </div>
    </AppShell>
  );
}
