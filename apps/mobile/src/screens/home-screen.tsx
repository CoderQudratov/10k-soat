import React from 'react';
import { Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { Link, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import type { PracticeTaskResponse } from '@10k-soat/api-client';
import {
  formatDuration,
  formatHeaderDate,
  formatLocalDateKey,
  getTimeOfDayGreeting,
  shiftDateKey,
} from '@10k-soat/design-tokens';
import { mobileApiClient } from '@/lib/api';
import { useMobileAuth } from '@/lib/auth-context';
import { colors, radius, spacing, tabularNums } from '@/theme';
import { ThemedText } from '@/components/themed-text';
import { Card } from '@/components/card';
import { Button } from '@/components/button';
import { ProgressBar } from '@/components/progress-bar';
import { ActivityHeatmap } from '@/components/activity-heatmap';
import { EmptyState, ErrorState, LoadingState } from '@/components/states';

export function HomeScreen() {
  const queryClient = useQueryClient();
  const router = useRouter();
  const { hasToken, isOnline, pendingCount, syncState, syncNow, submitOffline } = useMobileAuth();

  const meQuery = useQuery({
    queryKey: ['me'],
    queryFn: () => mobileApiClient.getMe(),
    enabled: hasToken,
  });

  const overviewQuery = useQuery({
    queryKey: ['analytics-overview'],
    queryFn: () => mobileApiClient.getAnalyticsOverview(),
    enabled: hasToken,
  });

  const skillsQuery = useQuery({
    queryKey: ['skills'],
    queryFn: () => mobileApiClient.listUserSkills(),
    enabled: hasToken,
  });

  const userTimezone = meQuery.data?.data?.profile?.timezone;
  const todayIso = formatLocalDateKey(new Date(), userTimezone);

  const heatmapQuery = useQuery({
    queryKey: ['calendar-heatmap', '30d', todayIso],
    queryFn: () =>
      mobileApiClient.getCalendarHeatmap({
        from: shiftDateKey(todayIso, -112),
        to: todayIso,
      }),
    enabled: hasToken && Boolean(meQuery.data),
  });

  const notifsQuery = useQuery({
    queryKey: ['notifications-unread'],
    queryFn: () => mobileApiClient.listNotifications({ limit: 1, unreadOnly: true }),
    enabled: hasToken,
  });

  const activeSessionQuery = useQuery({
    queryKey: ['active-session'],
    queryFn: () => mobileApiClient.getActiveSession(),
    enabled: hasToken,
  });

  const todayTasksQuery = useQuery({
    queryKey: ['tasks', 'today', todayIso],
    queryFn: () =>
      mobileApiClient.listTasks({ plannedDate: todayIso, includeCompleted: false, limit: 5 }),
    enabled: hasToken && Boolean(meQuery.data),
  });

  const completeTaskMutation = useMutation({
    networkMode: 'always',
    mutationFn: (task: PracticeTaskResponse) =>
      submitOffline(
        {
          clientMutationId: `mob-home-task-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          operation: 'TASK_UPDATE',
          entityId: task.id,
          expectedVersion: task.version,
          clientTimestamp: new Date().toISOString(),
          payload: { status: 'DONE' },
        },
        () => mobileApiClient.updateTask(task.id, { status: 'DONE' }),
      ),
    onSuccess: async (res) => {
      if (process.env.EXPO_OS === 'ios') {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      }
      if (res.status !== 'queued') {
        await queryClient.invalidateQueries({ queryKey: ['tasks'] });
      }
    },
  });

  if (!hasToken) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.bgCanvas }}>
        <ScrollView
          contentInsetAdjustmentBehavior="automatic"
          contentContainerStyle={{ padding: spacing.base, gap: spacing.lg, paddingTop: spacing.xxl }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
            <View
              style={{
                width: 34,
                height: 34,
                borderRadius: 17,
                backgroundColor: colors.textPrimary,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Ionicons name="time-outline" size={18} color={colors.textOnAccent} />
            </View>
            <ThemedText variant="title">10K SOAT</ThemedText>
          </View>

          <Card style={{ gap: spacing.md }}>
            <ThemedText variant="title">Mastery &amp; Focus Tracking</ThemedText>
            <ThemedText variant="subhead">
              Track deliberate practice, build skills, and synchronize sessions seamlessly across Web
              and Mobile. 10,000 hours is a customizable tracking benchmark.
            </ThemedText>
            <Button title="Sign In" onPress={() => router.push('/auth/login')} />
            <Button
              title="Create Account"
              variant="secondary"
              onPress={() => router.push('/auth/register')}
            />
          </Card>
        </ScrollView>
      </SafeAreaView>
    );
  }

  const heatmapDays = heatmapQuery.data?.data?.days ?? [];
  const todayFocusedSeconds =
    heatmapDays.find((d) => d.date === todayIso)?.focusedSeconds ?? 0;
  const dailyTargetMinutes = meQuery.data?.data?.settings?.dailyTargetMinutes ?? 120;
  const todayGoalPct = Math.min(
    100,
    Math.round((todayFocusedSeconds / Math.max(1, dailyTargetMinutes * 60)) * 100),
  );
  const overview = overviewQuery.data?.data;
  const skills = skillsQuery.data?.data ?? [];
  const unreadCount = notifsQuery.data?.data?.unreadCount ?? 0;
  const displayName = meQuery.data?.data?.profile?.displayName ?? 'there';

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bgCanvas }} edges={['top']}>
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        refreshControl={
          <RefreshControl
            refreshing={overviewQuery.isRefetching}
            onRefresh={() => {
              overviewQuery.refetch();
              skillsQuery.refetch();
              heatmapQuery.refetch();
              activeSessionQuery.refetch();
            }}
          />
        }
        contentContainerStyle={{ padding: spacing.base, gap: spacing.md, paddingBottom: spacing.xxl }}
      >
        {/* Top Brand Row matching iPhone reference */}
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
            <View
              style={{
                width: 28,
                height: 28,
                borderRadius: 14,
                backgroundColor: colors.textPrimary,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Ionicons name="time-outline" size={16} color={colors.textOnAccent} />
            </View>
            <ThemedText variant="headline" style={{ fontWeight: '700' }}>
              10K SOAT
            </ThemedText>
          </View>

          <Link href="/notifications" asChild>
            <Pressable style={{ padding: spacing.xs }}>
              <Ionicons name="notifications-outline" size={22} color={colors.textPrimary} />
              {unreadCount > 0 ? (
                <View
                  style={{
                    position: 'absolute',
                    right: 4,
                    top: 4,
                    width: 8,
                    height: 8,
                    borderRadius: 4,
                    backgroundColor: colors.green500,
                  }}
                />
              ) : null}
            </Pressable>
          </Link>
        </View>

        {/* Greeting */}
        <View>
          <ThemedText variant="title">
            {getTimeOfDayGreeting()}, {displayName}
          </ThemedText>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 }}>
            <Ionicons name="calendar-outline" size={13} color={colors.textSecondary} />
            <ThemedText variant="caption">{formatHeaderDate()}</ThemedText>
          </View>
        </View>

        {/* Offline / Pending Sync Banner */}
        {!isOnline || pendingCount > 0 ? (
          <Card
            style={{
              backgroundColor: isOnline ? colors.green50 : '#FFF8E6',
              borderColor: isOnline ? colors.green100 : '#F5DFA6',
              gap: spacing.xs,
            }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
              <Ionicons
                name={isOnline ? 'sync-outline' : 'cloud-offline-outline'}
                size={16}
                color={isOnline ? colors.green700 : '#8A5A00'}
              />
              <ThemedText
                variant="caption"
                style={{
                  flex: 1,
                  color: isOnline ? colors.green700 : '#8A5A00',
                  fontWeight: '600',
                }}
              >
                {isOnline
                  ? syncState === 'error'
                    ? `${pendingCount} offline change${pendingCount === 1 ? '' : 's'} could not sync yet.`
                    : `Syncing ${pendingCount} offline change${pendingCount === 1 ? '' : 's'}…`
                  : `You are offline. Showing cached data${
                      pendingCount > 0
                        ? ` · ${pendingCount} waiting to sync`
                        : ''
                    }.`}
              </ThemedText>
            </View>
            {isOnline && syncState === 'error' ? (
              <Button title="Retry Sync" size="sm" variant="secondary" onPress={() => void syncNow()} />
            ) : null}
          </Card>
        ) : null}

        {/* Active Session Banner */}
        {activeSessionQuery.data?.data ? (
          <Card style={{ backgroundColor: colors.green50, borderColor: colors.green100, gap: spacing.sm }}>
            <ThemedText variant="bodyMedium" style={{ color: colors.green700, fontWeight: '600' }}>
              Active session in progress ({activeSessionQuery.data.data.status})
            </ThemedText>
            <Button
              title="Open Focus Timer"
              size="sm"
              onPress={() => router.push('/(tabs)/focus')}
            />
          </Card>
        ) : null}

        {overviewQuery.isLoading ? (
          <LoadingState message="Loading practice summary..." />
        ) : overviewQuery.isError ? (
          <ErrorState
            message="Could not load dashboard metrics."
            onRetry={() => overviewQuery.refetch()}
          />
        ) : (
          <>
            {/* Today's Goal Card */}
            <Card style={{ gap: spacing.sm }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Ionicons name="radio-button-on-outline" size={16} color={colors.green500} />
                  <ThemedText variant="caption" style={{ fontWeight: '600', color: colors.textPrimary }}>
                    Today&apos;s Goal
                  </ThemedText>
                </View>
                <ThemedText variant="caption" style={[{ color: colors.green700, fontWeight: '600' }, tabularNums]}>
                  {todayGoalPct}%
                </ThemedText>
              </View>
              <ThemedText variant="title" style={tabularNums}>
                {formatDuration(todayFocusedSeconds)}{' '}
                <ThemedText variant="subhead">
                  / {formatDuration(dailyTargetMinutes * 60)}
                </ThemedText>
              </ThemedText>
              <ProgressBar percent={todayGoalPct} height={7} />
            </Card>

            {/* 3 Mini KPI Cards matching reference */}
            <View style={{ flexDirection: 'row', gap: spacing.sm }}>
              <Card style={{ flex: 1, padding: spacing.md, gap: 4 }}>
                <Ionicons name="time-outline" size={15} color={colors.green500} />
                <ThemedText variant="micro">Total</ThemedText>
                <ThemedText variant="headline" style={tabularNums}>
                  {Math.round((overview?.totalFocusedSeconds ?? 0) / 3600)}h
                </ThemedText>
              </Card>
              <Card style={{ flex: 1, padding: spacing.md, gap: 4 }}>
                <Ionicons name="flame-outline" size={15} color={colors.amber600} />
                <ThemedText variant="micro">Streak</ThemedText>
                <ThemedText variant="headline" style={tabularNums}>
                  {overview?.streak.currentStreak ?? 0}d
                </ThemedText>
              </Card>
              <Card style={{ flex: 1, padding: spacing.md, gap: 4 }}>
                <Ionicons name="layers-outline" size={15} color={colors.textSecondary} />
                <ThemedText variant="micro">Skills</ThemedText>
                <ThemedText variant="headline" style={tabularNums}>
                  {overview?.activeSkillsCount ?? 0}
                </ThemedText>
              </Card>
            </View>
          </>
        )}

        {/* Today's Plan Card */}
        <Card style={{ gap: spacing.sm }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <ThemedText variant="headline">Today&apos;s Plan</ThemedText>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
              <Pressable
                onPress={() =>
                  router.push({ pathname: '/(tabs)/focus', params: { preset: 'two-minute' } })
                }
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 4,
                  paddingHorizontal: spacing.sm,
                  paddingVertical: 4,
                  borderRadius: radius.full,
                  backgroundColor: colors.green50,
                  borderWidth: 1,
                  borderColor: colors.green100,
                }}
              >
                <Ionicons name="flash-outline" size={12} color={colors.green700} />
                <ThemedText variant="micro" style={{ color: colors.green700, fontWeight: '700' }}>
                  2-Min Rule
                </ThemedText>
              </Pressable>
              <Link href="/planner" asChild>
                <Pressable>
                  <ThemedText variant="caption" style={{ color: colors.green700, fontWeight: '600' }}>
                    Plan →
                  </ThemedText>
                </Pressable>
              </Link>
            </View>
          </View>
          {(todayTasksQuery.data?.data ?? []).length === 0 ? (
            <ThemedText variant="subhead">
              No tasks scheduled for today. Tap Plan to organize your work.
            </ThemedText>
          ) : (
            (todayTasksQuery.data?.data ?? []).map((task) => (
              <View
                key={task.id}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: spacing.sm,
                  paddingVertical: 4,
                }}
              >
                <Pressable
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: false }}
                  onPress={() => completeTaskMutation.mutate(task)}
                  style={{
                    width: 20,
                    height: 20,
                    borderRadius: 10,
                    borderWidth: 1.5,
                    borderColor: colors.borderDefault,
                    backgroundColor: colors.bgSurface,
                  }}
                />
                <ThemedText variant="bodyMedium" style={{ flex: 1 }}>
                  {task.title}
                </ThemedText>
                <Pressable
                  onPress={() =>
                    router.push({
                      pathname: '/(tabs)/focus',
                      params: {
                        ...(task.userSkillId ? { skillId: task.userSkillId } : {}),
                        title: task.title,
                        ...(task.estimatedMinutes ? { minutes: String(task.estimatedMinutes) } : {}),
                      },
                    })
                  }
                >
                  <Ionicons name="play-circle-outline" size={22} color={colors.green500} />
                </Pressable>
              </View>
            ))
          )}
        </Card>

        {/* My Skills Card */}
        <Card style={{ gap: spacing.md }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <ThemedText variant="headline">My Skills</ThemedText>
            <Link href="/(tabs)/skills" asChild>
              <Pressable>
                <ThemedText variant="caption" style={{ color: colors.green700, fontWeight: '600' }}>
                  See all →
                </ThemedText>
              </Pressable>
            </Link>
          </View>

          {skills.length === 0 ? (
            <EmptyState
              title="No skills yet"
              description="Add a skill with a custom target to start tracking."
              actionTitle="Add Skill"
              onAction={() => router.push('/modals/create-skill')}
            />
          ) : (
            <View style={{ gap: spacing.md }}>
              {skills.slice(0, 3).map((s) => (
                <Pressable
                  key={s.id}
                  onPress={() => router.push(`/skills/${s.id}`)}
                  style={{ gap: 6 }}
                >
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                    <ThemedText variant="bodyMedium" style={{ fontWeight: '600' }}>
                      {s.displayName}
                    </ThemedText>
                    <ThemedText variant="caption" style={tabularNums}>
                      {s.mastery.progressPercent.toFixed(1)}%
                    </ThemedText>
                  </View>
                  <ThemedText variant="micro" style={tabularNums}>
                    {formatDuration(s.totalFocusedSeconds)} / {s.targetHours.toLocaleString()}h
                  </ThemedText>
                  <ProgressBar percent={s.mastery.progressPercent} color={s.colorHex ?? colors.green500} />
                </Pressable>
              ))}
            </View>
          )}
        </Card>

        {/* Practice Activity Card */}
        <Card style={{ gap: spacing.sm }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <ThemedText variant="headline">Practice Activity</ThemedText>
            <ThemedText variant="micro">Last 16 weeks</ThemedText>
          </View>
          <ActivityHeatmap
            days={heatmapDays}
            weeks={16}
            cellSize={13}
            onSelectDate={(date) => router.push(`/calendar?date=${date}`)}
          />
        </Card>

        {/* Quick Navigation Grid */}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
          {[
            { label: 'Sessions', href: '/sessions' as const },
            { label: 'Journal', href: '/journal' as const },
            { label: '10K Journey', href: '/journey' as const },
            { label: 'Achievements', href: '/achievements' as const },
            { label: 'Calendar', href: '/calendar' as const },
          ].map((item) => (
            <Pressable
              key={item.href}
              onPress={() => router.push(item.href)}
              style={{
                backgroundColor: colors.bgSurface,
                borderColor: colors.borderDefault,
                borderWidth: 1,
                borderRadius: radius.md,
                borderCurve: 'continuous',
                paddingHorizontal: spacing.md,
                paddingVertical: spacing.sm + 2,
              }}
            >
              <ThemedText variant="caption" style={{ color: colors.textPrimary, fontWeight: '600' }}>
                {item.label}
              </ThemedText>
            </Pressable>
          ))}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
