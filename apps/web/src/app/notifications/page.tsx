'use client';

import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, BellRing, CheckCheck } from 'lucide-react';
import { formatRelativeDateTime } from '@10k-soat/design-tokens';
import {
  getWebNotificationPermission,
  requestWebNotificationPermission,
  showWebNotification,
  type WebPermissionLabel,
} from '@/lib/local-reminders';
import { useApi } from '@/providers/app-providers';
import { AppShell } from '@/components/layout/app-shell';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState, ErrorState, SkeletonRows } from '@/components/ui/states';

export default function NotificationsPage() {
  const queryClient = useQueryClient();
  const { client, hydrated, hasToken } = useApi();
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [permission, setPermission] = useState<WebPermissionLabel>('default');
  const [reminderMsg, setReminderMsg] = useState('');

  useEffect(() => {
    setPermission(getWebNotificationPermission());
  }, []);

  const query = useQuery({
    queryKey: ['notifications', { unreadOnly }],
    queryFn: () => client.listNotifications({ limit: 50, unreadOnly: unreadOnly || undefined }),
    enabled: hydrated && hasToken,
  });

  const markOneMutation = useMutation({
    mutationFn: (id: string) => client.markNotificationRead(id),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['notifications'] }),
        queryClient.invalidateQueries({ queryKey: ['notifications-unread'] }),
      ]);
    },
  });

  const markAllMutation = useMutation({
    mutationFn: () => client.markAllNotificationsRead(),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['notifications'] }),
        queryClient.invalidateQueries({ queryKey: ['notifications-unread'] }),
      ]);
    },
  });

  const items = query.data?.data?.items ?? [];
  const unreadCount = query.data?.data?.unreadCount ?? 0;

  const handleEnable = async () => {
    const next = await requestWebNotificationPermission();
    setPermission(next);
    setReminderMsg(
      next === 'granted'
        ? 'Browser reminders enabled for timed tasks & focus completions.'
        : 'Permission blocked in browser settings.',
    );
  };

  const handleTest = async () => {
    const next = await requestWebNotificationPermission();
    setPermission(next);
    if (next === 'granted') {
      showWebNotification('10K SOAT Reminders Active', 'Scheduled tasks will alert you right here.');
      setReminderMsg('Test browser notification sent!');
    } else {
      setReminderMsg('Please allow notifications in your browser first.');
    }
  };

  return (
    <AppShell>
      <div className="mx-auto max-w-3xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-[22px] font-bold tracking-tight text-[#161B22]">Notifications</h1>
            <p className="mt-1 text-[13px] text-[#57606A]">
              Milestone alerts, unlocked achievements, and timed task reminders.
            </p>
          </div>
          {unreadCount > 0 ? (
            <Button
              variant="secondary"
              size="sm"
              loading={markAllMutation.isPending}
              onClick={() => markAllMutation.mutate()}
            >
              <CheckCheck className="h-4 w-4" />
              Mark all read ({unreadCount})
            </Button>
          ) : null}
        </div>

        {/* Browser Push & Task Reminders Card */}
        <Card>
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <BellRing className="h-4 w-4 text-[#4F9A66]" />
                <h2 className="text-[14px] font-semibold text-[#161B22]">
                  Browser Task &amp; Timer Reminders
                </h2>
                <Badge
                  tone={
                    permission === 'granted'
                      ? 'green'
                      : permission === 'denied'
                        ? 'danger'
                        : 'amber'
                  }
                >
                  {permission === 'granted'
                    ? 'Enabled'
                    : permission === 'denied'
                      ? 'Blocked'
                      : permission === 'unsupported'
                        ? 'Unsupported'
                        : 'Off'}
                </Badge>
              </div>
              <p className="text-[12px] text-[#57606A]">
                Get local chime &amp; desktop alerts when a scheduled task arrives or a timer completes — zero extra server load.
              </p>
              {reminderMsg ? (
                <p className="text-[12px] font-medium text-[#2D6A43]">{reminderMsg}</p>
              ) : null}
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {permission !== 'granted' && permission !== 'unsupported' ? (
                <Button size="sm" onClick={() => void handleEnable()}>
                  Enable Reminders
                </Button>
              ) : null}
              <Button size="sm" variant="secondary" onClick={() => void handleTest()}>
                Send Test Alert
              </Button>
            </div>
          </div>
        </Card>

        <div className="flex gap-1 rounded-lg border border-[#E5E8EB] bg-white p-1 w-fit">
          <button
            type="button"
            onClick={() => setUnreadOnly(false)}
            className={`rounded-md px-3 py-1 text-[12px] font-medium cursor-pointer ${
              !unreadOnly ? 'bg-[#EAF5ED] text-[#2D6A43]' : 'text-[#57606A]'
            }`}
          >
            All
          </button>
          <button
            type="button"
            onClick={() => setUnreadOnly(true)}
            className={`rounded-md px-3 py-1 text-[12px] font-medium cursor-pointer ${
              unreadOnly ? 'bg-[#EAF5ED] text-[#2D6A43]' : 'text-[#57606A]'
            }`}
          >
            Unread ({unreadCount})
          </button>
        </div>

        <Card padding={false}>
          {query.isLoading && !query.data ? (
            <div className="p-5">
              <SkeletonRows count={4} />
            </div>
          ) : query.isError && !query.data ? (
            <div className="p-5">
              <ErrorState message="Failed to load notifications." onRetry={() => query.refetch()} />
            </div>
          ) : items.length === 0 ? (
            <div className="p-5">
              <EmptyState
                icon={<Bell className="h-5 w-5" />}
                title="You're all caught up"
                description="Milestone and achievement notifications will appear here as you practice."
              />
            </div>
          ) : (
            <div className="divide-y divide-[#EEF1F4]">
              {items.map((n) => (
                <div
                  key={n.id}
                  className={`flex items-start justify-between gap-4 px-5 py-4 ${
                    n.readAt ? 'bg-white' : 'bg-[#EAF5ED]/35'
                  }`}
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2">
                      {!n.readAt ? (
                        <span className="h-2 w-2 rounded-full bg-[#4F9A66] shrink-0" />
                      ) : null}
                      <span className="text-[13px] font-semibold text-[#161B22]">{n.title}</span>
                      <Badge tone={n.readAt ? 'neutral' : 'green'}>
                        {n.type.replace('_', ' ')}
                      </Badge>
                    </div>
                    <p className="text-[13px] text-[#57606A]">{n.body}</p>
                    <p className="text-[11px] text-[#8B949E] tabular-nums">
                      {formatRelativeDateTime(n.createdAt)}
                    </p>
                  </div>
                  {!n.readAt ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => markOneMutation.mutate(n.id)}
                    >
                      Mark read
                    </Button>
                  ) : null}
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </AppShell>
  );
}
