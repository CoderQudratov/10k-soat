import React from 'react';
import { FlatList, Pressable, RefreshControl, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useInfiniteQuery } from '@tanstack/react-query';
import { formatDuration, formatRelativeDateTime } from '@10k-soat/design-tokens';
import { mobileApiClient } from '@/lib/api';
import { colors, spacing } from '@/theme';
import { ThemedText } from '@/components/themed-text';
import { Card } from '@/components/card';
import { Badge } from '@/components/badge';
import { Button } from '@/components/button';
import { EmptyState, ErrorState, LoadingState } from '@/components/states';

export function SessionHistoryScreen() {
  const router = useRouter();

  const query = useInfiniteQuery({
    queryKey: ['sessions', 'mobile'],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) => mobileApiClient.listSessions({ cursor: pageParam, limit: 20 }),
    getNextPageParam: (last) => (last.meta?.hasMore ? (last.meta.nextCursor ?? undefined) : undefined),
  });

  const items = query.data?.pages.flatMap((p) => p.data) ?? [];

  return (
    <FlatList
      data={items}
      keyExtractor={(item) => item.id}
      contentInsetAdjustmentBehavior="automatic"
      refreshControl={
        <RefreshControl refreshing={query.isRefetching} onRefresh={() => { void query.refetch(); }} />
      }
      contentContainerStyle={{ padding: spacing.base, gap: spacing.sm, paddingBottom: spacing.xxl }}
      ListHeaderComponent={
        <View style={{ gap: spacing.sm, marginBottom: spacing.xs }}>
          <Button
            title="+ Add Manual Session"
            variant="secondary"
            onPress={() => router.push('/modals/add-session')}
          />
          {query.isLoading && items.length === 0 ? <LoadingState /> : null}
          {query.isError && items.length === 0 ? <ErrorState onRetry={() => query.refetch()} /> : null}
        </View>
      }
      ListEmptyComponent={
        !query.isLoading && !query.isError ? (
          <EmptyState
            title="No sessions yet"
            description="Start a focus timer or log a completed practice block."
          />
        ) : undefined
      }
      ListFooterComponent={
        query.hasNextPage ? (
          <Button
            title="Load More"
            variant="secondary"
            loading={query.isFetchingNextPage}
            onPress={() => query.fetchNextPage()}
            style={{ marginTop: spacing.sm }}
          />
        ) : undefined
      }
      renderItem={({ item, index }) => {
        const skillName = item.userSkill?.customName ?? item.userSkill?.skill.name ?? 'Skill';
        return (
          <Pressable onPress={() => router.push(`/sessions/${item.id}`)}>
            <Card style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.sm }}>
              <View style={{ flex: 1, gap: 2 }}>
                <ThemedText variant="bodyMedium" numberOfLines={1} style={{ fontWeight: '600' }}>
                  #{items.length - index} {skillName}
                </ThemedText>
                <ThemedText variant="micro" style={{ color: colors.textSecondary }}>
                  {item.mode.replace('_', ' ')} · {formatRelativeDateTime(item.startedAt)}
                </ThemedText>
              </View>
              <Badge label={formatDuration(item.focusedSeconds)} tone="green" />
            </Card>
          </Pressable>
        );
      }}
    />
  );
}
