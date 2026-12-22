import React, { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as Haptics from 'expo-haptics';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { computeLiveSessionMetrics, type HydratedSessionSnapshot } from '@10k-soat/api-client';
import type { FocusMode } from '@10k-soat/contracts';
import { formatTimerClock } from '@10k-soat/design-tokens';
import { mobileApiClient } from '@/lib/api';
import { useMobileAuth } from '@/lib/auth-context';
import { colors, radius, spacing, tabularNums } from '@/theme';
import { ThemedText } from '@/components/themed-text';
import { Card } from '@/components/card';
import { Badge } from '@/components/badge';
import { Button } from '@/components/button';
import { Input } from '@/components/input';
import { CircularTimer } from '@/components/circular-timer';
import { EmptyState } from '@/components/states';

const MODES: Array<{ value: FocusMode; label: string; defaultMins?: number }> = [
  { value: 'POMODORO', label: 'Pomodoro', defaultMins: 25 },
  { value: 'DEEP_WORK', label: 'Deep Work', defaultMins: 50 },
  { value: 'FLOWTIME', label: 'Flowtime' },
  { value: 'STOPWATCH', label: 'Stopwatch' },
  { value: 'CUSTOM', label: 'Custom', defaultMins: 45 },
];

export function TimerScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{
    skillId?: string;
    title?: string;
    minutes?: string;
    preset?: string;
  }>();
  const queryClient = useQueryClient();
  const { hasToken } = useMobileAuth();

  const [selectedSkillId, setSelectedSkillId] = useState(params.skillId ?? '');
  const [mode, setMode] = useState<FocusMode>('POMODORO');
  const [customMinutes, setCustomMinutes] = useState('45');
  const [notes, setNotes] = useState(params.title ?? '');
  const [now, setNow] = useState(() => new Date());
  const [errorMsg, setErrorMsg] = useState('');
  const celebratedRef = useRef<string | null>(null);

  useEffect(() => {
    if (params.skillId) setSelectedSkillId(params.skillId);
    if (params.title) setNotes(params.title);
    if (params.preset === 'two-minute') {
      setMode('CUSTOM');
      setCustomMinutes('2');
    } else if (params.minutes) {
      const m = Number(params.minutes);
      if (Number.isFinite(m) && m >= 1 && m <= 960) {
        const rounded = Math.round(m);
        setCustomMinutes(String(rounded));
        setMode(rounded === 25 ? 'POMODORO' : rounded === 50 ? 'DEEP_WORK' : 'CUSTOM');
      }
    }
  }, [params.skillId, params.title, params.minutes, params.preset]);

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);

  const skillsQuery = useQuery({
    queryKey: ['skills'],
    queryFn: () => mobileApiClient.listUserSkills(),
    enabled: hasToken,
  });

  const activeQuery = useQuery({
    queryKey: ['active-session'],
    queryFn: () => mobileApiClient.getActiveSession(),
    enabled: hasToken,
    refetchInterval: 15_000,
  });

  useEffect(() => {
    if (!selectedSkillId && skillsQuery.data?.data?.[0]?.id) {
      setSelectedSkillId(skillsQuery.data.data[0].id);
    }
  }, [selectedSkillId, skillsQuery.data]);

  const invalidate = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['active-session'] }),
      queryClient.invalidateQueries({ queryKey: ['skills'] }),
      queryClient.invalidateQueries({ queryKey: ['analytics-overview'] }),
    ]);
  };

  const startMutation = useMutation({
    mutationFn: (opts?: { twoMinute?: boolean }) => {
      const isTwoMin = Boolean(opts?.twoMinute);
      const plannedMins = isTwoMin
        ? 2
        : mode === 'CUSTOM'
          ? Math.max(1, Math.min(960, Number(customMinutes) || 45))
          : MODES.find((m) => m.value === mode)?.defaultMins;
      return mobileApiClient.startSession({
        userSkillId: selectedSkillId,
        mode: isTwoMin ? 'CUSTOM' : mode,
        plannedDurationSeconds: plannedMins ? plannedMins * 60 : undefined,
        idempotencyKey: `mob-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        notes: notes.trim() || (isTwoMin ? '2-Minute Rule starter' : undefined),
      });
    },
    onSuccess: async () => {
      if (process.env.EXPO_OS === 'ios') {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
      }
      setErrorMsg('');
      await invalidate();
    },
    onError: (err) => setErrorMsg(err instanceof Error ? err.message : 'Failed to start'),
  });

  const transitionMutation = useMutation({
    mutationFn: async (
      action: 'pause' | 'resume' | 'breakStart' | 'breakEnd' | 'complete' | 'discard',
    ) => {
      const active = activeQuery.data?.data;
      if (!active) return;
      switch (action) {
        case 'pause':
          return mobileApiClient.pauseSession(active.id);
        case 'resume':
          return mobileApiClient.resumeSession(active.id);
        case 'breakStart':
          return mobileApiClient.startBreak(active.id);
        case 'breakEnd':
          return mobileApiClient.endBreak(active.id);
        case 'complete': {
          const res = await mobileApiClient.completeSession(active.id);
          if (process.env.EXPO_OS === 'ios') {
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
          }
          router.push(`/modals/create-journal?focusSessionId=${res.data.session.id}&userSkillId=${res.data.session.userSkillId}`);
          return res;
        }
        case 'discard':
          return mobileApiClient.discardSession(active.id);
      }
    },
    onSuccess: async () => {
      setErrorMsg('');
      await invalidate();
    },
    onError: (err) => setErrorMsg(err instanceof Error ? err.message : 'Action failed'),
  });

  if (!hasToken) {
    return (
      <View style={{ flex: 1, padding: spacing.base, justifyContent: 'center' }}>
        <EmptyState
          title="Sign in required"
          description="Sign in to track synchronized focus sessions across Web & Mobile."
          actionTitle="Sign In"
          onAction={() => router.push('/auth/login')}
        />
      </View>
    );
  }

  const active = activeQuery.data?.data;
  const live = active
    ? computeLiveSessionMetrics(
        {
          id: active.id,
          userSkillId: active.userSkillId,
          status: active.status,
          events: active.events.map((e) => ({ eventType: e.eventType, occurredAt: e.occurredAt })),
        } satisfies HydratedSessionSnapshot,
        now,
      )
    : null;

  const activePlanned = active?.plannedDurationSeconds ?? null;
  const isTwoMinuteSession = activePlanned === 120;
  const twoMinuteComplete = Boolean(
    active && live && isTwoMinuteSession && live.focusedSeconds >= 120,
  );
  useEffect(() => {
    if (twoMinuteComplete && active && celebratedRef.current !== active.id) {
      celebratedRef.current = active.id;
      if (process.env.EXPO_OS === 'ios') {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      }
    }
  }, [twoMinuteComplete, active]);

  const clockSeconds =
    active && live
      ? activePlanned
        ? twoMinuteComplete
          ? live.focusedSeconds
          : Math.max(0, activePlanned - live.focusedSeconds)
        : live.focusedSeconds
      : mode === 'CUSTOM'
        ? Math.max(1, Number(customMinutes) || 45) * 60
        : (MODES.find((m) => m.value === mode)?.defaultMins ?? 0) * 60;

  const ringPercent =
    active && live
      ? activePlanned
        ? Math.min(100, (live.focusedSeconds / activePlanned) * 100)
        : Math.min(100, ((live.focusedSeconds % 3600) / 3600) * 100)
      : 0;

  const skills = (skillsQuery.data?.data ?? []).filter((s) => s.status === 'ACTIVE');

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ padding: spacing.base, gap: spacing.md, paddingBottom: spacing.xxl }}
    >
      {!active ? (
        <Card style={{ gap: spacing.md, alignItems: 'center' }}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, justifyContent: 'center' }}>
            {MODES.map((m) => (
              <Pressable
                key={m.value}
                onPress={() => setMode(m.value)}
                style={{
                  paddingHorizontal: spacing.md,
                  paddingVertical: spacing.xs + 2,
                  borderRadius: radius.full,
                  borderWidth: 1,
                  borderColor: mode === m.value ? colors.green500 : colors.borderDefault,
                  backgroundColor: mode === m.value ? colors.green50 : colors.bgSurface,
                }}
              >
                <ThemedText
                  variant="caption"
                  style={{ color: mode === m.value ? colors.green700 : colors.textSecondary, fontWeight: '600' }}
                >
                  {m.label}
                </ThemedText>
              </Pressable>
            ))}
          </View>

          <CircularTimer percent={0}>
            <ThemedText variant="micro">READY</ThemedText>
            <ThemedText variant="display" style={tabularNums}>
              {formatTimerClock(clockSeconds)}
            </ThemedText>
          </CircularTimer>

          {mode === 'CUSTOM' ? (
            <View style={{ width: '100%' }}>
              <Input
                label="Custom Duration (Minutes)"
                value={customMinutes}
                onChangeText={setCustomMinutes}
                keyboardType="numeric"
              />
            </View>
          ) : null}

          <View style={{ width: '100%', gap: spacing.xs }}>
            <ThemedText variant="caption" style={{ fontWeight: '600' }}>
              Select Skill
            </ThemedText>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
              {skills.map((s) => (
                <Pressable
                  key={s.id}
                  onPress={() => setSelectedSkillId(s.id)}
                  style={{
                    paddingHorizontal: spacing.md,
                    paddingVertical: spacing.xs + 2,
                    borderRadius: radius.md,
                    borderWidth: 1,
                    borderColor: selectedSkillId === s.id ? colors.green500 : colors.borderDefault,
                    backgroundColor: selectedSkillId === s.id ? colors.green50 : colors.bgSurface,
                  }}
                >
                  <ThemedText variant="caption" style={{ color: colors.textPrimary }}>
                    {s.displayName}
                  </ThemedText>
                </Pressable>
              ))}
            </View>
          </View>

          <View style={{ width: '100%' }}>
            <Input
              label="Session Note (Optional)"
              placeholder="What are you focusing on?"
              value={notes}
              onChangeText={setNotes}
            />
          </View>

          {errorMsg ? (
            <ThemedText variant="caption" selectable style={{ color: colors.danger600 }}>
              {errorMsg}
            </ThemedText>
          ) : null}

          <View
            style={{
              width: '100%',
              borderRadius: radius.md,
              borderCurve: 'continuous',
              borderWidth: 1,
              borderColor: colors.green100,
              backgroundColor: colors.green50,
              padding: spacing.md,
              gap: spacing.sm,
            }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
              <Ionicons name="flash-outline" size={16} color={colors.green700} />
              <ThemedText variant="bodyMedium" style={{ color: colors.green700, fontWeight: '700' }}>
                2-Minute Rule (Atomic Habits)
              </ThemedText>
            </View>
            <ThemedText variant="caption" style={{ color: colors.green700 }}>
              Scale resistance down to 2 minutes. Once you start, momentum takes over.
            </ThemedText>
            <Button
              title="Start 2-Min Spark"
              size="sm"
              disabled={!selectedSkillId}
              loading={startMutation.isPending}
              onPress={() => startMutation.mutate({ twoMinute: true })}
            />
          </View>

          <View style={{ width: '100%', gap: spacing.sm }}>
            <Button
              title="Start Focus Session"
              disabled={!selectedSkillId}
              loading={startMutation.isPending}
              onPress={() => startMutation.mutate(undefined)}
            />
            <Button
              title="Add Manual Session"
              variant="secondary"
              onPress={() => router.push('/modals/add-session')}
            />
          </View>
        </Card>
      ) : (
        <Card style={{ gap: spacing.md, alignItems: 'center' }}>
          <View style={{ flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap', justifyContent: 'center' }}>
            <Badge label={active.mode.replace('_', ' ')} tone="green" />
            {isTwoMinuteSession ? <Badge label="2-Min Rule" tone="green" /> : null}
            <Badge label={live?.phase ?? active.status} tone={live?.phase === 'FOCUSED' ? 'green' : 'amber'} />
          </View>

          {twoMinuteComplete ? (
            <View
              style={{
                width: '100%',
                borderRadius: radius.md,
                borderCurve: 'continuous',
                borderWidth: 1,
                borderColor: colors.green100,
                backgroundColor: colors.green50,
                padding: spacing.sm,
              }}
            >
              <ThemedText
                variant="caption"
                style={{ color: colors.green700, fontWeight: '600', textAlign: 'center' }}
              >
                2-Minute Spark Complete! Keep flowing or Complete &amp; Save.
              </ThemedText>
            </View>
          ) : null}

          <ThemedText variant="headline">
            {active.userSkill.customName ?? active.userSkill.skill.name}
          </ThemedText>

          <CircularTimer
            percent={ringPercent}
            color={live?.phase === 'BREAK' ? colors.amber600 : colors.green500}
          >
            <ThemedText variant="micro">{live?.phase}</ThemedText>
            <ThemedText variant="display" style={tabularNums}>
              {formatTimerClock(clockSeconds)}
            </ThemedText>
            <ThemedText variant="micro" style={tabularNums}>
              Focused {formatTimerClock(live?.focusedSeconds ?? 0)}
            </ThemedText>
          </CircularTimer>

          <View style={{ flexDirection: 'row', gap: spacing.sm, width: '100%' }}>
            <View style={{ flex: 1, padding: spacing.sm, backgroundColor: colors.bgSubtle, borderRadius: radius.md, alignItems: 'center' }}>
              <ThemedText variant="micro">Focused</ThemedText>
              <ThemedText variant="bodyMedium" style={tabularNums}>
                {formatTimerClock(live?.focusedSeconds ?? 0)}
              </ThemedText>
            </View>
            <View style={{ flex: 1, padding: spacing.sm, backgroundColor: colors.bgSubtle, borderRadius: radius.md, alignItems: 'center' }}>
              <ThemedText variant="micro">Paused</ThemedText>
              <ThemedText variant="bodyMedium" style={tabularNums}>
                {formatTimerClock(live?.pausedSeconds ?? 0)}
              </ThemedText>
            </View>
            <View style={{ flex: 1, padding: spacing.sm, backgroundColor: colors.bgSubtle, borderRadius: radius.md, alignItems: 'center' }}>
              <ThemedText variant="micro">Break</ThemedText>
              <ThemedText variant="bodyMedium" style={tabularNums}>
                {formatTimerClock(live?.breakSeconds ?? 0)}
              </ThemedText>
            </View>
          </View>

          {errorMsg ? (
            <ThemedText variant="caption" selectable style={{ color: colors.danger600 }}>
              {errorMsg}
            </ThemedText>
          ) : null}

          <View style={{ width: '100%', gap: spacing.sm }}>
            {live?.phase === 'FOCUSED' ? (
              <View style={{ flexDirection: 'row', gap: spacing.sm }}>
                <View style={{ flex: 1 }}>
                  <Button
                    title="Pause"
                    variant="secondary"
                    loading={transitionMutation.isPending}
                    onPress={() => transitionMutation.mutate('pause')}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Button
                    title="Break"
                    variant="secondary"
                    loading={transitionMutation.isPending}
                    onPress={() => transitionMutation.mutate('breakStart')}
                  />
                </View>
              </View>
            ) : live?.phase === 'PAUSED' ? (
              <Button
                title="Resume"
                loading={transitionMutation.isPending}
                onPress={() => transitionMutation.mutate('resume')}
              />
            ) : live?.phase === 'BREAK' ? (
              <Button
                title="End Break"
                loading={transitionMutation.isPending}
                onPress={() => transitionMutation.mutate('breakEnd')}
              />
            ) : null}

            <Button
              title="Complete Session"
              loading={transitionMutation.isPending}
              onPress={() => transitionMutation.mutate('complete')}
            />
            <Button
              title="Discard"
              variant="danger"
              loading={transitionMutation.isPending}
              onPress={() => transitionMutation.mutate('discard')}
            />
          </View>
        </Card>
      )}
    </ScrollView>
  );
}
