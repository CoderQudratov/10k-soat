import React, { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { formatDuration, formatLocalDateKey } from '@10k-soat/design-tokens';
import { mobileApiClient } from '@/lib/api';
import { colors, spacing, tabularNums } from '@/theme';
import { ThemedText } from '@/components/themed-text';
import { Card } from '@/components/card';
import { Badge } from '@/components/badge';
import { ActivityHeatmap } from '@/components/activity-heatmap';
import { ErrorState, LoadingState } from '@/components/states';

export function CalendarScreen() {
  const params = useLocalSearchParams<{ date?: string }>();
  const [selectedDate, setSelectedDate] = useState(() => formatLocalDateKey());

  useEffect(() => {
    if (params.date && /^\d{4}-\d{2}-\d{2}$/.test(params.date)) {
      setSelectedDate(params.date);
    }
  }, [params.date]);

  const heatmapQuery = useQuery({
    queryKey: ['calendar-heatmap', 'mobile'],
    queryFn: () => mobileApiClient.getCalendarHeatmap(),
  });

  const dayQuery = useQuery({
    queryKey: ['calendar-day', selectedDate],
    queryFn: () => mobileApiClient.getCalendarDay(selectedDate),
    enabled: Boolean(selectedDate),
  });

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={{ padding: spacing.base, gap: spacing.md, paddingBottom: spacing.xxl }}
    >
      <Card style={{ gap: spacing.sm }}>
        <ThemedText variant="headline">Practice Heatmap</ThemedText>
        <ThemedText variant="micro">Tap any square to inspect that date</ThemedText>
        {heatmapQuery.isLoading && !heatmapQuery.data ? (
          <LoadingState />
        ) : (
          <ActivityHeatmap
            days={heatmapQuery.data?.data?.days ?? []}
            weeks={26}
            selectedDate={selectedDate}
            onSelectDate={setSelectedDate}
          />
        )}
      </Card>

      <Card style={{ gap: spacing.sm }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <ThemedText variant="headline">{selectedDate}</ThemedText>
          <Badge
            label={formatDuration(dayQuery.data?.data?.summary.totalFocusedSeconds ?? 0)}
            tone="green"
          />
        </View>

        {dayQuery.isLoading && !dayQuery.data ? (
          <LoadingState />
        ) : dayQuery.isError && !dayQuery.data ? (
          <ErrorState onRetry={() => dayQuery.refetch()} />
        ) : (dayQuery.data?.data?.sessions ?? []).length === 0 ? (
          <ThemedText variant="subhead">No completed sessions on this day.</ThemedText>
        ) : (
          (dayQuery.data?.data?.sessions ?? []).map((s) => (
            <View
              key={s.id}
              style={{
                flexDirection: 'row',
                justifyContent: 'space-between',
                paddingVertical: spacing.xs,
                borderBottomWidth: 1,
                borderBottomColor: colors.borderSubtle,
              }}
            >
              <ThemedText variant="body">{s.notes || s.mode.replace('_', ' ')}</ThemedText>
              <ThemedText variant="caption" style={tabularNums}>
                {formatDuration(s.focusedSeconds)}
              </ThemedText>
            </View>
          ))
        )}
      </Card>
    </ScrollView>
  );
}
