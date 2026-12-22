import React, { useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as Haptics from 'expo-haptics';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { PracticeTaskResponse } from '@10k-soat/api-client';
import type { TaskPriority } from '@10k-soat/contracts';
import { formatLocalDateKey, shiftDateKey } from '@10k-soat/design-tokens';
import { mobileApiClient } from '@/lib/api';
import { useMobileAuth } from '@/lib/auth-context';
import { colors, radius, spacing, tabularNums } from '@/theme';
import { ThemedText } from '@/components/themed-text';
import { Card } from '@/components/card';
import { Badge } from '@/components/badge';
import { Button } from '@/components/button';
import { Input } from '@/components/input';
import { EmptyState, ErrorState, LoadingState } from '@/components/states';

type FilterTab = 'today' | 'upcoming' | 'backlog' | 'done';

const PRIORITIES: Array<{ value: TaskPriority; label: string; tone: 'neutral' | 'green' | 'amber' | 'danger' }> = [
  { value: 'LOW', label: 'Low', tone: 'neutral' },
  { value: 'MEDIUM', label: 'Med', tone: 'green' },
  { value: 'HIGH', label: 'High', tone: 'amber' },
  { value: 'URGENT', label: 'Urgent', tone: 'danger' },
];

const DURATION_PRESETS = [25, 50, 90] as const;

function makeKey(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function lightHaptic() {
  if (process.env.EXPO_OS === 'ios') {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  }
}

export function PlannerScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { hasToken, isOnline, submitOffline } = useMobileAuth();

  const [tab, setTab] = useState<FilterTab>('today');
  const [showAdd, setShowAdd] = useState(true);
  const [title, setTitle] = useState('');
  const [skillId, setSkillId] = useState('');
  const [priority, setPriority] = useState<TaskPriority>('MEDIUM');
  const [minutes, setMinutes] = useState<number>(50);
  const [schedule, setSchedule] = useState<'today' | 'tomorrow' | 'backlog'>('today');
  const [errorMsg, setErrorMsg] = useState('');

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

  const todayIso = formatLocalDateKey(new Date(), meQuery.data?.data?.profile?.timezone);
  const tomorrowIso = shiftDateKey(todayIso, 1);
  const skills = (skillsQuery.data?.data ?? []).filter((s) => s.status === 'ACTIVE');
  const allTasks = useMemo(() => tasksQuery.data?.data ?? [], [tasksQuery.data]);

  const filtered = useMemo(() => {
    switch (tab) {
      case 'today':
        return allTasks.filter(
          (t) => t.status !== 'DONE' && t.status !== 'ARCHIVED' && t.plannedDate === todayIso,
        );
      case 'upcoming':
        return allTasks.filter(
          (t) =>
            t.status !== 'DONE' &&
            t.status !== 'ARCHIVED' &&
            t.plannedDate &&
            t.plannedDate > todayIso,
        );
      case 'backlog':
        return allTasks.filter(
          (t) => t.status !== 'DONE' && t.status !== 'ARCHIVED' && !t.plannedDate,
        );
      case 'done':
        return allTasks.filter((t) => t.status === 'DONE');
    }
  }, [allTasks, tab, todayIso]);

  const createMutation = useMutation({
    networkMode: 'always',
    mutationFn: () => {
      const idempotencyKey = makeKey('mob-task');
      const plannedDate =
        schedule === 'today' ? todayIso : schedule === 'tomorrow' ? tomorrowIso : undefined;
      const payload = {
        title: title.trim(),
        userSkillId: skillId || undefined,
        priority,
        status: 'TODO' as const,
        plannedDate,
        estimatedMinutes: minutes,
        sortOrder: 0,
        idempotencyKey,
      };
      return submitOffline(
        {
          clientMutationId: idempotencyKey,
          operation: 'TASK_CREATE',
          clientTimestamp: new Date().toISOString(),
          payload,
        },
        () => mobileApiClient.createTask(payload),
      );
    },
    onSuccess: async (res) => {
      lightHaptic();
      setTitle('');
      setErrorMsg('');
      if (res.status !== 'queued') {
        await queryClient.invalidateQueries({ queryKey: ['tasks'] });
      }
    },
    onError: (err) => setErrorMsg(err instanceof Error ? err.message : 'Save failed'),
  });

  const toggleMutation = useMutation({
    networkMode: 'always',
    mutationFn: (task: PracticeTaskResponse) => {
      const nextStatus = task.status === 'DONE' ? 'TODO' : 'DONE';
      return submitOffline(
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
    },
    onSuccess: async (res) => {
      lightHaptic();
      if (res.status !== 'queued') {
        await queryClient.invalidateQueries({ queryKey: ['tasks'] });
      }
    },
  });

  const deleteMutation = useMutation({
    networkMode: 'always',
    mutationFn: (task: PracticeTaskResponse) =>
      submitOffline(
        {
          clientMutationId: makeKey('mob-task-del'),
          operation: 'TASK_DELETE',
          entityId: task.id,
          clientTimestamp: new Date().toISOString(),
          payload: {},
        },
        () => mobileApiClient.deleteTask(task.id),
      ),
    onSuccess: async (res) => {
      if (res.status !== 'queued') {
        await queryClient.invalidateQueries({ queryKey: ['tasks'] });
      }
    },
  });

  if (!hasToken) {
    return (
      <View style={{ flex: 1, padding: spacing.base, justifyContent: 'center' }}>
        <EmptyState
          title="Sign in required"
          description="Sign in to plan tasks synchronized across Web & Mobile."
          actionTitle="Sign In"
          onAction={() => router.push('/auth/login')}
        />
      </View>
    );
  }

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
      {/* Segmented Filter Pills */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <View style={{ flexDirection: 'row', gap: spacing.xs }}>
          {(['today', 'upcoming', 'backlog', 'done'] as const).map((key) => {
            const active = tab === key;
            const label =
              key === 'today'
                ? 'Today'
                : key === 'upcoming'
                  ? 'Upcoming'
                  : key === 'backlog'
                    ? 'Backlog'
                    : 'Done';
            return (
              <Pressable
                key={key}
                onPress={() => setTab(key)}
                style={{
                  paddingHorizontal: spacing.md,
                  paddingVertical: spacing.xs + 2,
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
                  {label}
                </ThemedText>
              </Pressable>
            );
          })}
        </View>
      </ScrollView>

      {/* Quick Add Card */}
      <Card style={{ gap: spacing.sm }}>
        <Pressable
          onPress={() => setShowAdd((v) => !v)}
          style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}
        >
          <ThemedText variant="headline">Plan New Task</ThemedText>
          <Ionicons name={showAdd ? 'chevron-up' : 'chevron-down'} size={18} color={colors.textSecondary} />
        </Pressable>

        {showAdd ? (
          <View style={{ gap: spacing.sm }}>
            <Input
              label="Task Title"
              placeholder="e.g. Build API sync integration"
              value={title}
              onChangeText={setTitle}
            />

            {skills.length > 0 ? (
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                <View style={{ flexDirection: 'row', gap: spacing.xs }}>
                  <Pressable
                    onPress={() => setSkillId('')}
                    style={{
                      paddingHorizontal: spacing.sm + 2,
                      paddingVertical: spacing.xs,
                      borderRadius: radius.full,
                      borderWidth: 1,
                      borderColor: !skillId ? colors.green500 : colors.borderDefault,
                      backgroundColor: !skillId ? colors.green50 : colors.bgSurface,
                    }}
                  >
                    <ThemedText variant="micro" style={{ color: !skillId ? colors.green700 : colors.textSecondary }}>
                      Any skill
                    </ThemedText>
                  </Pressable>
                  {skills.map((s) => {
                    const active = skillId === s.id;
                    return (
                      <Pressable
                        key={s.id}
                        onPress={() => setSkillId(s.id)}
                        style={{
                          paddingHorizontal: spacing.sm + 2,
                          paddingVertical: spacing.xs,
                          borderRadius: radius.full,
                          borderWidth: 1,
                          borderColor: active ? colors.green500 : colors.borderDefault,
                          backgroundColor: active ? colors.green50 : colors.bgSurface,
                        }}
                      >
                        <ThemedText variant="micro" style={{ color: active ? colors.green700 : colors.textSecondary }}>
                          {s.displayName}
                        </ThemedText>
                      </Pressable>
                    );
                  })}
                </View>
              </ScrollView>
            ) : null}

            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
              {PRIORITIES.map((p) => {
                const active = priority === p.value;
                return (
                  <Pressable
                    key={p.value}
                    onPress={() => setPriority(p.value)}
                    style={{
                      paddingHorizontal: spacing.sm + 2,
                      paddingVertical: spacing.xs,
                      borderRadius: radius.full,
                      borderWidth: 1,
                      borderColor: active ? colors.green500 : colors.borderDefault,
                      backgroundColor: active ? colors.green50 : colors.bgSurface,
                    }}
                  >
                    <ThemedText variant="micro" style={{ color: active ? colors.green700 : colors.textSecondary }}>
                      {p.label}
                    </ThemedText>
                  </Pressable>
                );
              })}
              {DURATION_PRESETS.map((m) => {
                const active = minutes === m;
                return (
                  <Pressable
                    key={m}
                    onPress={() => setMinutes(m)}
                    style={{
                      paddingHorizontal: spacing.sm + 2,
                      paddingVertical: spacing.xs,
                      borderRadius: radius.full,
                      borderWidth: 1,
                      borderColor: active ? colors.textPrimary : colors.borderDefault,
                      backgroundColor: active ? colors.bgSubtle : colors.bgSurface,
                    }}
                  >
                    <ThemedText variant="micro" style={[{ color: colors.textPrimary }, tabularNums]}>
                      {m}m
                    </ThemedText>
                  </Pressable>
                );
              })}
            </View>

            <View style={{ flexDirection: 'row', gap: spacing.xs }}>
              {(['today', 'tomorrow', 'backlog'] as const).map((sc) => {
                const active = schedule === sc;
                return (
                  <Pressable
                    key={sc}
                    onPress={() => setSchedule(sc)}
                    style={{
                      flex: 1,
                      alignItems: 'center',
                      paddingVertical: spacing.xs + 2,
                      borderRadius: radius.md,
                      borderCurve: 'continuous',
                      borderWidth: 1,
                      borderColor: active ? colors.green500 : colors.borderDefault,
                      backgroundColor: active ? colors.green50 : colors.bgSurface,
                    }}
                  >
                    <ThemedText
                      variant="caption"
                      style={{ color: active ? colors.green700 : colors.textSecondary, fontWeight: '600' }}
                    >
                      {sc === 'today' ? 'Today' : sc === 'tomorrow' ? 'Tomorrow' : 'Backlog'}
                    </ThemedText>
                  </Pressable>
                );
              })}
            </View>

            {!isOnline ? (
              <ThemedText variant="micro" style={{ color: '#8A5A00' }}>
                Offline mode: tasks will sync automatically when you reconnect.
              </ThemedText>
            ) : null}
            {errorMsg ? (
              <ThemedText variant="caption" style={{ color: colors.danger600 }}>
                {errorMsg}
              </ThemedText>
            ) : null}

            <Button
              title="Add Task"
              loading={createMutation.isPending}
              onPress={() => {
                if (!title.trim()) {
                  setErrorMsg('Task title is required.');
                  return;
                }
                createMutation.mutate();
              }}
            />
          </View>
        ) : null}
      </Card>

      {/* Task List */}
      {tasksQuery.isLoading ? (
        <LoadingState />
      ) : tasksQuery.isError ? (
        <ErrorState onRetry={() => tasksQuery.refetch()} />
      ) : filtered.length === 0 ? (
        <EmptyState
          title={`No ${tab} tasks`}
          description="Plan a focused work item above and launch directly into the timer."
        />
      ) : (
        <Card style={{ gap: spacing.md }}>
          {filtered.map((task) => {
            const isDone = task.status === 'DONE';
            const pMeta = PRIORITIES.find((p) => p.value === task.priority) ?? PRIORITIES[1]!;
            const skillName = task.userSkill?.customName ?? task.userSkill?.skill.name ?? null;

            return (
              <View
                key={task.id}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: spacing.sm,
                  paddingBottom: spacing.sm,
                  borderBottomWidth: 1,
                  borderBottomColor: colors.bgSubtle,
                }}
              >
                <Pressable
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: isDone }}
                  onPress={() => toggleMutation.mutate(task)}
                  style={{
                    width: 22,
                    height: 22,
                    borderRadius: 11,
                    borderWidth: 1.5,
                    borderColor: isDone ? colors.green500 : colors.borderDefault,
                    backgroundColor: isDone ? colors.green500 : colors.bgSurface,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  {isDone ? <Ionicons name="checkmark" size={14} color={colors.textOnAccent} /> : null}
                </Pressable>

                <View style={{ flex: 1, gap: 4 }}>
                  <ThemedText
                    variant="bodyMedium"
                    style={{
                      color: isDone ? colors.textMuted : colors.textPrimary,
                      textDecorationLine: isDone ? 'line-through' : 'none',
                    }}
                  >
                    {task.title}
                  </ThemedText>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                    <Badge label={pMeta.label} tone={pMeta.tone} />
                    {skillName ? <ThemedText variant="micro">{skillName}</ThemedText> : null}
                    {task.estimatedMinutes ? (
                      <ThemedText variant="micro" style={tabularNums}>
                        {task.estimatedMinutes}m
                      </ThemedText>
                    ) : null}
                  </View>
                </View>

                {!isDone ? (
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <Pressable
                      accessibilityLabel={`Start 2-minute rule on ${task.title}`}
                      onPress={() => {
                        lightHaptic();
                        router.push({
                          pathname: '/(tabs)/focus',
                          params: {
                            ...(task.userSkillId ? { skillId: task.userSkillId } : {}),
                            title: task.title,
                            minutes: '2',
                            preset: 'two-minute',
                          },
                        });
                      }}
                      style={{
                        paddingHorizontal: spacing.sm,
                        paddingVertical: spacing.xs,
                        borderRadius: radius.md,
                        borderCurve: 'continuous',
                        backgroundColor: colors.green50,
                        borderWidth: 1,
                        borderColor: colors.green100,
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: 3,
                      }}
                    >
                      <Ionicons name="flash-outline" size={11} color={colors.green700} />
                      <ThemedText variant="micro" style={{ color: colors.green700, fontWeight: '700' }}>
                        2m
                      </ThemedText>
                    </Pressable>
                    <Pressable
                      accessibilityLabel={`Focus on ${task.title}`}
                      onPress={() => {
                        lightHaptic();
                        router.push({
                          pathname: '/(tabs)/focus',
                          params: {
                            ...(task.userSkillId ? { skillId: task.userSkillId } : {}),
                            title: task.title,
                            ...(task.estimatedMinutes ? { minutes: String(task.estimatedMinutes) } : {}),
                          },
                        });
                      }}
                      style={{
                        paddingHorizontal: spacing.sm + 2,
                        paddingVertical: spacing.xs,
                        borderRadius: radius.md,
                        borderCurve: 'continuous',
                        backgroundColor: colors.green50,
                        borderWidth: 1,
                        borderColor: colors.green100,
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: 4,
                      }}
                    >
                      <Ionicons name="play" size={11} color={colors.green700} />
                      <ThemedText variant="micro" style={{ color: colors.green700, fontWeight: '700' }}>
                        Focus
                      </ThemedText>
                    </Pressable>
                  </View>
                ) : null}

                <Pressable
                  accessibilityLabel={`Delete ${task.title}`}
                  onPress={() => deleteMutation.mutate(task)}
                  style={{ padding: 4 }}
                >
                  <Ionicons name="trash-outline" size={16} color={colors.textMuted} />
                </Pressable>
              </View>
            );
          })}
        </Card>
      )}
    </ScrollView>
  );
}
