import React, { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as Haptics from 'expo-haptics';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  computeLiveSessionMetrics,
  type HydratedSessionSnapshot,
  type LocalFocusSession,
} from '@10k-soat/api-client';
import type { FocusMode } from '@10k-soat/contracts';
import { formatTimerClock } from '@10k-soat/design-tokens';
import { mobileApiClient, mobileLocalTimer } from '@/lib/api';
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

function hapticLight() {
  if (process.env.EXPO_OS === 'ios') {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  }
}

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
  const [isCompleting, setIsCompleting] = useState(false);
  const [localSession, setLocalSession] = useState<LocalFocusSession | null>(() =>
    mobileLocalTimer.getSnapshot(),
  );
  const celebratedRef = useRef<string | null>(null);

  useEffect(() => {
    const unsub = mobileLocalTimer.subscribe((next) => setLocalSession(next));
    void mobileLocalTimer.hydrate().then((restored) => {
      if (restored) setLocalSession(restored);
    });
    return unsub;
  }, []);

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
    refetchInterval: 30_000,
  });

  useEffect(() => {
    if (!activeQuery.isSuccess) return;
    void mobileLocalTimer.hydrateFromServer(activeQuery.data.data ?? null);
  }, [activeQuery.isSuccess, activeQuery.data]);

  useEffect(() => {
    if (!selectedSkillId && skillsQuery.data?.data?.[0]?.id) {
      setSelectedSkillId(skillsQuery.data.data[0].id);
    }
  }, [selectedSkillId, skillsQuery.data]);

  const invalidateDashboard = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['active-session'] }),
      queryClient.invalidateQueries({ queryKey: ['skills'] }),
      queryClient.invalidateQueries({ queryKey: ['sessions'] }),
      queryClient.invalidateQueries({ queryKey: ['analytics-overview'] }),
      queryClient.invalidateQueries({ queryKey: ['calendar-heatmap'] }),
      queryClient.invalidateQueries({ queryKey: ['streaks'] }),
    ]);
  };

  const skills = (skillsQuery.data?.data ?? []).filter((s) => s.status === 'ACTIVE');

  const live = localSession
    ? computeLiveSessionMetrics(
        {
          id: localSession.serverId ?? localSession.idempotencyKey,
          userSkillId: localSession.userSkillId,
          status: localSession.status,
          events: localSession.events,
        } satisfies HydratedSessionSnapshot,
        now,
      )
    : null;

  const activePlanned = localSession?.plannedDurationSeconds ?? null;
  const isTwoMinuteSession = activePlanned === 120;
  const twoMinuteComplete = Boolean(
    localSession && live && isTwoMinuteSession && live.focusedSeconds >= 120,
  );
  const canComplete = Boolean(live && live.focusedSeconds >= 60);

  useEffect(() => {
    if (twoMinuteComplete && localSession && celebratedRef.current !== localSession.idempotencyKey) {
      celebratedRef.current = localSession.idempotencyKey;
      if (process.env.EXPO_OS === 'ios') {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      }
    }
  }, [twoMinuteComplete, localSession]);

  const clockSeconds =
    localSession && live
      ? activePlanned
        ? twoMinuteComplete
          ? live.focusedSeconds
          : Math.max(0, activePlanned - live.focusedSeconds)
        : live.focusedSeconds
      : mode === 'CUSTOM'
        ? Math.max(1, Number(customMinutes) || 45) * 60
        : (MODES.find((m) => m.value === mode)?.defaultMins ?? 0) * 60;

  const ringPercent =
    localSession && live
      ? activePlanned
        ? Math.min(100, (live.focusedSeconds / activePlanned) * 100)
        : Math.min(100, ((live.focusedSeconds % 3600) / 3600) * 100)
      : 0;

  // Instant 0ms local start; syncs to backend asynchronously in background.
  const handleStart = (opts?: { twoMinute?: boolean }) => {
    setErrorMsg('');
    const skill = skills.find((s) => s.id === selectedSkillId);
    if (!skill) {
      setErrorMsg('Please select a skill first.');
      return;
    }
    const isTwoMin = Boolean(opts?.twoMinute);
    const plannedMins = isTwoMin
      ? 2
      : mode === 'CUSTOM'
        ? Math.max(1, Math.min(960, Number(customMinutes) || 45))
        : MODES.find((m) => m.value === mode)?.defaultMins;

    if (process.env.EXPO_OS === 'ios') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    }
    void mobileLocalTimer.start({
      userSkillId: skill.id,
      skillName: skill.displayName,
      skillColorHex: skill.colorHex,
      mode: isTwoMin ? 'CUSTOM' : mode,
      plannedDurationSeconds: plannedMins ? plannedMins * 60 : null,
      idempotencyKey: `mob-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      notes: notes.trim() || (isTwoMin ? '2-Minute Rule starter' : null),
    });
  };

  // Instant 0ms local transitions — zero spinners!
  const handleTransition = (action: 'pause' | 'resume' | 'breakStart' | 'breakEnd') => {
    setErrorMsg('');
    hapticLight();
    void mobileLocalTimer.transition(action);
  };

  const handleDiscard = () => {
    setErrorMsg('');
    hapticLight();
    void mobileLocalTimer.discard();
  };

  const handleComplete = async () => {
    if (!localSession || isCompleting) return;
    setErrorMsg('');
    setIsCompleting(true);
    try {
      const res = await mobileLocalTimer.complete({ notes: notes.trim() || undefined });
      if (process.env.EXPO_OS === 'ios') {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      }
      await invalidateDashboard();
      if (res.status === 'completed') {
        router.push(`/modals/create-journal?focusSessionId=${res.sessionId}&userSkillId=${res.userSkillId}`);
      }
      setNotes('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to complete session');
    } finally {
      setIsCompleting(false);
    }
  };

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

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ padding: spacing.base, gap: spacing.md, paddingBottom: spacing.xxl }}
    >
      {!localSession ? (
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
                    borderCurve: 'continuous',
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
              onPress={() => handleStart({ twoMinute: true })}
            />
          </View>

          {errorMsg ? (
            <ThemedText variant="caption" selectable style={{ color: colors.danger600 }}>
              {errorMsg}
            </ThemedText>
          ) : null}

          <View style={{ width: '100%', gap: spacing.sm }}>
            <Button
              title="Start Focus Session"
              disabled={!selectedSkillId}
              onPress={() => handleStart()}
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
            <Badge label={localSession.mode.replace('_', ' ')} tone="neutral" />
            {isTwoMinuteSession ? <Badge label="2-Min Rule" tone="green" /> : null}
            <Badge
              label={
                live?.phase === 'BREAK'
                  ? 'On Break'
                  : live?.phase === 'PAUSED'
                    ? 'Paused'
                    : 'Focusing'
              }
              tone={live?.phase === 'FOCUSED' ? 'green' : 'amber'}
            />
            <Badge
              label={
                localSession.syncStatus === 'syncing'
                  ? 'Syncing'
                  : localSession.syncStatus === 'synced'
                    ? 'Synced'
                    : 'Saved locally'
              }
              tone={localSession.syncStatus === 'synced' ? 'green' : 'neutral'}
            />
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
                2-Minute Spark Complete! Keep flowing or Finish &amp; Save.
              </ThemedText>
            </View>
          ) : null}

          <ThemedText variant="headline">{localSession.skillName}</ThemedText>

          <CircularTimer
            percent={ringPercent}
            color={
              live?.phase === 'BREAK'
                ? colors.amber600
                : live?.phase === 'PAUSED'
                  ? colors.textMuted
                  : colors.green500
            }
          >
            <ThemedText variant="micro">
              {live?.phase === 'BREAK' ? 'BREAK' : live?.phase === 'PAUSED' ? 'PAUSED' : 'FOCUSING'}
            </ThemedText>
            <ThemedText variant="display" style={tabularNums}>
              {formatTimerClock(clockSeconds)}
            </ThemedText>
            <ThemedText variant="micro" style={tabularNums}>
              Elapsed {formatTimerClock(live?.focusedSeconds ?? 0)}
            </ThemedText>
          </CircularTimer>

          <View style={{ flexDirection: 'row', gap: spacing.sm, width: '100%' }}>
            <View style={{ flex: 1, padding: spacing.sm, backgroundColor: colors.bgSubtle, borderRadius: radius.md, borderCurve: 'continuous', alignItems: 'center' }}>
              <ThemedText variant="micro">Focused</ThemedText>
              <ThemedText variant="bodyMedium" style={[{ color: colors.green700 }, tabularNums]}>
                {formatTimerClock(live?.focusedSeconds ?? 0)}
              </ThemedText>
            </View>
            <View style={{ flex: 1, padding: spacing.sm, backgroundColor: colors.bgSubtle, borderRadius: radius.md, borderCurve: 'continuous', alignItems: 'center' }}>
              <ThemedText variant="micro">Paused</ThemedText>
              <ThemedText variant="bodyMedium" style={tabularNums}>
                {formatTimerClock(live?.pausedSeconds ?? 0)}
              </ThemedText>
            </View>
            <View style={{ flex: 1, padding: spacing.sm, backgroundColor: colors.bgSubtle, borderRadius: radius.md, borderCurve: 'continuous', alignItems: 'center' }}>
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
                    onPress={() => handleTransition('pause')}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Button
                    title="Break"
                    variant="subtle"
                    onPress={() => handleTransition('breakStart')}
                  />
                </View>
              </View>
            ) : live?.phase === 'PAUSED' ? (
              <Button
                title="Resume"
                variant="secondary"
                onPress={() => handleTransition('resume')}
              />
            ) : live?.phase === 'BREAK' ? (
              <Button
                title="End Break"
                variant="secondary"
                onPress={() => handleTransition('breakEnd')}
              />
            ) : null}

            <Button
              title="Finish & Save"
              disabled={!canComplete}
              loading={isCompleting}
              onPress={() => void handleComplete()}
            />

            {!canComplete ? (
              <ThemedText variant="micro" style={{ textAlign: 'center' }}>
                Save unlocks after 1 minute of focused time
              </ThemedText>
            ) : null}

            <Button
              title="Discard Session"
              variant="subtle"
              onPress={handleDiscard}
            />
          </View>
        </Card>
      )}
    </ScrollView>
  );
}
