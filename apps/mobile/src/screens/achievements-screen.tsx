import React from 'react';
import { FlatList, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import Ionicons from '@expo/vector-icons/Ionicons';
import { mobileApiClient } from '@/lib/api';
import { colors, spacing } from '@/theme';
import { ThemedText } from '@/components/themed-text';
import { Card } from '@/components/card';
import { Badge } from '@/components/badge';
import { ErrorState, LoadingState } from '@/components/states';

export function AchievementsScreen() {
  const query = useQuery({
    queryKey: ['achievements'],
    queryFn: () => mobileApiClient.listAchievements(),
  });

  const list = query.data?.data ?? [];

  return (
    <FlatList
      data={list}
      keyExtractor={(item) => item.id}
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={{ padding: spacing.base, gap: spacing.sm, paddingBottom: spacing.xxl }}
      ListHeaderComponent={
        query.isLoading ? (
          <LoadingState />
        ) : query.isError ? (
          <ErrorState onRetry={() => query.refetch()} />
        ) : undefined
      }
      renderItem={({ item }) => (
        <Card style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, opacity: item.unlocked ? 1 : 0.72 }}>
          <View
            style={{
              width: 38,
              height: 38,
              borderRadius: 19,
              backgroundColor: item.unlocked ? colors.green50 : colors.bgSubtle,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Ionicons
              name={item.unlocked ? 'checkmark-circle' : 'lock-closed-outline'}
              size={20}
              color={item.unlocked ? colors.green500 : colors.textMuted}
            />
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <ThemedText variant="bodyMedium" style={{ fontWeight: '600' }}>
                {item.name}
              </ThemedText>
              <Badge label={item.category} tone={item.unlocked ? 'green' : 'neutral'} />
            </View>
            <ThemedText variant="caption">{item.description}</ThemedText>
          </View>
        </Card>
      )}
    />
  );
}
