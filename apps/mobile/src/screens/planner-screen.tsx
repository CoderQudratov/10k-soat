import React, { useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as Haptics from 'expo-haptics';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  applyOptimisticTaskPatch,
  applyOptimisticTaskRemove,
  applyOptimisticTaskToggle,
  createOptimisticTask,
  type PracticeTaskResponse,
} from '@10k-soat/api-client';
import type { ApiSuccessResponse, TaskPriority } from '@10k-soat/contracts';
import { formatDuration, formatLocalDateKey, shiftDateKey } from '@10k-soat/design-tokens';
import { buildWeeklyTaskPlan, parseQuickTaskInput } from '@10k-soat/domain';
import { mobileApiClient } from '@/lib/api';
import { useMobileAuth } from '@/lib/auth-context';
import { colors, radius, spacing, tabularNums } from '@/theme';
import { ThemedText } from '@/components/themed-text';
import { Card } from '@/components/card';
import { Badge } from '@/components/badge';
import { Button } from '@/components/button';
import { ProgressBar } from '@/components/progress-bar';
import { EmptyState } from '@/components/states';

type PlannerTab = 'today' | 'week' | 'inbox' | 'done';

const PRIORITY_COLORS: Record<TaskPriority, string> = {
  URGENT: '#CF222E',
  HIGH: '#D97706',
  MEDIUM: '#4F9A66',
  LOW: '#8B949E',
};

const PRIORITY_ITEMS: Array<{ value: TaskPriority; label: string }> = [
  { value: 'URGENT', label: 'P1' },
  { value: 'HIGH', label: 'P2' },
  { value: 'MEDIUM', label: 'P3' },
  { value: 'LOW', label: 'P4' },
];

const DURATION_ITEMS = [15, 25, 50, 90] as const;

function makeKey(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function lightHaptic() {
  if (process.env.EXPO_OS === 'ios') {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  }
}

function formatDayLabel(dateKey: string, isToday: boolean, isTomorrow: boolean): string {
  if (isToday) return 'Today';
  if (isTomorrow) return 'Tomorrow';
  const dt = new Date(`${dateKey}T12:00:00Z`);
  return dt.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });
}

export function PlannerScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { hasToken, isOnline, submitOffline } = useMobileAuth();

  const [tab, setTab] = useState<PlannerTab>('today');
  const [title, setTitle] = useState('');
  const [priority, setPriority] = useState<TaskPriority>('MEDIUM');
  const [minutes, setMinutes] = useState<number>(25);
  const [skillId, setSkillId] = useState<string>('');
  const [scheduleDate, setScheduleDate] = useState<string | null>(() =>
    formatLocalDateKey(new Date()),
  );
  const [showOptions, setShowOptions] = useState(false);

  const meQuery = useQuery({
    queryKey: ['me'],
    queryFn: () => mobileApiClient.getMe(),
    enabled: hasToken,
  });

  const skillsQuery = useQuery({
    queryKey: ['skills'],
    queryFn: () => mobileApiClient.listUserSkills(),
    enabled: hasToken,
  });

  const tasksQuery = useQuery({
    queryKey: ['tasks'],
    queryFn: () => mobileApiClient.listTasks({ limit: 150 }),
    enabled: hasToken,
  });

  const userTz =
    meQuery.data?.data?.profile?.timezone ||
    Intl.DateTimeFormat().resolvedOptions().timeZone ||
    'UTC';
  const todayIso = useMemo(() => formatLocalDateKey(new Date(), userTz), [userTz]);
  const tomorrowIso = useMemo(() => shiftDateKey(todayIso, 1), [todayIso]);

  const skills = (skillsQuery.data?.data ?? []).filter((s) => s.status === 'ACTIVE');
  const allTasks = useMemo(() => tasksQuery.data?.data ?? [], [tasksQuery.data]);
  const plan = useMemo(() => buildWeeklyTaskPlan(allTasks, todayIso), [allTasks, todayIso]);

  const updateTasksCache = (updater: (prev: PracticeTaskResponse[]) => PracticeTaskResponse[]) => {
    queryClient.setQueryData<ApiSuccessResponse<PracticeTaskResponse[]>>(['tasks'], (old) => ({
      success: true,
      data: updater(old?.data ?? []),
      meta: old?.meta,
    }));
  };

  const createMutation = useMutation({
    networkMode: 'always',
    mutationFn: async () => {
      const raw = title.trim();
      if (!raw) return null;
      const parsed = parseQuickTaskInput(raw, todayIso);
      const idempotencyKey = makeKey('mob-task');
      const finalPriority = parsed.priority ?? priority;
      const finalMinutes = parsed.estimatedMinutes ?? minutes;
      const finalDate =
        parsed.plannedDate !== undefined
          ? parsed.plannedDate
          : tab === 'inbox'
            ? null
            : scheduleDate;

      const optimistic = createOptimisticTask({
        id: `local-${idempotencyKey}`,
        title: parsed.title,
        userSkillId: skillId || null,
        priority: finalPriority,
        plannedDate: finalDate,
        estimatedMinutes: finalMinutes,
        sortOrder: allTasks.length,
        skills,
      });

      // 0ms optimistic update persisted to AsyncStorage immediately!
      updateTasksCache((prev) => [optimistic, ...prev]);
      setTitle('');
      lightHaptic();

      const payload = {
        title: parsed.title,
        userSkillId: skillId || undefined,
        priority: finalPriority,
        status: 'TODO' as const,
        plannedDate: finalDate ?? undefined,
        estimatedMinutes: finalMinutes,
        sortOrder: allTasks.length,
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
      return res;
    },
  });

  const toggleMutation = useMutation({
    networkMode: 'always',
    mutationFn: async (task: PracticeTaskResponse) => {
      const nextStatus = task.status === 'DONE' ? 'TODO' : 'DONE';
      updateTasksCache((prev) => applyOptimisticTaskToggle(prev, task.id, nextStatus));
      if (process.env.EXPO_OS === 'ios') {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      }
      if (task.id.startsWith('local-')) return;
      const res = await submitOffline(
        {
          clientMutationId: makeKey('mob-task-upd'),
          operation: 'TASK_UPDATE',
          entityId: task.id,
          expectedVersion: task.version,
          clientTimestamp: new Date().toISOString(),
          payload: { status: nextStatus },
        },
        () => mobileApiClient.updateTask(task.id, { status: nextStatus }),
      );
      if (res.status !== 'queued') {
        void queryClient.invalidateQueries({ queryKey: ['tasks'] });
      }
    },
  });

  const rescheduleMutation = useMutation({
    networkMode: 'always',
    mutationFn: async ({ task, date }: { task: PracticeTaskResponse; date: string | null }) => {
      updateTasksCache((prev) => applyOptimisticTaskPatch(prev, task.id, { plannedDate: date }));
      lightHaptic();
      if (task.id.startsWith('local-')) return;
      const res = await submitOffline(
        {
          clientMutationId: makeKey('mob-task-move'),
          operation: 'TASK_UPDATE',
          entityId: task.id,
          expectedVersion: task.version,
          clientTimestamp: new Date().toISOString(),
          payload: { plannedDate: date },
        },
        () => mobileApiClient.updateTask(task.id, { plannedDate: date }),
      );
      if (res.status !== 'queued') {
        void queryClient.invalidateQueries({ queryKey: ['tasks'] });
      }
    },
  });

  const deleteMutation = useMutation({
    networkMode: 'always',
    mutationFn: async (task: PracticeTaskResponse) => {
      updateTasksCache((prev) => applyOptimisticTaskRemove(prev, task.id));
      lightHaptic();
      if (task.id.startsWith('local-')) return;
      const res = await submitOffline(
        {
          clientMutationId: makeKey('mob-task-del'),
          operation: 'TASK_DELETE',
          entityId: task.id,
          clientTimestamp: new Date().toISOString(),
          payload: {},
        },
        () => mobileApiClient.deleteTask(task.id),
      );
      if (res.status !== 'queued') {
        void queryClient.invalidateQueries({ queryKey: ['tasks'] });
      }
    },
  });

  const renderTaskRow = (task: PracticeTaskResponse) => {
    const isDone = task.status === 'DONE';
    const pColor = PRIORITY_COLORS[task.priority];
    return (
      <View
        key={task.id}
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: spacing.sm,
          paddingVertical: spacing.sm + 2,
          paddingHorizontal: spacing.md,
          borderBottomWidth: 1,
          borderBottomColor: colors.borderSubtle,
        }}
      >
        <Pressable
          accessibilityRole="checkbox"
          accessibilityState={{ checked: isDone }}
          hitSlop={10}
          onPress={() => toggleMutation.mutate(task)}
          style={{
            width: 24,
            height: 24,
            borderRadius: 12,
            borderWidth: 2,
            borderColor: isDone ? colors.green500 : pColor,
            backgroundColor: isDone ? colors.green500 : 'transparent',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {isDone ? <Ionicons name="checkmark" size={14} color="#FFFFFF" /> : null}
        </Pressable>

        <View style={{ flex: 1, gap: 2 }}>
          <ThemedText
            variant="bodyMedium"
            style={{
              color: isDone ? colors.textMuted : colors.textPrimary,
              textDecorationLine: isDone ? 'line-through' : 'none',
              fontWeight: '500',
            }}
          >
            {task.title}
          </ThemedText>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
            {task.estimatedMinutes ? (
              <ThemedText variant="micro" style={tabularNums}>
                {task.estimatedMinutes}m
              </ThemedText>
            ) : null}
            {task.userSkill ? (
              <ThemedText variant="micro" style={{ color: colors.green700, fontWeight: '600' }}>
                {task.userSkill.customName ?? task.userSkill.skill.name}
              </ThemedText>
            ) : null}
            {task.id.startsWith('local-') ? (
              <Badge label="Offline" tone="amber" />
            ) : null}
          </View>
        </View>

        {!isDone ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Start focus on ${task.title}`}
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
            style={({ pressed }) => ({
              width: 36,
              height: 36,
              borderRadius: 18,
              backgroundColor: colors.green50,
              alignItems: 'center',
              justifyContent: 'center',
              opacity: pressed ? 0.7 : 1,
            })}
          >
            <Ionicons name="play" size={16} color={colors.green700} />
          </Pressable>
        ) : null}

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Delete ${task.title}`}
          hitSlop={8}
          onPress={() => deleteMutation.mutate(task)}
          style={{ width: 32, height: 32, alignItems: 'center', justifyContent: 'center' }}
        >
          <Ionicons name="trash-outline" size={16} color={colors.textMuted} />
        </Pressable>
      </View>
    );
  };

  if (!hasToken) {
    return (
      <View style={{ flex: 1, padding: spacing.base, justifyContent: 'center' }}>
        <EmptyState
          title="Sign in to plan your week"
          description="Organize daily & weekly tasks seamlessly offline and sync across all devices."
          actionTitle="Sign In"
          onAction={() => router.push('/auth/login')}
        />
      </View>
    );
  }

  const todayBucket = plan.days[0]!;
  const todayPct =
    todayBucket.totalCount > 0
      ? Math.round((todayBucket.doneCount / todayBucket.totalCount) * 100)
      : 0;

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
      refreshControl={
        <RefreshControl
          refreshing={tasksQuery.isRefetching}
          onRefresh={() => {
            void tasksQuery.refetch();
          }}
        />
      }
      contentContainerStyle={{ padding: spacing.base, gap: spacing.md, paddingBottom: spacing.xxl }}
    >
      {/* Quick Add Card (Todoist-style natural input) */}
      <Card style={{ gap: spacing.sm }}>
        <View style={{ flexDirection: 'row', gap: spacing.xs, alignItems: 'center' }}>
          <TextInput
            value={title}
            onChangeText={setTitle}
            placeholder="Add task… e.g. Algorithm drill 25m !p1"
            placeholderTextColor={colors.textMuted}
            returnKeyType="done"
            onSubmitEditing={() => {
              if (title.trim()) createMutation.mutate();
            }}
            style={{
              flex: 1,
              minHeight: 46,
              borderRadius: radius.md,
              borderCurve: 'continuous',
              backgroundColor: colors.bgCanvas,
              borderWidth: 1,
              borderColor: colors.borderDefault,
              paddingHorizontal: spacing.md,
              fontSize: 15,
              color: colors.textPrimary,
            }}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Add task"
            onPress={() => {
              if (title.trim()) createMutation.mutate();
            }}
            style={({ pressed }) => ({
              width: 48,
              height: 46,
              borderRadius: radius.md,
              borderCurve: 'continuous',
              backgroundColor: title.trim() ? colors.green500 : colors.bgSubtle,
              alignItems: 'center',
              justifyContent: 'center',
              opacity: pressed ? 0.8 : 1,
            })}
          >
            <Ionicons
              name="add"
              size={22}
              color={title.trim() ? '#FFFFFF' : colors.textMuted}
            />
          </Pressable>
        </View>

        {/* Compact Option Row */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <View style={{ flexDirection: 'row', gap: spacing.xs, alignItems: 'center' }}>
            <Pressable
              onPress={() => setShowOptions((v) => !v)}
              style={{
                minHeight: 32,
                paddingHorizontal: spacing.sm + 2,
                borderRadius: radius.full,
                backgroundColor: colors.bgSubtle,
                flexDirection: 'row',
                alignItems: 'center',
                gap: 4,
              }}
            >
              <Ionicons name="options-outline" size={14} color={colors.textSecondary} />
              <ThemedText variant="micro" style={{ fontWeight: '600', color: colors.textSecondary }}>
                {showOptions ? 'Hide' : 'Options'}
              </ThemedText>
            </Pressable>

            <Pressable
              onPress={() =>
                setScheduleDate((prev) =>
                  prev === todayIso ? tomorrowIso : prev === tomorrowIso ? null : todayIso,
                )
              }
              style={{
                minHeight: 32,
                paddingHorizontal: spacing.sm + 2,
                borderRadius: radius.full,
                borderWidth: 1,
                borderColor: colors.borderDefault,
                backgroundColor: colors.bgSurface,
                flexDirection: 'row',
                alignItems: 'center',
                gap: 4,
              }}
            >
              <Ionicons name="calendar-outline" size={13} color={colors.green700} />
              <ThemedText variant="micro" style={{ fontWeight: '600', color: colors.textPrimary }}>
                {scheduleDate === todayIso
                  ? 'Today'
                  : scheduleDate === tomorrowIso
                    ? 'Tomorrow'
                    : scheduleDate ?? 'Inbox'}
              </ThemedText>
            </Pressable>

            {PRIORITY_ITEMS.map((p) => {
              const active = priority === p.value;
              return (
                <Pressable
                  key={p.value}
                  onPress={() => setPriority(p.value)}
                  style={{
                    minHeight: 32,
                    paddingHorizontal: spacing.sm,
                    borderRadius: radius.full,
                    borderWidth: 1,
                    borderColor: active ? PRIORITY_COLORS[p.value] : colors.borderDefault,
                    backgroundColor: active ? colors.bgSubtle : colors.bgSurface,
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 4,
                  }}
                >
                  <Ionicons name="flag" size={11} color={PRIORITY_COLORS[p.value]} />
                  <ThemedText
                    variant="micro"
                    style={{
                      fontWeight: '700',
                      color: active ? PRIORITY_COLORS[p.value] : colors.textSecondary,
                    }}
                  >
                    {p.label}
                  </ThemedText>
                </Pressable>
              );
            })}
          </View>
        </ScrollView>

        {showOptions ? (
          <View style={{ gap: spacing.xs, paddingTop: 4 }}>
            <View style={{ flexDirection: 'row', gap: spacing.xs, flexWrap: 'wrap' }}>
              {DURATION_ITEMS.map((d) => (
                <Pressable
                  key={d}
                  onPress={() => setMinutes(d)}
                  style={{
                    minHeight: 32,
                    paddingHorizontal: spacing.sm + 4,
                    borderRadius: radius.full,
                    borderWidth: 1,
                    borderColor: minutes === d ? colors.green500 : colors.borderDefault,
                    backgroundColor: minutes === d ? colors.green50 : colors.bgSurface,
                    justifyContent: 'center',
                  }}
                >
                  <ThemedText
                    variant="micro"
                    style={{
                      fontWeight: '600',
                      color: minutes === d ? colors.green700 : colors.textSecondary,
                    }}
                  >
                    {d}m
                  </ThemedText>
                </Pressable>
              ))}
            </View>
            {skills.length > 0 ? (
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                <View style={{ flexDirection: 'row', gap: spacing.xs }}>
                  <Pressable
                    onPress={() => setSkillId('')}
                    style={{
                      minHeight: 32,
                      paddingHorizontal: spacing.sm + 2,
                      borderRadius: radius.full,
                      borderWidth: 1,
                      borderColor: !skillId ? colors.textPrimary : colors.borderDefault,
                      backgroundColor: !skillId ? colors.textPrimary : colors.bgSurface,
                      justifyContent: 'center',
                    }}
                  >
                    <ThemedText
                      variant="micro"
                      style={{ color: !skillId ? '#FFFFFF' : colors.textSecondary, fontWeight: '600' }}
                    >
                      General
                    </ThemedText>
                  </Pressable>
                  {skills.map((s) => (
                    <Pressable
                      key={s.id}
                      onPress={() => setSkillId(s.id)}
                      style={{
                        minHeight: 32,
                        paddingHorizontal: spacing.sm + 2,
                        borderRadius: radius.full,
                        borderWidth: 1,
                        borderColor: skillId === s.id ? colors.green500 : colors.borderDefault,
                        backgroundColor: skillId === s.id ? colors.green50 : colors.bgSurface,
                        justifyContent: 'center',
                      }}
                    >
                      <ThemedText
                        variant="micro"
                        style={{
                          color: skillId === s.id ? colors.green700 : colors.textSecondary,
                          fontWeight: '600',
                        }}
                      >
                        {s.displayName}
                      </ThemedText>
                    </Pressable>
                  ))}
                </View>
              </ScrollView>
            ) : null}
          </View>
        ) : null}

        {!isOnline ? (
          <ThemedText variant="micro" style={{ color: '#8A5A00' }}>
            Offline mode — tasks are saved instantly on this device and sync when connected.
          </ThemedText>
        ) : null}
      </Card>

      {/* Segmented View Switcher: Today / This Week / Inbox / Done */}
      <View
        style={{
          flexDirection: 'row',
          backgroundColor: colors.bgSubtle,
          borderRadius: radius.md,
          borderCurve: 'continuous',
          padding: 4,
          gap: 4,
        }}
      >
        {(
          [
            { key: 'today', label: `Today (${plan.today.length + plan.overdue.length})` },
            { key: 'week', label: 'Week' },
            { key: 'inbox', label: `Inbox (${plan.inbox.length})` },
            { key: 'done', label: 'Done' },
          ] as const
        ).map((item) => {
          const active = tab === item.key;
          return (
            <Pressable
              key={item.key}
              onPress={() => setTab(item.key)}
              style={{
                flex: 1,
                minHeight: 38,
                borderRadius: radius.sm + 2,
                borderCurve: 'continuous',
                backgroundColor: active ? colors.bgSurface : 'transparent',
                alignItems: 'center',
                justifyContent: 'center',
                boxShadow: active ? '0 1px 2px rgba(22,27,34,0.08)' : undefined,
              }}
            >
              <ThemedText
                variant="micro"
                style={{
                  fontWeight: active ? '700' : '500',
                  color: active ? colors.textPrimary : colors.textSecondary,
                }}
              >
                {item.label}
              </ThemedText>
            </Pressable>
          );
        })}
      </View>

      {/* TODAY VIEW */}
      {tab === 'today' ? (
        <View style={{ gap: spacing.md }}>
          <Card style={{ gap: spacing.xs }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <ThemedText variant="caption" style={{ fontWeight: '600', color: colors.textPrimary }}>
                Today&apos;s Progress
              </ThemedText>
              <ThemedText variant="micro" style={tabularNums}>
                {todayBucket.doneCount}/{todayBucket.totalCount} done · {formatDuration(todayBucket.plannedMinutes * 60)} planned
              </ThemedText>
            </View>
            <ProgressBar percent={todayPct} height={6} />
          </Card>

          {plan.overdue.length > 0 ? (
            <Card style={{ padding: 0, overflow: 'hidden', borderColor: '#F5C2C7' }}>
              <View
                style={{
                  flexDirection: 'row',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  paddingHorizontal: spacing.md,
                  paddingVertical: spacing.sm,
                  backgroundColor: '#FFF5F5',
                }}
              >
                <ThemedText variant="caption" style={{ color: '#CF222E', fontWeight: '700' }}>
                  Overdue ({plan.overdue.length})
                </ThemedText>
                <Button
                  title="Move to Today"
                  size="sm"
                  variant="secondary"
                  onPress={() => {
                    for (const t of plan.overdue) {
                      rescheduleMutation.mutate({ task: t, date: todayIso });
                    }
                  }}
                />
              </View>
              {plan.overdue.map(renderTaskRow)}
            </Card>
          ) : null}

          <Card style={{ padding: 0, overflow: 'hidden' }}>
            {plan.today.length === 0 ? (
              <View style={{ padding: spacing.lg }}>
                <EmptyState
                  icon="checkbox-outline"
                  title="Clear slate for today"
                  description="Add your top 1–3 priorities above and launch focus directly from any task."
                />
              </View>
            ) : (
              plan.today.map(renderTaskRow)
            )}
          </Card>
        </View>
      ) : null}

      {/* 7-DAY WEEKLY PLANNER VIEW */}
      {tab === 'week' ? (
        <View style={{ gap: spacing.sm }}>
          {plan.days.map((day) => (
            <Card key={day.dateKey} style={{ padding: 0, overflow: 'hidden' }}>
              <View
                style={{
                  flexDirection: 'row',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  paddingHorizontal: spacing.md,
                  paddingVertical: spacing.sm + 2,
                  backgroundColor: day.isToday ? colors.green50 : colors.bgCanvas,
                  borderBottomWidth: day.tasks.length > 0 ? 1 : 0,
                  borderBottomColor: colors.borderSubtle,
                }}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
                  <ThemedText
                    variant="bodyMedium"
                    style={{
                      fontWeight: '700',
                      color: day.isToday ? colors.green700 : colors.textPrimary,
                    }}
                  >
                    {formatDayLabel(day.dateKey, day.isToday, day.isTomorrow)}
                  </ThemedText>
                  <ThemedText variant="micro" style={tabularNums}>
                    {day.dateKey.slice(5)}
                  </ThemedText>
                </View>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
                  {day.plannedMinutes > 0 ? (
                    <ThemedText variant="micro" style={tabularNums}>
                      {day.plannedMinutes}m
                    </ThemedText>
                  ) : null}
                  <Pressable
                    onPress={() => {
                      setScheduleDate(day.dateKey);
                      setShowOptions(true);
                    }}
                    style={{
                      paddingHorizontal: spacing.sm,
                      paddingVertical: 4,
                      borderRadius: radius.full,
                      backgroundColor: colors.bgSurface,
                      borderWidth: 1,
                      borderColor: colors.borderDefault,
                    }}
                  >
                    <ThemedText variant="micro" style={{ color: colors.green700, fontWeight: '600' }}>
                      + Set
                    </ThemedText>
                  </Pressable>
                </View>
              </View>
              {day.tasks.map(renderTaskRow)}
            </Card>
          ))}
        </View>
      ) : null}

      {/* INBOX VIEW */}
      {tab === 'inbox' ? (
        <Card style={{ padding: 0, overflow: 'hidden' }}>
          {plan.inbox.length === 0 ? (
            <View style={{ padding: spacing.lg }}>
              <EmptyState
                icon="file-tray-outline"
                title="Inbox is empty"
                description="Capture unscheduled ideas anytime — assign them to a day when ready."
              />
            </View>
          ) : (
            plan.inbox.map(renderTaskRow)
          )}
        </Card>
      ) : null}

      {/* DONE VIEW */}
      {tab === 'done' ? (
        <Card style={{ padding: 0, overflow: 'hidden' }}>
          {plan.done.length === 0 ? (
            <View style={{ padding: spacing.lg }}>
              <EmptyState
                icon="checkmark-done-outline"
                title="No completed tasks yet"
                description="Check off tasks as you finish them to build momentum."
              />
            </View>
          ) : (
            plan.done.map(renderTaskRow)
          )}
        </Card>
      ) : null}
    </ScrollView>
  );
}
