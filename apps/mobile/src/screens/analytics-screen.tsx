import React, { useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { formatDuration } from '@10k-soat/design-tokens';
import { mobileApiClient } from '@/lib/api';
import { useMobileAuth } from '@/lib/auth-context';
import { colors, radius, spacing, tabularNums } from '@/theme';
import { ThemedText } from '@/components/themed-text';
import { Card } from '@/components/card';
import { ProgressBar } from '@/components/progress-bar';
import { WeeklyBarChart } from '@/components/weekly-bar-chart';
import { EmptyState, ErrorState, LoadingState } from '@/components/states';

export function AnalyticsScreen() {
  const router = useRouter();
  const { hasToken } = useMobileAuth();
  const [days, setDays] = useState<7 | 30>(7);

  const overviewQuery = useQuery({
    queryKey: ['analytics-overview'],
    queryFn: () => mobileApiClient.getAnalyticsOverview(),
    enabled: hasToken,
  });

  const trendsQuery = useQuery({
    queryKey: ['analytics-trends', days],
    queryFn: () => mobileApiClient.getAnalyticsTrends(days),
    enabled: hasToken,
  });

  const skillsQuery = useQuery({
    queryKey: ['skills'],
    queryFn: () => mobileApiClient.listUserSkills(),
    enabled: hasToken,
  });

  const chartData = useMemo(() => {
    const series = trendsQuery.data?.data?.series ?? [];
    return series.map((pt) => {
      const dt = new Date(`${pt.date}T00:00:00Z`);
      return {
        date: pt.date,
        label:
          days === 7
            ? dt.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' })
            : pt.date.slice(5),
        focusedSeconds: pt.focusedSeconds,
      };
    });
  }, [trendsQuery.data, days]);

  if (!hasToken) {
    return (
      <View style={{ flex: 1, padding: spacing.base, justifyContent: 'center' }}>
        <EmptyState
          title="Sign in required"
          description="Sign in to view practice analytics and skill distribution."
          actionTitle="Sign In"
          onAction={() => router.push('/auth/login')}
        />
      </View>
    );
  }

  const skills = skillsQuery.data?.data ?? [];
  const maxSec = Math.max(1, ...skills.map((s) => s.totalFocusedSeconds));
  const periodSec = chartData.reduce((a, d) => a + d.focusedSeconds, 0);

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      refreshControl={
        <RefreshControl
          refreshing={overviewQuery.isRefetching}
          onRefresh={() => {
            overviewQuery.refetch();
            trendsQuery.refetch();
          }}
        />
      }
      contentContainerStyle={{ padding: spacing.base, gap: spacing.md, paddingBottom: spacing.xxl }}
    >
      <View style={{ flexDirection: 'row', gap: spacing.xs }}>
        {([7, 30] as const).map((d) => (
          <Pressable
            key={d}
            onPress={() => setDays(d)}
            style={{
              paddingHorizontal: spacing.md,
              paddingVertical: spacing.xs + 2,
              borderRadius: radius.full,
              borderWidth: 1,
              borderColor: days === d ? colors.green500 : colors.borderDefault,
              backgroundColor: days === d ? colors.green50 : colors.bgSurface,
            }}
          >
            <ThemedText
              variant="caption"
              style={{ color: days === d ? colors.green700 : colors.textSecondary, fontWeight: '600' }}
            >
              Last {d} Days
            </ThemedText>
          </Pressable>
        ))}
      </View>

      {overviewQuery.isLoading ? (
        <LoadingState />
      ) : overviewQuery.isError ? (
        <ErrorState onRetry={() => overviewQuery.refetch()} />
      ) : (
        <>
          <Card style={{ gap: spacing.sm }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <ThemedText variant="headline">Practice Volume</ThemedText>
              <ThemedText variant="bodyMedium" style={[{ color: colors.green700, fontWeight: '700' }, tabularNums]}>
                {formatDuration(periodSec)}
              </ThemedText>
            </View>
            <WeeklyBarChart data={chartData} />
          </Card>

          <Card style={{ gap: spacing.md }}>
            <ThemedText variant="headline">Hours by Skill</ThemedText>
            {skills.length === 0 ? (
              <ThemedText variant="subhead">No skills recorded yet.</ThemedText>
            ) : (
              skills.map((s) => (
                <View key={s.id} style={{ gap: 4 }}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                    <ThemedText variant="bodyMedium">{s.displayName}</ThemedText>
                    <ThemedText variant="caption" style={tabularNums}>
                      {formatDuration(s.totalFocusedSeconds)}
                    </ThemedText>
                  </View>
                  <ProgressBar
                    percent={(s.totalFocusedSeconds / maxSec) * 100}
                    color={s.colorHex ?? colors.green500}
                  />
                </View>
              ))
            )}
          </Card>

          <View style={{ flexDirection: 'row', gap: spacing.sm }}>
            <Pressable style={{ flex: 1 }} onPress={() => router.push('/journey')}>
              <Card>
                <ThemedText variant="headline">10K Journey →</ThemedText>
                <ThemedText variant="micro">Milestones &amp; levels</ThemedText>
              </Card>
            </Pressable>
            <Pressable style={{ flex: 1 }} onPress={() => router.push('/achievements')}>
              <Card>
                <ThemedText variant="headline">Achievements →</ThemedText>
                <ThemedText variant="micro">Badges &amp; unlocks</ThemedText>
              </Card>
            </Pressable>
          </View>
        </>
      )}
    </ScrollView>
  );
}
