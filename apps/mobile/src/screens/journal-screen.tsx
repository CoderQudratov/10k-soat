import React from 'react';
import { FlatList, RefreshControl, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { formatRelativeDateTime } from '@10k-soat/design-tokens';
import { mobileApiClient } from '@/lib/api';
import { colors, spacing } from '@/theme';
import { ThemedText } from '@/components/themed-text';
import { Card } from '@/components/card';
import { Badge } from '@/components/badge';
import { Button } from '@/components/button';
import { EmptyState, ErrorState, LoadingState } from '@/components/states';

export function JournalScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();

  const query = useInfiniteQuery({
    queryKey: ['journals', 'mobile'],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) => mobileApiClient.listJournals({ cursor: pageParam, limit: 20 }),
    getNextPageParam: (last) => (last.meta?.hasMore ? (last.meta.nextCursor ?? undefined) : undefined),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => mobileApiClient.deleteJournal(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['journals'] }),
  });

  const entries = query.data?.pages.flatMap((p) => p.data) ?? [];

  return (
    <FlatList
      data={entries}
      keyExtractor={(item) => item.id}
      contentInsetAdjustmentBehavior="automatic"
      refreshControl={
        <RefreshControl refreshing={query.isRefetching} onRefresh={() => { void query.refetch(); }} />
      }
      contentContainerStyle={{ padding: spacing.base, gap: spacing.md, paddingBottom: spacing.xxl }}
      ListHeaderComponent={
        <View style={{ gap: spacing.sm }}>
          <Button title="+ New Journal Entry" onPress={() => router.push('/modals/create-journal')} />
          {query.isLoading && entries.length === 0 ? <LoadingState /> : null}
          {query.isError && entries.length === 0 ? <ErrorState onRetry={() => query.refetch()} /> : null}
        </View>
      }
      ListEmptyComponent={
        !query.isLoading && !query.isError ? (
          <EmptyState
            title="No journal notes yet"
            description="Record key insights and learning outcomes from your sessions."
          />
        ) : undefined
      }
      renderItem={({ item }) => (
        <Card style={{ gap: spacing.xs }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            {item.userSkill ? (
              <Badge label={item.userSkill.customName ?? item.userSkill.skill.name} tone="green" />
            ) : (
              <Badge label="General" />
            )}
            <ThemedText variant="micro">{formatRelativeDateTime(item.createdAt)}</ThemedText>
          </View>
          <ThemedText variant="headline">{item.title}</ThemedText>
          <ThemedText variant="body">{item.notes}</ThemedText>
          {item.outcomes ? (
            <ThemedText variant="caption" style={{ color: colors.green700 }}>
              Outcomes: {item.outcomes}
            </ThemedText>
          ) : null}
          <Button
            title="Delete"
            variant="subtle"
            size="sm"
            onPress={() => deleteMutation.mutate(item.id)}
            style={{ alignSelf: 'flex-end', marginTop: spacing.xs }}
          />
        </Card>
      )}
    />
  );
}
