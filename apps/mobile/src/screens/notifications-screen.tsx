import React from 'react';
import { FlatList, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { formatRelativeDateTime } from '@10k-soat/design-tokens';
import { mobileApiClient } from '@/lib/api';
import { colors, spacing } from '@/theme';
import { ThemedText } from '@/components/themed-text';
import { Card } from '@/components/card';
import { Badge } from '@/components/badge';
import { Button } from '@/components/button';
import { EmptyState, ErrorState, LoadingState } from '@/components/states';

export function NotificationsScreen() {
  const queryClient = useQueryClient();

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

  const items = query.data?.data?.items ?? [];
  const unreadCount = query.data?.data?.unreadCount ?? 0;

  return (
    <FlatList
      data={items}
      keyExtractor={(item) => item.id}
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={{ padding: spacing.base, gap: spacing.sm, paddingBottom: spacing.xxl }}
      ListHeaderComponent={
        <View style={{ gap: spacing.sm }}>
          {unreadCount > 0 ? (
            <Button
              title={`Mark all read (${unreadCount})`}
              variant="secondary"
              size="sm"
              loading={markAllMutation.isPending}
              onPress={() => markAllMutation.mutate()}
            />
          ) : null}
          {query.isLoading ? <LoadingState /> : null}
          {query.isError ? <ErrorState onRetry={() => query.refetch()} /> : null}
        </View>
      }
      ListEmptyComponent={
        !query.isLoading && !query.isError ? (
          <EmptyState
            icon="notifications-outline"
            title="All caught up"
            description="Milestones and achievement alerts will appear here."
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
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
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
