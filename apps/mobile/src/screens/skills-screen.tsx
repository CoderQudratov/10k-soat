import React, { useMemo, useState } from 'react';
import { FlatList, Pressable, RefreshControl, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { formatDuration } from '@10k-soat/design-tokens';
import { mobileApiClient } from '@/lib/api';
import { useMobileAuth } from '@/lib/auth-context';
import { colors, spacing, tabularNums } from '@/theme';
import { ThemedText } from '@/components/themed-text';
import { Card } from '@/components/card';
import { Badge } from '@/components/badge';
import { Button } from '@/components/button';
import { Input } from '@/components/input';
import { ProgressBar } from '@/components/progress-bar';
import { EmptyState, ErrorState, LoadingState } from '@/components/states';

export function SkillsScreen() {
  const router = useRouter();
  const { hasToken } = useMobileAuth();
  const [search, setSearch] = useState('');

  const skillsQuery = useQuery({
    queryKey: ['skills'],
    queryFn: () => mobileApiClient.listUserSkills(),
    enabled: hasToken,
  });

  const filtered = useMemo(() => {
    const list = skillsQuery.data?.data ?? [];
    const q = search.trim().toLowerCase();
    return list.filter((s) => !q || s.displayName.toLowerCase().includes(q));
  }, [skillsQuery.data, search]);

  if (!hasToken) {
    return (
      <View style={{ flex: 1, padding: spacing.base, justifyContent: 'center' }}>
        <EmptyState
          title="Sign in required"
          description="Sign in to manage your tracked skills and custom targets."
          actionTitle="Sign In"
          onAction={() => router.push('/auth/login')}
        />
      </View>
    );
  }

  return (
    <FlatList
      data={filtered}
      keyExtractor={(item) => item.id}
      contentInsetAdjustmentBehavior="automatic"
      refreshControl={
        <RefreshControl
          refreshing={skillsQuery.isRefetching}
          onRefresh={() => {
            void skillsQuery.refetch();
          }}
        />
      }
      contentContainerStyle={{ padding: spacing.base, gap: spacing.md, paddingBottom: spacing.xxl }}
      ListHeaderComponent={
        <View style={{ gap: spacing.md }}>
          <View style={{ flexDirection: 'row', gap: spacing.sm, alignItems: 'center' }}>
            <View style={{ flex: 1 }}>
              <Input
                placeholder="Search skills..."
                value={search}
                onChangeText={setSearch}
              />
            </View>
            <Button
              title="+ New"
              size="md"
              onPress={() => router.push('/modals/create-skill')}
            />
          </View>
          {skillsQuery.isLoading && filtered.length === 0 ? <LoadingState message="Loading skills..." /> : null}
          {skillsQuery.isError && filtered.length === 0 ? (
            <ErrorState message="Could not load skills." onRetry={() => skillsQuery.refetch()} />
          ) : null}
        </View>
      }
      ListEmptyComponent={
        !skillsQuery.isLoading && !skillsQuery.isError ? (
          <EmptyState
            title="No skills tracked yet"
            description="Create a skill with a customizable target between 1 and 100,000 hours."
            actionTitle="Create First Skill"
            onAction={() => router.push('/modals/create-skill')}
          />
        ) : undefined
      }
      renderItem={({ item }) => (
        <Pressable onPress={() => router.push(`/skills/${item.id}`)}>
          <Card style={{ gap: spacing.sm }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <ThemedText variant="headline">{item.displayName}</ThemedText>
              <Badge label={`Lv.${item.mastery.currentLevel} ${item.mastery.levelTitle}`} tone="green" />
            </View>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <ThemedText variant="caption" style={tabularNums}>
                {formatDuration(item.totalFocusedSeconds)} / {item.targetHours.toLocaleString()}h
              </ThemedText>
              <ThemedText variant="caption" style={[{ color: colors.green700, fontWeight: '600' }, tabularNums]}>
                {item.mastery.progressPercent.toFixed(1)}%
              </ThemedText>
            </View>
            <ProgressBar percent={item.mastery.progressPercent} color={item.colorHex ?? colors.green500} />
          </Card>
        </Pressable>
      )}
    />
  );
}
