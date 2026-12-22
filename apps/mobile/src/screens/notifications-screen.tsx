import React, { useEffect, useState } from 'react';
import { FlatList, Pressable, RefreshControl, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { formatRelativeDateTime } from '@10k-soat/design-tokens';
import { mobileApiClient } from '@/lib/api';
import {
  getMobileNotificationPermission,
  requestMobileNotificationPermission,
  sendMobileTestNotification,
  type PermissionLabel,
} from '@/lib/local-reminders';
import { colors, radius, spacing } from '@/theme';
import { ThemedText } from '@/components/themed-text';
import { Card } from '@/components/card';
import { Badge } from '@/components/badge';
import { Button } from '@/components/button';
import { EmptyState, ErrorState, LoadingState } from '@/components/states';

export function NotificationsScreen() {
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const [permission, setPermission] = useState<PermissionLabel>('undetermined');
  const [feedback, setFeedback] = useState('');

  useEffect(() => {
    void getMobileNotificationPermission().then(setPermission);
  }, []);

  const query = useQuery({
    queryKey: ['notifications', 'mobile'],
    queryFn: () => mobileApiClient.listNotifications({ limit: 50 }),
  });

  const markAllMutation = useMutation({
    mutationFn: () => mobileApiClient.markAllNotificationsRead(),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ['notifications'] }),
        queryClient.invalidateQueries({ queryKey: ['notifications-unread'] }),
      ]),
  });

  const markOneMutation = useMutation({
    mutationFn: (id: string) => mobileApiClient.markNotificationRead(id),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ['notifications'] }),
        queryClient.invalidateQueries({ queryKey: ['notifications-unread'] }),
      ]),
  });

  const allItems = query.data?.data?.items ?? [];
  const unreadCount = query.data?.data?.unreadCount ?? 0;
  const items = filter === 'unread' ? allItems.filter((n) => !n.readAt) : allItems;

  const handleEnable = async () => {
    const next = await requestMobileNotificationPermission();
    setPermission(next);
    setFeedback(
      next === 'granted'
        ? 'Reminders enabled on this device.'
        : 'Permission denied. Enable notifications in phone Settings.',
    );
  };

  const handleTest = async () => {
    const ok = await sendMobileTestNotification();
    setPermission(await getMobileNotificationPermission());
    setFeedback(
      ok
        ? 'Test notification sent!'
        : 'Allow notifications first to receive task and timer alerts.',
    );
  };

  return (
    <FlatList
      data={items}
      keyExtractor={(item) => item.id}
      contentInsetAdjustmentBehavior="automatic"
      refreshControl={
        <RefreshControl
          refreshing={query.isRefetching && !query.isLoading}
          onRefresh={() => {
            void query.refetch();
          }}
        />
      }
      contentContainerStyle={{ padding: spacing.base, gap: spacing.sm, paddingBottom: spacing.xxl }}
      ListHeaderComponent={
        <View style={{ gap: spacing.sm }}>
          {/* Device Reminders & Push Card */}
          <Card style={{ gap: spacing.sm }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs, flex: 1 }}>
                <Ionicons name="notifications-outline" size={18} color={colors.green700} />
                <ThemedText variant="headline">Device Task Reminders</ThemedText>
              </View>
              <Badge
                label={permission === 'granted' ? 'Enabled' : permission === 'denied' ? 'Blocked' : 'Off'}
                tone={permission === 'granted' ? 'green' : permission === 'denied' ? 'danger' : 'amber'}
              />
            </View>
            <ThemedText variant="caption" style={{ color: colors.textSecondary }}>
              Scheduled tasks and focus timers notify you directly on this phone — even offline.
            </ThemedText>
            <View style={{ flexDirection: 'row', gap: spacing.xs }}>
              {permission !== 'granted' ? (
                <View style={{ flex: 1 }}>
                  <Button title="Enable Reminders" size="sm" onPress={() => void handleEnable()} />
                </View>
              ) : null}
              <View style={{ flex: 1 }}>
                <Button
                  title="Send Test Alert"
                  variant="secondary"
                  size="sm"
                  onPress={() => void handleTest()}
                />
              </View>
            </View>
            {feedback ? (
              <ThemedText variant="micro" style={{ color: colors.green700 }}>
                {feedback}
              </ThemedText>
            ) : null}
          </Card>

          {/* All / Unread Segmented Bar */}
          <View
            style={{
              flexDirection: 'row',
              backgroundColor: colors.bgSubtle,
              borderRadius: radius.md,
              borderCurve: 'continuous',
              padding: 4,
              gap: 4,
            }}
          >
            {(['all', 'unread'] as const).map((key) => {
              const active = filter === key;
              return (
                <Pressable
                  key={key}
                  onPress={() => setFilter(key)}
                  style={{
                    flex: 1,
                    minHeight: 36,
                    borderRadius: radius.sm + 2,
                    backgroundColor: active ? colors.bgSurface : 'transparent',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <ThemedText
                    variant="caption"
                    style={{
                      fontWeight: active ? '700' : '500',
                      color: active ? colors.textPrimary : colors.textSecondary,
                    }}
                  >
                    {key === 'all' ? `All (${allItems.length})` : `Unread (${unreadCount})`}
                  </ThemedText>
                </Pressable>
              );
            })}
          </View>

          {unreadCount > 0 ? (
            <Button
              title={`Mark all read (${unreadCount})`}
              variant="secondary"
              size="sm"
              loading={markAllMutation.isPending}
              onPress={() => markAllMutation.mutate()}
            />
          ) : null}
          {query.isLoading && allItems.length === 0 ? <LoadingState /> : null}
          {query.isError && allItems.length === 0 ? <ErrorState onRetry={() => query.refetch()} /> : null}
        </View>
      }
      ListEmptyComponent={
        !query.isLoading && !query.isError ? (
          <EmptyState
            icon="notifications-outline"
            title={filter === 'unread' ? 'No unread alerts' : 'All caught up'}
            description="Milestones, achievements, and goal alerts will appear here."
          />
        ) : undefined
      }
      renderItem={({ item }) => (
        <Card
          style={{
            gap: spacing.xs,
            backgroundColor: item.readAt ? colors.bgSurface : colors.green50,
          }}
        >
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.xs }}>
            <ThemedText variant="bodyMedium" style={{ fontWeight: '600', flex: 1 }}>
              {item.title}
            </ThemedText>
            <Badge label={item.readAt ? 'Read' : 'New'} tone={item.readAt ? 'neutral' : 'green'} />
          </View>
          <ThemedText variant="subhead">{item.body}</ThemedText>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <ThemedText variant="micro">{formatRelativeDateTime(item.createdAt)}</ThemedText>
            {!item.readAt ? (
              <Button
                title="Mark Read"
                variant="subtle"
                size="sm"
                onPress={() => markOneMutation.mutate(item.id)}
              />
            ) : null}
          </View>
        </Card>
      )}
    />
  );
}
