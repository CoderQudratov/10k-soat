import React, { useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { GoalType } from '@10k-soat/contracts';
import { formatDuration, formatLocalDateKey, shiftDateKey } from '@10k-soat/design-tokens';
import { mobileApiClient } from '@/lib/api';
import { useMobileAuth } from '@/lib/auth-context';
import { colors, radius, spacing, tabularNums } from '@/theme';
import { ThemedText } from '@/components/themed-text';
import { Card } from '@/components/card';
import { Badge } from '@/components/badge';
import { Button } from '@/components/button';
import { Input } from '@/components/input';
import { ProgressBar } from '@/components/progress-bar';
import { WeeklyBarChart } from '@/components/weekly-bar-chart';
import { ActivityHeatmap } from '@/components/activity-heatmap';
import { EmptyState } from '@/components/states';

const GOAL_TYPES: Array<{ value: GoalType; label: string }> = [
  { value: 'DAILY', label: 'Daily' },
  { value: 'WEEKLY', label: 'Weekly' },
  { value: 'MONTHLY', label: 'Monthly' },
  { value: 'TOTAL_HOURS', label: 'Total' },
];

export function AnalyticsScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { hasToken } = useMobileAuth();
  const [days, setDays] = useState<7 | 30>(7);
  const [showGoalForm, setShowGoalForm] = useState(false);
  const [goalTitle, setGoalTitle] = useState('');
  const [goalType, setGoalType] = useState<GoalType>('WEEKLY');
  const [goalMinutes, setGoalMinutes] = useState('300');
  const [goalError, setGoalError] = useState('');

  const meQuery = useQuery({
    queryKey: ['me'],
    queryFn: () => mobileApiClient.getMe(),
    enabled: hasToken,
  });

  const userTz =
    meQuery.data?.data?.profile?.timezone ||
    Intl.DateTimeFormat().resolvedOptions().timeZone ||
    'UTC';
  const todayIso = useMemo(() => formatLocalDateKey(new Date(), userTz), [userTz]);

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

  const heatmapQuery = useQuery({
    queryKey: ['calendar-heatmap', '20w', todayIso],
    queryFn: () =>
      mobileApiClient.getCalendarHeatmap({
        from: shiftDateKey(todayIso, -140),
        to: todayIso,
      }),
    enabled: hasToken,
  });

  const skillsQuery = useQuery({
    queryKey: ['skills'],
    queryFn: () => mobileApiClient.listUserSkills(),
    enabled: hasToken,
  });

  const goalsQuery = useQuery({
    queryKey: ['goals'],
    queryFn: () => mobileApiClient.listGoals(),
    enabled: hasToken,
  });

  const createGoalMutation = useMutation({
    mutationFn: () =>
      mobileApiClient.createGoal({
        title: goalTitle.trim(),
        type: goalType,
        targetMinutes: Math.max(1, Number(goalMinutes) || 60),
      }),
    onSuccess: async () => {
      setGoalTitle('');
      setGoalError('');
      setShowGoalForm(false);
      await queryClient.invalidateQueries({ queryKey: ['goals'] });
    },
    onError: (err) => setGoalError(err instanceof Error ? err.message : 'Failed to create goal'),
  });

  const deleteGoalMutation = useMutation({
    mutationFn: (id: string) => mobileApiClient.deleteGoal(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['goals'] }),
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
          title="Sign in to view analytics"
          description="Track your consistency heatmap, streaks, and mastery velocity across devices."
          actionTitle="Sign In"
          onAction={() => router.push('/auth/login')}
        />
      </View>
    );
  }

  const overview = overviewQuery.data?.data;
  const heatmapDays = heatmapQuery.data?.data?.days ?? [];
  const activeDaysCount = heatmapDays.filter((d) => d.focusedSeconds > 0).length;
  const skills = skillsQuery.data?.data ?? [];
  const maxSec = Math.max(1, ...skills.map((s) => s.totalFocusedSeconds));
  const periodSec = chartData.reduce((a, d) => a + d.focusedSeconds, 0);

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      refreshControl={
        <RefreshControl
          refreshing={overviewQuery.isRefetching && !overviewQuery.isLoading}
          onRefresh={() => {
            void overviewQuery.refetch();
            void trendsQuery.refetch();
            void heatmapQuery.refetch();
            void goalsQuery.refetch();
          }}
        />
      }
      contentContainerStyle={{ padding: spacing.base, gap: spacing.md, paddingBottom: spacing.xxl }}
    >
      {/* 4 Instant KPI Tiles */}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
        <Card style={{ width: '48%', flexGrow: 1, padding: spacing.md, gap: 2 }}>
          <ThemedText variant="micro">Total Practice</ThemedText>
          <ThemedText variant="headline" style={tabularNums}>
            {formatDuration(overview?.totalFocusedSeconds ?? 0)}
          </ThemedText>
        </Card>
        <Card style={{ width: '48%', flexGrow: 1, padding: spacing.md, gap: 2 }}>
          <ThemedText variant="micro">Last 7 Days</ThemedText>
          <ThemedText variant="headline" style={[{ color: colors.green700 }, tabularNums]}>
            {formatDuration(overview?.last7DaysFocusedSeconds ?? 0)}
          </ThemedText>
        </Card>
        <Card style={{ width: '48%', flexGrow: 1, padding: spacing.md, gap: 2 }}>
          <ThemedText variant="micro">Current Streak</ThemedText>
          <ThemedText variant="headline" style={tabularNums}>
            {overview?.streak.currentStreak ?? 0} days
          </ThemedText>
        </Card>
        <Card style={{ width: '48%', flexGrow: 1, padding: spacing.md, gap: 2 }}>
          <ThemedText variant="micro">Best Streak</ThemedText>
          <ThemedText variant="headline" style={tabularNums}>
            {overview?.streak.longestStreak ?? 0} days
          </ThemedText>
        </Card>
      </View>

      {/* GitHub-Style Consistency Heatmap inside Analytics */}
      <Card style={{ gap: spacing.sm }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <View>
            <ThemedText variant="headline">Consistency Map</ThemedText>
            <ThemedText variant="micro">{activeDaysCount} active days · last 20 weeks</ThemedText>
          </View>
          <Badge label={`${overview?.streak.currentStreak ?? 0}d streak`} tone="green" />
        </View>
        <ActivityHeatmap
          days={heatmapDays}
          weeks={20}
          cellSize={12}
          onSelectDate={(date) => router.push(`/calendar?date=${date}`)}
        />
      </Card>

      {/* Practice Volume Chart */}
      <Card style={{ gap: spacing.sm }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <View>
            <ThemedText variant="headline">Practice Volume</ThemedText>
            <ThemedText variant="micro" style={tabularNums}>
              {formatDuration(periodSec)} in last {days}d
            </ThemedText>
          </View>
          <View style={{ flexDirection: 'row', backgroundColor: colors.bgSubtle, borderRadius: radius.full, padding: 3 }}>
            {([7, 30] as const).map((d) => (
              <Pressable
                key={d}
                onPress={() => setDays(d)}
                style={{
                  paddingHorizontal: spacing.sm + 4,
                  paddingVertical: 4,
                  borderRadius: radius.full,
                  backgroundColor: days === d ? colors.bgSurface : 'transparent',
                }}
              >
                <ThemedText
                  variant="micro"
                  style={{
                    fontWeight: days === d ? '700' : '500',
                    color: days === d ? colors.textPrimary : colors.textSecondary,
                  }}
                >
                  {d}d
                </ThemedText>
              </Pressable>
            ))}
          </View>
        </View>
        <WeeklyBarChart data={chartData} />
      </Card>

      {/* Hours by Skill */}
      <Card style={{ gap: spacing.md }}>
        <ThemedText variant="headline">Hours by Skill</ThemedText>
        {skills.length === 0 ? (
          <ThemedText variant="subhead">Start focusing or add skills to see distribution.</ThemedText>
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

      {/* Mastery Goals */}
      <Card style={{ gap: spacing.md }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <ThemedText variant="headline">Mastery Goals</ThemedText>
          <Button
            title={showGoalForm ? 'Cancel' : '+ Goal'}
            size="sm"
            variant="secondary"
            onPress={() => setShowGoalForm((v) => !v)}
          />
        </View>

        {showGoalForm ? (
          <View
            style={{
              gap: spacing.sm,
              padding: spacing.sm,
              borderRadius: radius.md,
              backgroundColor: colors.bgCanvas,
              borderWidth: 1,
              borderColor: colors.borderDefault,
            }}
          >
            <Input
              label="Goal Title"
              placeholder="e.g. Weekly 10h Deep Work"
              value={goalTitle}
              onChangeText={setGoalTitle}
            />
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
              {GOAL_TYPES.map((t) => {
                const active = goalType === t.value;
                return (
                  <Pressable
                    key={t.value}
                    onPress={() => setGoalType(t.value)}
                    style={{
                      paddingHorizontal: spacing.sm + 2,
                      paddingVertical: spacing.xs,
                      borderRadius: radius.full,
                      borderWidth: 1,
                      borderColor: active ? colors.green500 : colors.borderDefault,
                      backgroundColor: active ? colors.green50 : colors.bgSurface,
                    }}
                  >
                    <ThemedText
                      variant="caption"
                      style={{ color: active ? colors.green700 : colors.textSecondary, fontWeight: '600' }}
                    >
                      {t.label}
                    </ThemedText>
                  </Pressable>
                );
              })}
            </View>
            <Input
              label="Target Minutes"
              value={goalMinutes}
              onChangeText={setGoalMinutes}
              keyboardType="numeric"
            />
            {goalError ? (
              <ThemedText variant="caption" style={{ color: colors.danger600 }}>
                {goalError}
              </ThemedText>
            ) : null}
            <Button
              title="Create Goal"
              loading={createGoalMutation.isPending}
              onPress={() => {
                if (!goalTitle.trim()) {
                  setGoalError('Goal title is required.');
                  return;
                }
                createGoalMutation.mutate();
              }}
            />
          </View>
        ) : null}

        {(goalsQuery.data?.data ?? []).length === 0 ? (
          <ThemedText variant="subhead">No custom goals yet. Set a daily or weekly target.</ThemedText>
        ) : (
          (goalsQuery.data?.data ?? []).map((g) => (
            <View key={g.id} style={{ gap: 6 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.xs }}>
                <ThemedText variant="bodyMedium" style={{ flex: 1 }}>
                  {g.title}
                </ThemedText>
                <Badge label={g.type} tone={g.progress.isMet ? 'green' : 'neutral'} />
                <Pressable
                  accessibilityLabel={`Delete goal ${g.title}`}
                  onPress={() => deleteGoalMutation.mutate(g.id)}
                  style={{ padding: 6 }}
                >
                  <Ionicons name="trash-outline" size={16} color={colors.textMuted} />
                </Pressable>
              </View>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <ThemedText variant="caption" style={tabularNums}>
                  {Math.round(g.progress.actualMinutes)}m / {g.progress.targetMinutes}m
                </ThemedText>
                <ThemedText variant="caption" style={[{ fontWeight: '600', color: colors.textPrimary }, tabularNums]}>
                  {g.progress.progressPercent.toFixed(0)}%
                </ThemedText>
              </View>
              <ProgressBar percent={g.progress.progressPercent} />
            </View>
          ))
        )}
      </Card>
    </ScrollView>
  );
}
