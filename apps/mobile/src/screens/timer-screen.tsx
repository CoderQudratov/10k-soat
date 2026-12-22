import React, { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, TextInput, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as Haptics from 'expo-haptics';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  GENERAL_FOCUS_SKILL_ID,
  GENERAL_FOCUS_SKILL_NAME,
  computeLiveSessionMetrics,
  type HydratedSessionSnapshot,
  type LocalFocusSession,
} from '@10k-soat/api-client';
import type { FocusMode } from '@10k-soat/contracts';
import { formatTimerClock } from '@10k-soat/design-tokens';
import { mobileApiClient, mobileLocalTimer } from '@/lib/api';
import { useMobileAuth } from '@/lib/auth-context';
import {
  cancelMobileFocusCompletionNotification,
  scheduleMobileFocusCompletionNotification,
} from '@/lib/local-reminders';
import { colors, radius, spacing, tabularNums } from '@/theme';
import { ThemedText } from '@/components/themed-text';
import { Badge } from '@/components/badge';
import { Button } from '@/components/button';
import { CircularTimer } from '@/components/circular-timer';
import { EmptyState } from '@/components/states';

type PresetKey = 'two-minute' | 'pomodoro' | 'deep-work' | 'flow' | 'custom';

const PRESETS: Array<{
  key: PresetKey;
  label: string;
  mode: FocusMode;
  minutes?: number;
  icon?: 'flash';
}> = [
  { key: 'two-minute', label: '2m', mode: 'CUSTOM', minutes: 2, icon: 'flash' },
  { key: 'pomodoro', label: '25m', mode: 'POMODORO', minutes: 25 },
  { key: 'deep-work', label: '50m', mode: 'DEEP_WORK', minutes: 50 },
  { key: 'flow', label: 'Flow', mode: 'FLOWTIME' },
  { key: 'custom', label: 'Custom', mode: 'CUSTOM', minutes: 35 },
];

const CUSTOM_QUICK_MINS = [15, 30, 45, 60, 90] as const;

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

  // Default to General Focus so timers ALWAYS work instantly in 0ms without picking a skill!
  const [selectedSkillId, setSelectedSkillId] = useState(
    params.skillId || GENERAL_FOCUS_SKILL_ID,
  );
  const [preset, setPreset] = useState<PresetKey>('pomodoro');
  const [customMinutes, setCustomMinutes] = useState('35');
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
      setPreset('two-minute');
    } else if (params.minutes) {
      const m = Number(params.minutes);
      if (Number.isFinite(m) && m >= 1 && m <= 720) {
        const rounded = Math.round(m);
        if (rounded === 2) setPreset('two-minute');
        else if (rounded === 25) setPreset('pomodoro');
        else if (rounded === 50) setPreset('deep-work');
        else {
          setCustomMinutes(String(rounded));
          setPreset('custom');
        }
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
    refetchInterval: 60_000,
  });

  useEffect(() => {
    if (!activeQuery.isSuccess) return;
    void mobileLocalTimer.hydrateFromServer(activeQuery.data.data ?? null);
  }, [activeQuery.isSuccess, activeQuery.data]);

  const skills = (skillsQuery.data?.data ?? []).filter((s) => s.status === 'ACTIVE');
  const activePreset = PRESETS.find((p) => p.key === preset) ?? PRESETS[1]!;

  const resolvedSkillMeta =
    selectedSkillId === GENERAL_FOCUS_SKILL_ID
      ? { id: GENERAL_FOCUS_SKILL_ID, name: GENERAL_FOCUS_SKILL_NAME, colorHex: colors.green500 }
      : skills.find((s) => s.id === selectedSkillId)
        ? {
            id: selectedSkillId,
            name: skills.find((s) => s.id === selectedSkillId)!.displayName,
            colorHex: skills.find((s) => s.id === selectedSkillId)!.colorHex ?? colors.green500,
          }
        : { id: GENERAL_FOCUS_SKILL_ID, name: GENERAL_FOCUS_SKILL_NAME, colorHex: colors.green500 };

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

  const previewMinutes =
    preset === 'custom'
      ? Math.max(1, Math.min(720, Number(customMinutes) || 35))
      : activePreset.minutes ?? 0;

  const clockSeconds =
    localSession && live
      ? activePlanned
        ? twoMinuteComplete
          ? live.focusedSeconds
          : Math.max(0, activePlanned - live.focusedSeconds)
        : live.focusedSeconds
      : previewMinutes * 60;

  const ringPercent =
    localSession && live
      ? activePlanned
        ? Math.min(100, (live.focusedSeconds / activePlanned) * 100)
        : Math.min(100, ((live.focusedSeconds % 3600) / 3600) * 100)
      : 0;

  const handleStart = () => {
    setErrorMsg('');
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    const mins = preset === 'custom' ? previewMinutes : activePreset.minutes;
    if (mins && mins > 0) {
      void scheduleMobileFocusCompletionNotification(mins * 60, resolvedSkillMeta.name);
    }
    void mobileLocalTimer.start({
      userSkillId: resolvedSkillMeta.id,
      skillName: resolvedSkillMeta.name,
      skillColorHex: resolvedSkillMeta.colorHex,
      mode: activePreset.mode,
      plannedDurationSeconds: mins ? mins * 60 : null,
      idempotencyKey: `mob-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      notes: notes.trim() || (preset === 'two-minute' ? '2-Minute Rule starter' : null),
    });
  };

  const handleTransition = (action: 'pause' | 'resume' | 'breakStart' | 'breakEnd') => {
    setErrorMsg('');
    hapticLight();
    if (action === 'pause' || action === 'breakStart') {
      void cancelMobileFocusCompletionNotification();
    } else if (localSession && live && localSession.plannedDurationSeconds) {
      const remaining = localSession.plannedDurationSeconds - live.focusedSeconds;
      if (remaining > 15) {
        void scheduleMobileFocusCompletionNotification(remaining, localSession.skillName);
      }
    }
    void mobileLocalTimer.transition(action);
  };

  const handleDiscard = () => {
    setErrorMsg('');
    hapticLight();
    void cancelMobileFocusCompletionNotification();
    void mobileLocalTimer.discard();
  };

  const handleComplete = async () => {
    if (!localSession || isCompleting) return;
    setErrorMsg('');
    setIsCompleting(true);
    try {
      void cancelMobileFocusCompletionNotification();
      const res = await mobileLocalTimer.complete({ notes: notes.trim() || undefined });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['active-session'] }),
        queryClient.invalidateQueries({ queryKey: ['skills'] }),
        queryClient.invalidateQueries({ queryKey: ['sessions'] }),
        queryClient.invalidateQueries({ queryKey: ['analytics-overview'] }),
        queryClient.invalidateQueries({ queryKey: ['calendar-heatmap'] }),
        queryClient.invalidateQueries({ queryKey: ['achievements'] }),
      ]);
      if (res.status === 'completed') {
        const safeSkillId =
          res.userSkillId &&
          res.userSkillId !== GENERAL_FOCUS_SKILL_ID &&
          !res.userSkillId.startsWith('local-')
            ? res.userSkillId
            : undefined;
        router.push(
          safeSkillId
            ? `/modals/create-journal?focusSessionId=${res.sessionId}&userSkillId=${safeSkillId}`
            : `/modals/create-journal?focusSessionId=${res.sessionId}`,
        );
      }
      setNotes('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not save session.');
    } finally {
      setIsCompleting(false);
    }
  };

  if (!hasToken) {
    return (
      <View style={{ flex: 1, padding: spacing.base, justifyContent: 'center' }}>
        <EmptyState
          title="Sign in to sync your timer"
          description="Your focus sessions, tasks, and progress stay connected across phone, web, and desktop."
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
      contentContainerStyle={{
        padding: spacing.base,
        gap: spacing.lg,
        paddingBottom: spacing.xxl,
        flexGrow: 1,
      }}
    >
      {!localSession ? (
        <View style={{ gap: spacing.lg, alignItems: 'center', paddingTop: spacing.xs }}>
          {/* Compact Skill Strip — General Focus first so nothing ever blocks Start! */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={{ width: '100%' }}
            contentContainerStyle={{ gap: spacing.xs, paddingHorizontal: 2 }}
          >
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ selected: resolvedSkillMeta.id === GENERAL_FOCUS_SKILL_ID }}
              onPress={() => setSelectedSkillId(GENERAL_FOCUS_SKILL_ID)}
              style={({ pressed }) => ({
                minHeight: 40,
                paddingHorizontal: spacing.md,
                borderRadius: radius.full,
                borderWidth: 1,
                borderColor:
                  resolvedSkillMeta.id === GENERAL_FOCUS_SKILL_ID
                    ? colors.textPrimary
                    : colors.borderDefault,
                backgroundColor:
                  resolvedSkillMeta.id === GENERAL_FOCUS_SKILL_ID
                    ? colors.textPrimary
                    : colors.bgSurface,
                flexDirection: 'row',
                alignItems: 'center',
                gap: 6,
                opacity: pressed ? 0.75 : 1,
              })}
            >
              <Ionicons
                name="sparkles-outline"
                size={14}
                color={
                  resolvedSkillMeta.id === GENERAL_FOCUS_SKILL_ID
                    ? colors.textOnAccent
                    : colors.textSecondary
                }
              />
              <ThemedText
                variant="caption"
                style={{
                  fontWeight: '600',
                  color:
                    resolvedSkillMeta.id === GENERAL_FOCUS_SKILL_ID
                      ? colors.textOnAccent
                      : colors.textPrimary,
                }}
              >
                General Focus
              </ThemedText>
            </Pressable>

            {skills.map((s) => {
              const active = resolvedSkillMeta.id === s.id;
              return (
                <Pressable
                  key={s.id}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  onPress={() => setSelectedSkillId(s.id)}
                  style={({ pressed }) => ({
                    minHeight: 40,
                    paddingHorizontal: spacing.md,
                    borderRadius: radius.full,
                    borderWidth: 1,
                    borderColor: active ? colors.green500 : colors.borderDefault,
                    backgroundColor: active ? colors.green50 : colors.bgSurface,
                    alignItems: 'center',
                    justifyContent: 'center',
                    opacity: pressed ? 0.75 : 1,
                  })}
                >
                  <ThemedText
                    variant="caption"
                    style={{
                      fontWeight: '600',
                      color: active ? colors.green700 : colors.textSecondary,
                    }}
                  >
                    {s.displayName}
                  </ThemedText>
                </Pressable>
              );
            })}

            <Pressable
              accessibilityRole="button"
              onPress={() => router.push('/modals/create-skill')}
              style={({ pressed }) => ({
                minHeight: 40,
                paddingHorizontal: spacing.md,
                borderRadius: radius.full,
                borderWidth: 1,
                borderStyle: 'dashed',
                borderColor: colors.borderDefault,
                backgroundColor: colors.bgSurface,
                flexDirection: 'row',
                alignItems: 'center',
                gap: 4,
                opacity: pressed ? 0.7 : 1,
              })}
            >
              <Ionicons name="add" size={16} color={colors.green700} />
              <ThemedText variant="caption" style={{ color: colors.green700, fontWeight: '600' }}>
                Skill
              </ThemedText>
            </Pressable>
          </ScrollView>

          {/* Calm Apple-style Segmented Duration Presets */}
          <View
            style={{
              flexDirection: 'row',
              width: '100%',
              backgroundColor: colors.bgSubtle,
              borderRadius: radius.md,
              borderCurve: 'continuous',
              padding: 4,
              gap: 4,
            }}
          >
            {PRESETS.map((p) => {
              const active = preset === p.key;
              return (
                <Pressable
                  key={p.key}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  onPress={() => {
                    hapticLight();
                    setPreset(p.key);
                  }}
                  style={({ pressed }) => ({
                    flex: 1,
                    minHeight: 40,
                    borderRadius: radius.sm + 2,
                    borderCurve: 'continuous',
                    backgroundColor: active ? colors.bgSurface : 'transparent',
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 3,
                    boxShadow: active ? '0 1px 3px rgba(22, 27, 34, 0.08)' : undefined,
                    opacity: pressed ? 0.75 : 1,
                  })}
                >
                  {p.icon === 'flash' ? (
                    <Ionicons
                      name="flash"
                      size={12}
                      color={active ? colors.green600 : colors.textMuted}
                    />
                  ) : null}
                  <ThemedText
                    variant="caption"
                    style={{
                      fontWeight: active ? '700' : '500',
                      color: active ? colors.textPrimary : colors.textSecondary,
                    }}
                  >
                    {p.label}
                  </ThemedText>
                </Pressable>
              );
            })}
          </View>

          {/* Centerpiece Circular Clock */}
          <View style={{ paddingVertical: spacing.sm }}>
            <CircularTimer percent={0} size={244} strokeWidth={11}>
              <ThemedText
                variant="micro"
                style={{ letterSpacing: 1.2, color: colors.textMuted, fontWeight: '600' }}
              >
                {preset === 'two-minute'
                  ? '2-MIN RULE'
                  : preset === 'flow'
                    ? 'FLOWTIME'
                    : 'READY'}
              </ThemedText>
              <ThemedText
                variant="display"
                style={[{ fontSize: 52, lineHeight: 58, marginTop: 2 }, tabularNums]}
              >
                {preset === 'flow' ? '00:00' : formatTimerClock(clockSeconds)}
              </ThemedText>
              <ThemedText
                variant="caption"
                numberOfLines={1}
                style={{ color: colors.textSecondary, maxWidth: 165, marginTop: 2 }}
              >
                {resolvedSkillMeta.name}
              </ThemedText>
            </CircularTimer>
          </View>

          {preset === 'custom' ? (
            <View style={{ width: '100%', gap: spacing.xs }}>
              <View style={{ flexDirection: 'row', gap: spacing.xs, justifyContent: 'center' }}>
                {CUSTOM_QUICK_MINS.map((m) => (
                  <Pressable
                    key={m}
                    onPress={() => setCustomMinutes(String(m))}
                    style={{
                      minHeight: 36,
                      paddingHorizontal: spacing.md,
                      borderRadius: radius.full,
                      borderWidth: 1,
                      borderColor:
                        Number(customMinutes) === m ? colors.green500 : colors.borderDefault,
                      backgroundColor:
                        Number(customMinutes) === m ? colors.green50 : colors.bgSurface,
                      justifyContent: 'center',
                    }}
                  >
                    <ThemedText
                      variant="caption"
                      style={{
                        color: Number(customMinutes) === m ? colors.green700 : colors.textSecondary,
                        fontWeight: '600',
                      }}
                    >
                      {m}m
                    </ThemedText>
                  </Pressable>
                ))}
              </View>
              <TextInput
                value={customMinutes}
                onChangeText={setCustomMinutes}
                keyboardType="numeric"
                placeholder="Custom minutes"
                placeholderTextColor={colors.textMuted}
                style={{
                  minHeight: 46,
                  borderRadius: radius.md,
                  borderCurve: 'continuous',
                  borderWidth: 1,
                  borderColor: colors.borderDefault,
                  backgroundColor: colors.bgSurface,
                  paddingHorizontal: spacing.md,
                  textAlign: 'center',
                  fontSize: 16,
                  fontWeight: '600',
                  color: colors.textPrimary,
                }}
              />
            </View>
          ) : null}

          {/* Subtle Single-Line Intention Field */}
          <TextInput
            value={notes}
            onChangeText={setNotes}
            placeholder="What are you focusing on? (optional)"
            placeholderTextColor={colors.textMuted}
            returnKeyType="done"
            style={{
              width: '100%',
              minHeight: 48,
              borderRadius: radius.md,
              borderCurve: 'continuous',
              borderWidth: 1,
              borderColor: colors.borderDefault,
              backgroundColor: colors.bgSurface,
              paddingHorizontal: spacing.md,
              fontSize: 15,
              color: colors.textPrimary,
            }}
          />

          {errorMsg ? (
            <ThemedText variant="caption" selectable style={{ color: colors.danger600 }}>
              {errorMsg}
            </ThemedText>
          ) : null}

          {/* Primary Always-Enabled 0ms Start Button */}
          <View style={{ width: '100%', gap: spacing.sm }}>
            <Button
              title={
                preset === 'two-minute'
                  ? 'Start 2-Min Spark'
                  : preset === 'flow'
                    ? 'Start Flow Session'
                    : `Start ${previewMinutes}-Min Focus`
              }
              size="lg"
              onPress={handleStart}
            />
            <Pressable
              accessibilityRole="button"
              onPress={() => router.push('/modals/add-session')}
              style={{ minHeight: 44, alignItems: 'center', justifyContent: 'center' }}
            >
              <ThemedText variant="caption" style={{ color: colors.textSecondary, fontWeight: '600' }}>
                Log a past session manually
              </ThemedText>
            </Pressable>
          </View>
        </View>
      ) : (
        /* Active Running Session — Calm, Uncluttered, 0ms Controls */
        <View style={{ gap: spacing.lg, alignItems: 'center', paddingTop: spacing.md }}>
          <View style={{ flexDirection: 'row', gap: spacing.xs, flexWrap: 'wrap', justifyContent: 'center' }}>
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
            {isTwoMinuteSession ? <Badge label="2-Min Rule" tone="green" /> : null}
            <Badge
              label={
                localSession.syncStatus === 'synced'
                  ? 'Synced'
                  : localSession.syncStatus === 'syncing'
                    ? 'Saving'
                    : 'Offline Copy'
              }
              tone={localSession.syncStatus === 'synced' ? 'green' : 'neutral'}
            />
          </View>

          <ThemedText variant="title" style={{ textAlign: 'center' }}>
            {localSession.skillName}
          </ThemedText>

          <CircularTimer
            percent={ringPercent}
            size={252}
            strokeWidth={12}
            color={
              live?.phase === 'BREAK'
                ? colors.amber600
                : live?.phase === 'PAUSED'
                  ? colors.textMuted
                  : colors.green500
            }
          >
            <ThemedText
              variant="micro"
              style={{ letterSpacing: 1.2, color: colors.textMuted, fontWeight: '600' }}
            >
              {live?.phase === 'BREAK'
                ? 'BREAK'
                : live?.phase === 'PAUSED'
                  ? 'PAUSED'
                  : twoMinuteComplete
                    ? 'SPARK DONE'
                    : 'FOCUSING'}
            </ThemedText>
            <ThemedText
              variant="display"
              style={[{ fontSize: 54, lineHeight: 60, marginTop: 2 }, tabularNums]}
            >
              {formatTimerClock(clockSeconds)}
            </ThemedText>
          </CircularTimer>

          {twoMinuteComplete ? (
            <ThemedText
              variant="caption"
              style={{ color: colors.green700, fontWeight: '600', textAlign: 'center' }}
            >
              Momentum started! Keep flowing or tap Finish &amp; Save.
            </ThemedText>
          ) : null}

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
                    size="lg"
                    onPress={() => handleTransition('pause')}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Button
                    title="Break"
                    variant="subtle"
                    size="lg"
                    onPress={() => handleTransition('breakStart')}
                  />
                </View>
              </View>
            ) : live?.phase === 'PAUSED' ? (
              <Button
                title="Resume Focus"
                variant="secondary"
                size="lg"
                onPress={() => handleTransition('resume')}
              />
            ) : live?.phase === 'BREAK' ? (
              <Button
                title="End Break"
                variant="secondary"
                size="lg"
                onPress={() => handleTransition('breakEnd')}
              />
            ) : null}

            <Button
              title="Finish & Save"
              size="lg"
              disabled={!canComplete}
              loading={isCompleting}
              onPress={() => void handleComplete()}
            />

            {!canComplete ? (
              <ThemedText variant="micro" style={{ textAlign: 'center' }}>
                Save unlocks after 1 minute of focus
              </ThemedText>
            ) : null}

            <Pressable
              accessibilityRole="button"
              onPress={handleDiscard}
              style={{ minHeight: 44, alignItems: 'center', justifyContent: 'center' }}
            >
              <ThemedText variant="caption" style={{ color: colors.textMuted, fontWeight: '600' }}>
                Discard Session
              </ThemedText>
            </Pressable>
          </View>
        </View>
      )}
    </ScrollView>
  );
}
