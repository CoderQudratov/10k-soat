import React, { useEffect, useMemo, useState } from 'react';
import { Modal, Pressable, RefreshControl, ScrollView, TextInput, View } from 'react-native';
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
import {
  buildWeeklyTaskPlan,
  computeExecutionScorecard,
  decodeTaskDescription,
  encodeTaskDescription,
  parseQuickTaskInput,
} from '@10k-soat/domain';
import { mobileApiClient } from '@/lib/api';
import { useMobileAuth } from '@/lib/auth-context';
import {
  requestMobileNotificationPermission,
  syncMobileTaskReminders,
} from '@/lib/local-reminders';
import { colors, radius, spacing, tabularNums } from '@/theme';
import { ThemedText } from '@/components/themed-text';
import { Card } from '@/components/card';
import { Badge } from '@/components/badge';
import { Button } from '@/components/button';
import { Input } from '@/components/input';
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
const QUICK_TIMES = ['', '08:00', '09:00', '12:00', '15:00', '18:00', '21:00'] as const;

function makeKey(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function lightHaptic() {
  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
}

function formatDayLabel(dateKey: string, isToday: boolean, isTomorrow: boolean): string {
  if (isToday) return 'Today';
  if (isTomorrow) return 'Tomorrow';
  const dt = new Date(`${dateKey}T12:00:00Z`);
  return dt.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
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
  const [scheduledTime, setScheduledTime] = useState<string>('');
  const [reminderEnabled, setReminderEnabled] = useState<boolean>(true);
  const [scheduleDate, setScheduleDate] = useState<string | null>(() =>
    formatLocalDateKey(new Date()),
  );
  const [showOptions, setShowOptions] = useState(false);

  // Edit Task Modal State
  const [editing, setEditing] = useState<PracticeTaskResponse | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [editPriority, setEditPriority] = useState<TaskPriority>('MEDIUM');
  const [editMinutes, setEditMinutes] = useState('25');
  const [editDate, setEditDate] = useState('');
  const [editTime, setEditTime] = useState('');
  const [editReminder, setEditReminder] = useState(true);
  const [editSkillId, setEditSkillId] = useState('');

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
    queryFn: () => mobileApiClient.listTasks({ limit: 100 }),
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
  const scorecard = useMemo(
    () => computeExecutionScorecard(allTasks, todayIso),
    [allTasks, todayIso],
  );

  // Keep local scheduled OS reminders synced whenever tasks change
  useEffect(() => {
    if (!hasToken) return;
    void syncMobileTaskReminders(allTasks);
  }, [allTasks, hasToken]);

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
      const finalTime = parsed.scheduledTime ?? (scheduledTime.trim() || null);
      const finalDate =
        parsed.plannedDate !== undefined
          ? parsed.plannedDate
          : tab === 'inbox'
            ? null
            : scheduleDate;

      const encodedDescription = encodeTaskDescription({
        scheduledTime: finalTime,
        reminderEnabled,
      });

      if (finalTime && reminderEnabled) {
        void requestMobileNotificationPermission();
      }

      const optimistic: PracticeTaskResponse = {
        ...createOptimisticTask({
          id: `local-${idempotencyKey}`,
          title: parsed.title,
          userSkillId: skillId || null,
          priority: finalPriority,
          plannedDate: finalDate,
          estimatedMinutes: finalMinutes,
          sortOrder: allTasks.length,
          skills,
        }),
        description: encodedDescription,
      };

      updateTasksCache((prev) => [optimistic, ...prev]);
      setTitle('');
      lightHaptic();

      const payload = {
        title: parsed.title,
        description: encodedDescription ?? undefined,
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
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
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

  const editMutation = useMutation({
    networkMode: 'always',
    mutationFn: async () => {
      if (!editing) return;
      const mins = Number(editMinutes);
      const encodedDescription = encodeTaskDescription({
        notes: editNotes,
        scheduledTime: editTime.trim() || null,
        reminderEnabled: editReminder,
      });
      if (editTime.trim() && editReminder) {
        void requestMobileNotificationPermission();
      }
      const patch = {
        title: editTitle.trim(),
        description: encodedDescription,
        userSkillId: editSkillId || null,
        priority: editPriority,
        plannedDate: editDate.trim() || null,
        estimatedMinutes: mins > 0 ? Math.min(720, Math.round(mins)) : null,
      };
      const target = editing;
      updateTasksCache((prev) => applyOptimisticTaskPatch(prev, target.id, patch));
      setEditing(null);
      lightHaptic();
      if (target.id.startsWith('local-')) return;
      const res = await submitOffline(
        {
          clientMutationId: makeKey('mob-task-edit'),
          operation: 'TASK_UPDATE',
          entityId: target.id,
          expectedVersion: target.version,
          clientTimestamp: new Date().toISOString(),
          payload: patch,
        },
        () => mobileApiClient.updateTask(target.id, patch),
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

  const openEditModal = (task: PracticeTaskResponse) => {
    const meta = decodeTaskDescription(task.description);
    setEditing(task);
    setEditTitle(task.title);
    setEditNotes(meta.cleanNotes);
    setEditPriority(task.priority);
    setEditMinutes(task.estimatedMinutes ? String(task.estimatedMinutes) : '');
    setEditDate(task.plannedDate ?? '');
    setEditTime(meta.scheduledTime ?? '');
    setEditReminder(meta.reminderEnabled);
    setEditSkillId(task.userSkillId ?? '');
  };

  const renderTaskRow = (task: PracticeTaskResponse) => {
    const isDone = task.status === 'DONE';
    const pColor = PRIORITY_COLORS[task.priority];
    const meta = decodeTaskDescription(task.description);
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

        <Pressable style={{ flex: 1, gap: 2 }} onPress={() => openEditModal(task)}>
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
          {meta.cleanNotes ? (
            <ThemedText variant="micro" numberOfLines={1} style={{ color: colors.textSecondary }}>
              {meta.cleanNotes}
            </ThemedText>
          ) : null}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
            {meta.scheduledTime ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
                <Ionicons
                  name={meta.reminderEnabled ? 'notifications' : 'time-outline'}
                  size={11}
                  color={colors.green700}
                />
                <ThemedText
                  variant="micro"
                  style={[{ color: colors.green700, fontWeight: '700' }, tabularNums]}
                >
                  {meta.scheduledTime}
                </ThemedText>
              </View>
            ) : null}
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
            {task.id.startsWith('local-') ? <Badge label="Offline" tone="amber" /> : null}
          </View>
        </Pressable>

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
              transform: [{ scale: pressed ? 0.94 : 1 }],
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
    <>
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={tasksQuery.isRefetching && !tasksQuery.isLoading}
            onRefresh={() => {
              void tasksQuery.refetch();
            }}
          />
        }
        contentContainerStyle={{ padding: spacing.base, gap: spacing.md, paddingBottom: spacing.xxl }}
      >
        {/* Quick Add Card */}
        <Card style={{ gap: spacing.sm }}>
          <View style={{ flexDirection: 'row', gap: spacing.xs, alignItems: 'center' }}>
            <TextInput
              value={title}
              onChangeText={setTitle}
              placeholder="Add task… e.g. Deep Work 09:30 45m !p1"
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
                transform: [{ scale: pressed ? 0.95 : 1 }],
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
                  backgroundColor: showOptions ? colors.green50 : colors.bgSubtle,
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 4,
                }}
              >
                <Ionicons
                  name="options-outline"
                  size={14}
                  color={showOptions ? colors.green700 : colors.textSecondary}
                />
                <ThemedText
                  variant="micro"
                  style={{
                    fontWeight: '600',
                    color: showOptions ? colors.green700 : colors.textSecondary,
                  }}
                >
                  {showOptions ? 'Hide' : 'Time & Options'}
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

              {scheduledTime ? (
                <Pressable
                  onPress={() => setReminderEnabled((v) => !v)}
                  style={{
                    minHeight: 32,
                    paddingHorizontal: spacing.sm + 2,
                    borderRadius: radius.full,
                    borderWidth: 1,
                    borderColor: reminderEnabled ? colors.green500 : colors.borderDefault,
                    backgroundColor: reminderEnabled ? colors.green50 : colors.bgSurface,
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 4,
                  }}
                >
                  <Ionicons
                    name={reminderEnabled ? 'notifications' : 'notifications-off-outline'}
                    size={13}
                    color={reminderEnabled ? colors.green700 : colors.textMuted}
                  />
                  <ThemedText
                    variant="micro"
                    style={{
                      fontWeight: '700',
                      color: reminderEnabled ? colors.green700 : colors.textSecondary,
                    }}
                  >
                    {scheduledTime}
                  </ThemedText>
                </Pressable>
              ) : null}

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
            <View style={{ gap: spacing.sm, paddingTop: 4 }}>
              {/* Time Picker Pills */}
              <View style={{ gap: 4 }}>
                <ThemedText variant="micro" style={{ fontWeight: '600', color: colors.textSecondary }}>
                  Reminder Time
                </ThemedText>
                <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                  <View style={{ flexDirection: 'row', gap: spacing.xs }}>
                    {QUICK_TIMES.map((t) => {
                      const active = scheduledTime === t;
                      return (
                        <Pressable
                          key={t || 'none'}
                          onPress={() => setScheduledTime(t)}
                          style={{
                            minHeight: 32,
                            paddingHorizontal: spacing.sm + 2,
                            borderRadius: radius.full,
                            borderWidth: 1,
                            borderColor: active ? colors.green500 : colors.borderDefault,
                            backgroundColor: active ? colors.green50 : colors.bgSurface,
                            justifyContent: 'center',
                          }}
                        >
                          <ThemedText
                            variant="micro"
                            style={{
                              fontWeight: '600',
                              color: active ? colors.green700 : colors.textSecondary,
                            }}
                          >
                            {t || 'No time'}
                          </ThemedText>
                        </Pressable>
                      );
                    })}
                  </View>
                </ScrollView>
              </View>

              {/* Duration Pills */}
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

              {/* Skills Strip */}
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

        {/* Segmented View Switcher */}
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
            {/* Execution Scorecard (Atomic Habits & Deep Work) */}
            <Card style={{ gap: spacing.xs }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <ThemedText variant="caption" style={{ fontWeight: '700', color: colors.textPrimary }}>
                  Execution Scorecard
                </ThemedText>
                <ThemedText variant="micro" style={tabularNums}>
                  {scorecard.todayDone}/{scorecard.todayDone + scorecard.todayRemaining} done ·{' '}
                  {formatDuration(scorecard.todayPlannedMinutes * 60)}
                </ThemedText>
              </View>
              <ProgressBar percent={todayPct} height={6} />
              <ThemedText variant="micro" style={{ color: colors.textSecondary, marginTop: 2 }}>
                {scorecard.principleCue}
              </ThemedText>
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
                    description="Add your top 1–3 priorities above with a reminder time."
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

      {/* Edit Task Sheet Modal */}
      <Modal
        visible={Boolean(editing)}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setEditing(null)}
      >
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ padding: spacing.base, gap: spacing.md, paddingBottom: spacing.xxl }}
        >
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <ThemedText variant="title">Edit Task</ThemedText>
            <Pressable onPress={() => setEditing(null)} hitSlop={10}>
              <Ionicons name="close" size={24} color={colors.textSecondary} />
            </Pressable>
          </View>

          <Input label="Title" value={editTitle} onChangeText={setEditTitle} />
          <Input label="Notes" value={editNotes} onChangeText={setEditNotes} multiline />

          <View style={{ flexDirection: 'row', gap: spacing.sm }}>
            <View style={{ flex: 1 }}>
              <Input
                label="Date (YYYY-MM-DD)"
                value={editDate}
                onChangeText={setEditDate}
                placeholder="2026-12-23"
              />
            </View>
            <View style={{ flex: 1 }}>
              <Input
                label="Time (HH:MM)"
                value={editTime}
                onChangeText={setEditTime}
                placeholder="09:30"
              />
            </View>
          </View>

          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <ThemedText variant="body">Remind me at scheduled time</ThemedText>
            <Pressable
              onPress={() => setEditReminder((v) => !v)}
              style={{
                paddingHorizontal: spacing.md,
                paddingVertical: spacing.xs + 2,
                borderRadius: radius.full,
                backgroundColor: editReminder ? colors.green50 : colors.bgSubtle,
                borderWidth: 1,
                borderColor: editReminder ? colors.green500 : colors.borderDefault,
              }}
            >
              <ThemedText
                variant="caption"
                style={{
                  color: editReminder ? colors.green700 : colors.textSecondary,
                  fontWeight: '700',
                }}
              >
                {editReminder ? 'Bell On' : 'Silent'}
              </ThemedText>
            </Pressable>
          </View>

          <View style={{ flexDirection: 'row', gap: spacing.xs }}>
            {PRIORITY_ITEMS.map((p) => {
              const active = editPriority === p.value;
              return (
                <Pressable
                  key={p.value}
                  onPress={() => setEditPriority(p.value)}
                  style={{
                    flex: 1,
                    minHeight: 38,
                    borderRadius: radius.md,
                    borderWidth: 1,
                    borderColor: active ? PRIORITY_COLORS[p.value] : colors.borderDefault,
                    backgroundColor: active ? colors.bgSubtle : colors.bgSurface,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <ThemedText
                    variant="caption"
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

          <Input
            label="Estimated Minutes"
            value={editMinutes}
            onChangeText={setEditMinutes}
            keyboardType="numeric"
          />

          <View style={{ flexDirection: 'row', gap: spacing.sm, paddingTop: spacing.xs }}>
            <View style={{ flex: 1 }}>
              <Button title="Cancel" variant="secondary" onPress={() => setEditing(null)} />
            </View>
            <View style={{ flex: 1 }}>
              <Button
                title="Save Task"
                loading={editMutation.isPending}
                onPress={() => {
                  if (editTitle.trim()) editMutation.mutate();
                }}
              />
            </View>
          </View>
        </ScrollView>
      </Modal>
    </>
  );
}
