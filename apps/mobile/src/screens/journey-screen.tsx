import React from 'react';
import { ScrollView, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { formatDuration } from '@10k-soat/design-tokens';
import { mobileApiClient } from '@/lib/api';
import { spacing, tabularNums } from '@/theme';
import { ThemedText } from '@/components/themed-text';
import { Card } from '@/components/card';
import { Badge } from '@/components/badge';
import { ProgressBar } from '@/components/progress-bar';
import { JourneyStepper } from '@/components/journey-stepper';
import { ErrorState, LoadingState } from '@/components/states';

export function JourneyScreen() {
  const overviewQuery = useQuery({
    queryKey: ['analytics-overview'],
    queryFn: () => mobileApiClient.getAnalyticsOverview(),
  });

  const skillsQuery = useQuery({
    queryKey: ['skills'],
    queryFn: () => mobileApiClient.listUserSkills(),
  });

  const totalHours = overviewQuery.data?.data?.totalFocusedHours ?? 0;

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={{ padding: spacing.base, gap: spacing.md, paddingBottom: spacing.xxl }}
    >
      {overviewQuery.isLoading && !overviewQuery.data ? (
        <LoadingState />
      ) : overviewQuery.isError && !overviewQuery.data ? (
        <ErrorState onRetry={() => overviewQuery.refetch()} />
      ) : (
        <>
          <Card style={{ gap: spacing.md }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <ThemedText variant="headline">10,000h Benchmark</ThemedText>
              <Badge label={formatDuration(overviewQuery.data?.data?.totalFocusedSeconds ?? 0)} tone="green" />
            </View>
            <ThemedText variant="micro">
              10,000 hours is a customizable tracking target, not a scientific guarantee of mastery.
            </ThemedText>
            <JourneyStepper totalHours={totalHours} />
          </Card>

          {(skillsQuery.data?.data ?? []).map((s) => (
            <Card key={s.id} style={{ gap: spacing.sm }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <ThemedText variant="headline">{s.displayName}</ThemedText>
                <Badge label={`Lv.${s.mastery.currentLevel} ${s.mastery.levelTitle}`} tone="green" />
              </View>
              <ThemedText variant="caption" style={tabularNums}>
                {formatDuration(s.totalFocusedSeconds)} / {s.targetHours.toLocaleString()}h (
                {s.mastery.progressPercent.toFixed(1)}%)
              </ThemedText>
              <ProgressBar percent={s.mastery.progressPercent} />
            </Card>
          ))}
        </>
      )}
    </ScrollView>
  );
}
