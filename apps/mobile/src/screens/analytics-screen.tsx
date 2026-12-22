import React, { useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { GoalType } from '@10k-soat/contracts';
import { formatDuration } from '@10k-soat/design-tokens';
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
import { EmptyState, ErrorState, LoadingState } from '@/components/states';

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
            goalsQuery.refetch();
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

          <Card style={{ gap: spacing.md }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <ThemedText variant="headline">Mastery Goals</ThemedText>
              <Button
                title={showGoalForm ? 'Cancel' : '+ New Goal'}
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
              <ThemedText variant="subhead">No active goals yet. Plan your daily or weekly target.</ThemedText>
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
                      style={{ padding: 4 }}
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
