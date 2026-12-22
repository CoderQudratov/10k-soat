import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, TextInput, View } from 'react-native';
import { Link, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import {
  applyOptimisticTaskToggle,
  createOptimisticTask,
  type PracticeTaskResponse,
} from '@10k-soat/api-client';
import type { ApiSuccessResponse } from '@10k-soat/contracts';
import {
  formatDuration,
  formatHeaderDate,
  formatLocalDateKey,
  getTimeOfDayGreeting,
  shiftDateKey,
} from '@10k-soat/design-tokens';
import {
  buildWeeklyTaskPlan,
  decodeTaskDescription,
  encodeTaskDescription,
  parseQuickTaskInput,
} from '@10k-soat/domain';
import { mobileApiClient } from '@/lib/api';
import { useMobileAuth } from '@/lib/auth-context';
import { syncMobileTaskReminders } from '@/lib/local-reminders';
import { colors, radius, spacing, tabularNums } from '@/theme';
import { ThemedText } from '@/components/themed-text';
import { Card } from '@/components/card';
import { Button } from '@/components/button';
import { ProgressBar } from '@/components/progress-bar';
import { ActivityHeatmap } from '@/components/activity-heatmap';

const WORKSPACE_LINKS = [
  {
    label: '10K Journey',
    subtitle: 'Level progression & milestones',
    href: '/journey' as const,
    icon: 'compass-outline' as const,
    tint: '#4F9A66',
    bg: '#EAF5ED',
  },
  {
    label: 'Achievements',
    subtitle: 'Valor rank & mastery crests',
    href: '/achievements' as const,
    icon: 'shield-checkmark-outline' as const,
    tint: '#B45309',
    bg: '#FEF3C7',
  },
  {
    label: 'Practice Journal',
    subtitle: 'Notes & session breakthroughs',
    href: '/journal' as const,
    icon: 'book-outline' as const,
    tint: '#1D4ED8',
    bg: '#EFF6FF',
  },
  {
    label: 'Session History',
    subtitle: 'Chronological focus log',
    href: '/sessions' as const,
    icon: 'time-outline' as const,
    tint: '#475569',
    bg: '#F1F5F9',
  },
  {
    label: 'Activity Calendar',
    subtitle: 'Inspect any day on heatmap',
    href: '/calendar' as const,
    icon: 'calendar-outline' as const,
    tint: '#0F766E',
    bg: '#CCFBF1',
  },
];

export function HomeScreen() {
  const queryClient = useQueryClient();
  const router = useRouter();
  const { hasToken, isOnline, pendingCount, syncState, syncNow, submitOffline } = useMobileAuth();
  const [quickTask, setQuickTask] = useState('');

  const meQuery = useQuery({
    queryKey: ['me'],
    queryFn: () => mobileApiClient.getMe(),
    enabled: hasToken,
  });

  // Never waterfall queries behind meQuery! Use cached/device timezone immediately.
  const userTimezone =
    meQuery.data?.data?.profile?.timezone ||
    Intl.DateTimeFormat().resolvedOptions().timeZone ||
    'UTC';
  const todayIso = useMemo(() => formatLocalDateKey(new Date(), userTimezone), [userTimezone]);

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

  const heatmapQuery = useQuery({
    queryKey: ['calendar-heatmap', '16w', todayIso],
    queryFn: () =>
      mobileApiClient.getCalendarHeatmap({
        from: shiftDateKey(todayIso, -112),
        to: todayIso,
      }),
    enabled: hasToken,
  });

  const notifsQuery = useQuery({
    queryKey: ['notifications-unread'],
    queryFn: () => mobileApiClient.listNotifications({ limit: 1, unreadOnly: true }),
    enabled: hasToken,
  });

  const tasksQuery = useQuery({
    queryKey: ['tasks'],
    queryFn: () => mobileApiClient.listTasks({ limit: 100 }),
    enabled: hasToken,
  });

  useEffect(() => {
    const list = tasksQuery.data?.data;
    if (list && list.length > 0) {
      void syncMobileTaskReminders(list);
    }
  }, [tasksQuery.data]);

  const updateTasksCache = (updater: (prev: PracticeTaskResponse[]) => PracticeTaskResponse[]) => {
    queryClient.setQueryData<ApiSuccessResponse<PracticeTaskResponse[]>>(['tasks'], (old) => ({
      success: true,
      data: updater(old?.data ?? []),
      meta: old?.meta,
    }));
  };

  const quickAddMutation = useMutation({
    networkMode: 'always',
    mutationFn: async () => {
      const raw = quickTask.trim();
      if (!raw) return;
      const parsed = parseQuickTaskInput(raw, todayIso);
      const idempotencyKey = `mob-home-add-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const finalDate = parsed.plannedDate !== undefined ? parsed.plannedDate : todayIso;
      const encodedDescription = encodeTaskDescription({
        scheduledTime: parsed.scheduledTime ?? null,
        reminderEnabled: true,
      });
      const optimistic = {
        ...createOptimisticTask({
          id: `local-${idempotencyKey}`,
          title: parsed.title,
          priority: parsed.priority ?? 'MEDIUM',
          plannedDate: finalDate,
          estimatedMinutes: parsed.estimatedMinutes ?? 25,
        }),
        description: encodedDescription,
      };
      updateTasksCache((prev) => [optimistic, ...prev]);
      setQuickTask('');
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      const payload = {
        title: parsed.title,
        description: encodedDescription ?? undefined,
        priority: parsed.priority ?? 'MEDIUM',
        status: 'TODO' as const,
        plannedDate: finalDate ?? undefined,
        estimatedMinutes: parsed.estimatedMinutes ?? 25,
        sortOrder: 0,
        idempotencyKey,
      };
      const res = await submitOffline(
        {
          clientMutationId: idempotencyKey,
          operation: 'TASK_CREATE',
          clientTimestamp: new Date().toISOString(),
          payload,
        },
        () => mobileApiClient.createTask(payload),
      );
      if (res.status !== 'queued') {
        void queryClient.invalidateQueries({ queryKey: ['tasks'] });
      }
    },
  });

  const completeTaskMutation = useMutation({
    networkMode: 'always',
    mutationFn: async (task: PracticeTaskResponse) => {
      updateTasksCache((prev) => applyOptimisticTaskToggle(prev, task.id, 'DONE'));
      if (process.env.EXPO_OS === 'ios') {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      }
      if (task.id.startsWith('local-')) return;
      const res = await submitOffline(
        {
          clientMutationId: `mob-home-task-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          operation: 'TASK_UPDATE',
          entityId: task.id,
          expectedVersion: task.version,
          clientTimestamp: new Date().toISOString(),
          payload: { status: 'DONE' },
        },
        () => mobileApiClient.updateTask(task.id, { status: 'DONE' }),
      );
      if (res.status !== 'queued') {
        void queryClient.invalidateQueries({ queryKey: ['tasks'] });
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
                width: 36,
                height: 36,
                borderRadius: 18,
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
              Track deliberate practice, plan daily &amp; weekly tasks, and stay synced across
              Mobile, Web, and Desktop — even offline.
            </ThemedText>
            <Button title="Sign In" size="lg" onPress={() => router.push('/auth/login')} />
            <Button
              title="Create Account"
              variant="secondary"
              size="lg"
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
  const displayName = (meQuery.data?.data?.profile?.displayName ?? 'Builder').split(' ')[0];

  const weeklyPlan = buildWeeklyTaskPlan(tasksQuery.data?.data ?? [], todayIso);
  const previewTasks = [...weeklyPlan.overdue, ...weeklyPlan.today].slice(0, 5);
  const todayBucket = weeklyPlan.days[0]!;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bgCanvas }} edges={['top']}>
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={overviewQuery.isRefetching && !overviewQuery.isLoading}
            onRefresh={() => {
              void overviewQuery.refetch();
              void skillsQuery.refetch();
              void heatmapQuery.refetch();
              void tasksQuery.refetch();
            }}
          />
        }
        contentContainerStyle={{ padding: spacing.base, gap: spacing.md, paddingBottom: spacing.xxl }}
      >
        {/* Brand Header with compact offline/sync chip */}
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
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

          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
            {!isOnline || pendingCount > 0 ? (
              <Pressable
                onPress={() => void syncNow()}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 4,
                  paddingHorizontal: spacing.sm,
                  paddingVertical: 5,
                  borderRadius: radius.full,
                  backgroundColor: isOnline ? colors.green50 : '#FFF8E6',
                }}
              >
                <Ionicons
                  name={isOnline ? 'sync-outline' : 'cloud-offline-outline'}
                  size={12}
                  color={isOnline ? colors.green700 : '#8A5A00'}
                />
                <ThemedText
                  variant="micro"
                  style={{ fontWeight: '600', color: isOnline ? colors.green700 : '#8A5A00' }}
                >
                  {isOnline
                    ? syncState === 'syncing'
                      ? 'Syncing'
                      : `${pendingCount} queued`
                    : 'Offline'}
                </ThemedText>
              </Pressable>
            ) : null}

            <Link href="/notifications" asChild>
              <Pressable accessibilityLabel="Notifications" style={{ padding: spacing.xs }}>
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
        </View>

        {/* Greeting */}
        <View>
          <ThemedText variant="title">
            {getTimeOfDayGreeting()}, {displayName}
          </ThemedText>
          <ThemedText variant="caption" style={{ marginTop: 2 }}>
            {formatHeaderDate()}
          </ThemedText>
        </View>

        {/* Today's Goal Card — Always renders immediately with cached or default 0 values */}
        <Card style={{ gap: spacing.sm }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <ThemedText variant="caption" style={{ fontWeight: '600', color: colors.textPrimary }}>
              Today&apos;s Goal
            </ThemedText>
            <ThemedText variant="caption" style={[{ color: colors.green700, fontWeight: '700' }, tabularNums]}>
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

        {/* 3 Mini KPIs */}
        <View style={{ flexDirection: 'row', gap: spacing.sm }}>
          <Card style={{ flex: 1, padding: spacing.md, gap: 3 }}>
            <Ionicons name="time-outline" size={16} color={colors.green500} />
            <ThemedText variant="micro">Total</ThemedText>
            <ThemedText variant="headline" style={tabularNums}>
              {Math.round((overview?.totalFocusedSeconds ?? 0) / 3600)}h
            </ThemedText>
          </Card>
          <Card style={{ flex: 1, padding: spacing.md, gap: 3 }}>
            <Ionicons name="flame-outline" size={16} color={colors.amber600} />
            <ThemedText variant="micro">Streak</ThemedText>
            <ThemedText variant="headline" style={tabularNums}>
              {overview?.streak.currentStreak ?? 0}d
            </ThemedText>
          </Card>
          <Card style={{ flex: 1, padding: spacing.md, gap: 3 }}>
            <Ionicons name="layers-outline" size={16} color={colors.textSecondary} />
            <ThemedText variant="micro">Skills</ThemedText>
            <ThemedText variant="headline" style={tabularNums}>
              {overview?.activeSkillsCount ?? skills.length}
            </ThemedText>
          </Card>
        </View>

        {/* Instant 0ms Focus Actions (2-Min Rule & Focus) */}
        <View style={{ flexDirection: 'row', gap: spacing.sm }}>
          <Pressable
            onPress={() =>
              router.push({ pathname: '/(tabs)/focus', params: { preset: 'two-minute' } })
            }
            style={({ pressed }) => ({
              flex: 1,
              minHeight: 50,
              borderRadius: radius.md,
              borderCurve: 'continuous',
              backgroundColor: colors.green50,
              borderWidth: 1,
              borderColor: colors.green100,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
              opacity: pressed ? 0.78 : 1,
            })}
          >
            <Ionicons name="flash" size={16} color={colors.green700} />
            <ThemedText variant="bodyMedium" style={{ color: colors.green700, fontWeight: '700' }}>
              2-Min Start
            </ThemedText>
          </Pressable>
          <Pressable
            onPress={() => router.push('/(tabs)/focus')}
            style={({ pressed }) => ({
              flex: 1,
              minHeight: 50,
              borderRadius: radius.md,
              borderCurve: 'continuous',
              backgroundColor: colors.green500,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
              opacity: pressed ? 0.82 : 1,
            })}
          >
            <Ionicons name="play" size={16} color="#FFFFFF" />
            <ThemedText variant="bodyMedium" style={{ color: '#FFFFFF', fontWeight: '700' }}>
              Focus Timer
            </ThemedText>
          </Pressable>
        </View>

        {/* Interactive Today's To-Do Card */}
        <Card style={{ gap: spacing.sm }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
              <ThemedText variant="headline">Today&apos;s Tasks</ThemedText>
              {todayBucket.totalCount > 0 ? (
                <ThemedText variant="micro" style={tabularNums}>
                  {todayBucket.doneCount}/{todayBucket.totalCount}
                </ThemedText>
              ) : null}
            </View>
            <Link href="/(tabs)/tasks" asChild>
              <Pressable hitSlop={8}>
                <ThemedText variant="caption" style={{ color: colors.green700, fontWeight: '600' }}>
                  Weekly plan →
                </ThemedText>
              </Pressable>
            </Link>
          </View>

          <View style={{ flexDirection: 'row', gap: spacing.xs }}>
            <TextInput
              value={quickTask}
              onChangeText={setQuickTask}
              placeholder="Add task… e.g. Deep Work 09:00 30m !p1"
              placeholderTextColor={colors.textMuted}
              returnKeyType="done"
              onSubmitEditing={() => {
                if (quickTask.trim()) quickAddMutation.mutate();
              }}
              style={{
                flex: 1,
                minHeight: 42,
                borderRadius: radius.md,
                borderCurve: 'continuous',
                borderWidth: 1,
                borderColor: colors.borderDefault,
                backgroundColor: colors.bgCanvas,
                paddingHorizontal: spacing.md,
                fontSize: 14,
                color: colors.textPrimary,
              }}
            />
            <Pressable
              accessibilityLabel="Quick add task"
              onPress={() => {
                if (quickTask.trim()) quickAddMutation.mutate();
              }}
              style={{
                width: 42,
                height: 42,
                borderRadius: radius.md,
                borderCurve: 'continuous',
                backgroundColor: quickTask.trim() ? colors.green500 : colors.bgSubtle,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Ionicons name="add" size={20} color={quickTask.trim() ? '#FFFFFF' : colors.textMuted} />
            </Pressable>
          </View>

          {previewTasks.length === 0 ? (
            <ThemedText variant="caption" style={{ color: colors.textMuted, paddingVertical: 4 }}>
              No active tasks for today. Type above to plan your day.
            </ThemedText>
          ) : (
            previewTasks.map((task) => (
              <View
                key={task.id}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: spacing.sm,
                  paddingVertical: 6,
                  borderTopWidth: 1,
                  borderTopColor: colors.borderSubtle,
                }}
              >
                <Pressable
                  accessibilityRole="checkbox"
                  hitSlop={10}
                  onPress={() => completeTaskMutation.mutate(task)}
                  style={{
                    width: 22,
                    height: 22,
                    borderRadius: 11,
                    borderWidth: 2,
                    borderColor:
                      task.priority === 'URGENT'
                        ? '#CF222E'
                        : task.priority === 'HIGH'
                          ? '#D97706'
                          : colors.green500,
                  }}
                />
                <View style={{ flex: 1, gap: 2 }}>
                  <ThemedText variant="bodyMedium" numberOfLines={1}>
                    {task.title}
                  </ThemedText>
                  {decodeTaskDescription(task.description).scheduledTime ? (
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                      <Ionicons
                        name={decodeTaskDescription(task.description).reminderEnabled ? 'notifications-outline' : 'time-outline'}
                        size={11}
                        color={colors.green700}
                      />
                      <ThemedText variant="micro" style={[{ color: colors.green700, fontWeight: '600' }, tabularNums]}>
                        {decodeTaskDescription(task.description).scheduledTime}
                      </ThemedText>
                    </View>
                  ) : null}
                </View>
                <Pressable
                  accessibilityLabel={`Focus on ${task.title}`}
                  hitSlop={8}
                  onPress={() =>
                    router.push({
                      pathname: '/(tabs)/focus',
                      params: {
                        title: task.title,
                        ...(task.userSkillId ? { skillId: task.userSkillId } : {}),
                        ...(task.estimatedMinutes ? { minutes: String(task.estimatedMinutes) } : {}),
                      },
                    })
                  }
                >
                  <Ionicons name="play-circle" size={26} color={colors.green500} />
                </Pressable>
              </View>
            ))
          )}
        </Card>

        {/* My Skills */}
        {skills.length > 0 ? (
          <Card style={{ gap: spacing.md }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <ThemedText variant="headline">My Skills</ThemedText>
              <Link href="/(tabs)/skills" asChild>
                <Pressable hitSlop={8}>
                  <ThemedText variant="caption" style={{ color: colors.green700, fontWeight: '600' }}>
                    See all →
                  </ThemedText>
                </Pressable>
              </Link>
            </View>
            {skills.slice(0, 3).map((s) => (
              <Pressable
                key={s.id}
                onPress={() => router.push(`/skills/${s.id}`)}
                style={{ gap: 6 }}
              >
                <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                  <ThemedText variant="bodyMedium" style={{ fontWeight: '600' }}>
                    {s.displayName}
                  </ThemedText>
                  <ThemedText variant="caption" style={tabularNums}>
                    {s.mastery.progressPercent.toFixed(1)}%
                  </ThemedText>
                </View>
                <ProgressBar percent={s.mastery.progressPercent} color={s.colorHex ?? colors.green500} />
              </Pressable>
            ))}
          </Card>
        ) : null}

        {/* Practice Activity Heatmap */}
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

        {/* Clean iOS Inset-Grouped Workspace List (replaces raw bottom chips) */}
        <Card style={{ padding: 0, overflow: 'hidden' }}>
          {WORKSPACE_LINKS.map((item, idx) => (
            <Pressable
              key={item.href}
              onPress={() => router.push(item.href)}
              style={({ pressed }) => ({
                flexDirection: 'row',
                alignItems: 'center',
                gap: spacing.md,
                paddingHorizontal: spacing.md,
                paddingVertical: spacing.sm + 4,
                backgroundColor: pressed ? colors.bgSubtle : colors.bgSurface,
                borderTopWidth: idx === 0 ? 0 : 1,
                borderTopColor: colors.borderSubtle,
              })}
            >
              <View
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: 10,
                  borderCurve: 'continuous',
                  backgroundColor: item.bg,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Ionicons name={item.icon} size={19} color={item.tint} />
              </View>
              <View style={{ flex: 1 }}>
                <ThemedText variant="bodyMedium" style={{ fontWeight: '600' }}>
                  {item.label}
                </ThemedText>
                <ThemedText variant="micro">{item.subtitle}</ThemedText>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
            </Pressable>
          ))}
        </Card>
      </ScrollView>
    </SafeAreaView>
  );
}
