'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cloud,
  CloudOff,
  Coffee,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Trash2,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import {
  computeLiveSessionMetrics,
  type HydratedSessionSnapshot,
  type LocalFocusSession,
} from '@10k-soat/api-client';
import type { FocusMode } from '@10k-soat/contracts';
import { formatTimerClock } from '@10k-soat/design-tokens';
import { useApi } from '@/providers/app-providers';
import { AppShell } from '@/components/layout/app-shell';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input, Select, Textarea } from '@/components/ui/input';
import { CircularProgress } from '@/components/ui/progress';
import { Modal } from '@/components/ui/modal';
import { AddSessionModal } from '@/components/features/add-session-modal';

type ModePreset = {
  id: string;
  mode: FocusMode;
  label: string;
  shortLabel: string;
  defaultMinutes?: number;
};

const MODE_PRESETS: ModePreset[] = [
  { id: 'pomodoro', mode: 'POMODORO', label: 'Pomodoro (25m)', shortLabel: 'Pomodoro', defaultMinutes: 25 },
  { id: 'deep-work', mode: 'DEEP_WORK', label: 'Deep Work (50m)', shortLabel: 'Deep Work', defaultMinutes: 50 },
  { id: 'two-minute', mode: 'CUSTOM', label: '2-Min Spark', shortLabel: '2-Min Spark', defaultMinutes: 2 },
  { id: 'flowtime', mode: 'FLOWTIME', label: 'Flowtime', shortLabel: 'Flowtime' },
  { id: 'stopwatch', mode: 'STOPWATCH', label: 'Stopwatch', shortLabel: 'Stopwatch' },
  { id: 'custom', mode: 'CUSTOM', label: 'Custom', shortLabel: 'Custom', defaultMinutes: 45 },
];

function playFocusChime() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(587.33, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.18);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.65);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.7);
  } catch {
    // Ignore autoplay or Web Audio API unavailability errors
  }
}

export default function FocusTimerPage() {
  const queryClient = useQueryClient();
  const { client, timer, hydrated, hasToken } = useApi();

  const [presetId, setPresetId] = useState<string>('pomodoro');
  const [selectedSkillId, setSelectedSkillId] = useState('');
  const [plannedMinutes, setPlannedMinutes] = useState('25');
  const [sessionNotes, setSessionNotes] = useState('');
  const [now, setNow] = useState(() => new Date());
  const [actionError, setActionError] = useState('');
  const [isCompleting, setIsCompleting] = useState(false);
  const [showTimeline, setShowTimeline] = useState(false);
  const [addManualOpen, setAddManualOpen] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [localSession, setLocalSession] = useState<LocalFocusSession | null>(() =>
    timer.getSnapshot(),
  );
  const chimedSessionRef = useRef<string | null>(null);

  // Post-completion journal modal state
  const [completedSessionId, setCompletedSessionId] = useState<string | null>(null);
  const [completedSkillId, setCompletedSkillId] = useState<string | undefined>(undefined);
  const [journalTitle, setJournalTitle] = useState('');
  const [journalNotes, setJournalNotes] = useState('');
  const [journalOutcomes, setJournalOutcomes] = useState('');

  // Subscribe to instant 0ms local timer state & hydrate from localStorage immediately.
  useEffect(() => {
    const unsubscribe = timer.subscribe((next) => {
      setLocalSession(next);
    });
    void timer.hydrate().then((restored) => {
      if (restored) setLocalSession(restored);
    });
    return unsubscribe;
  }, [timer]);

  // Read URL params when launched from Dashboard, Planner, or 2-Minute Rule.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const skillParam = params.get('skillId');
    const titleParam = params.get('title');
    const minutesParam = params.get('minutes');
    const presetParam = params.get('preset');
    if (skillParam) setSelectedSkillId(skillParam);
    if (titleParam) setSessionNotes(titleParam);
    if (presetParam === 'two-minute') {
      setPresetId('two-minute');
      setPlannedMinutes('2');
    } else if (minutesParam) {
      const m = Number(minutesParam);
      if (Number.isFinite(m) && m >= 1 && m <= 960) {
        const rounded = Math.round(m);
        setPlannedMinutes(String(rounded));
        setPresetId(
          rounded === 2
            ? 'two-minute'
            : rounded === 25
              ? 'pomodoro'
              : rounded === 50
                ? 'deep-work'
                : 'custom',
        );
      }
    }
  }, []);

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);

  const skillsQuery = useQuery({
    queryKey: ['skills'],
    queryFn: () => client.listUserSkills(),
    enabled: hydrated && hasToken,
  });

  // Adopt active session started on another device without ever blocking or clobbering local state.
  const activeQuery = useQuery({
    queryKey: ['active-session'],
    queryFn: () => client.getActiveSession(),
    enabled: hydrated && hasToken,
    refetchInterval: 30_000,
  });

  useEffect(() => {
    if (!activeQuery.isSuccess) return;
    void timer.hydrateFromServer(activeQuery.data.data ?? null);
  }, [activeQuery.isSuccess, activeQuery.data, timer]);

  useEffect(() => {
    if (!selectedSkillId && skillsQuery.data?.data?.[0]?.id) {
      setSelectedSkillId(skillsQuery.data.data[0].id);
    }
  }, [selectedSkillId, skillsQuery.data]);

  const skills = (skillsQuery.data?.data ?? []).filter((s) => s.status === 'ACTIVE');
  const currentPreset = MODE_PRESETS.find((p) => p.id === presetId) ?? MODE_PRESETS[0]!;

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

  const displayClockSeconds =
    localSession && live
      ? activePlanned
        ? twoMinuteComplete
          ? live.focusedSeconds
          : Math.max(0, activePlanned - live.focusedSeconds)
        : live.focusedSeconds
      : currentPreset.mode === 'FLOWTIME' || currentPreset.mode === 'STOPWATCH'
        ? 0
        : Math.max(1, Number(plannedMinutes) || 25) * 60;

  const ringPercent =
    localSession && live
      ? activePlanned
        ? Math.min(100, (live.focusedSeconds / activePlanned) * 100)
        : Math.min(100, ((live.focusedSeconds % 3600) / 3600) * 100)
      : 0;

  useEffect(() => {
    const defaultTitle = '10K SOAT — Mastery & Deliberate Practice Tracking';
    if (localSession && live) {
      const phaseLabel =
        live.phase === 'PAUSED' ? 'Paused' : live.phase === 'BREAK' ? 'Break' : 'Focus';
      document.title = `${formatTimerClock(displayClockSeconds)} • ${phaseLabel} — 10K SOAT`;
      if (
        soundEnabled &&
        activePlanned !== null &&
        live.focusedSeconds >= activePlanned &&
        live.phase === 'FOCUSED' &&
        chimedSessionRef.current !== localSession.idempotencyKey
      ) {
        chimedSessionRef.current = localSession.idempotencyKey;
        playFocusChime();
      }
    } else {
      document.title = defaultTitle;
    }
    return () => {
      document.title = defaultTitle;
    };
  }, [localSession, live, displayClockSeconds, soundEnabled, activePlanned]);

  const invalidateDashboard = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['active-session'] }),
      queryClient.invalidateQueries({ queryKey: ['skills'] }),
      queryClient.invalidateQueries({ queryKey: ['sessions'] }),
      queryClient.invalidateQueries({ queryKey: ['analytics-overview'] }),
      queryClient.invalidateQueries({ queryKey: ['calendar-heatmap'] }),
      queryClient.invalidateQueries({ queryKey: ['streaks'] }),
      queryClient.invalidateQueries({ queryKey: ['notifications-unread'] }),
    ]);
  };

  // Instant 0ms local start; syncs to backend asynchronously in background.
  const handleStart = (opts?: { twoMinute?: boolean }) => {
    setActionError('');
    const skill = skills.find((s) => s.id === selectedSkillId);
    if (!skill) {
      setActionError('Please select a skill first.');
      return;
    }
    const isTwoMin = Boolean(opts?.twoMinute) || presetId === 'two-minute';
    const modeToUse: FocusMode = isTwoMin ? 'CUSTOM' : currentPreset.mode;
    const plannedSec = isTwoMin
      ? 120
      : modeToUse === 'FLOWTIME' || modeToUse === 'STOPWATCH'
        ? null
        : Math.max(1, Math.min(960, Number(plannedMinutes) || 25)) * 60;

    void timer.start({
      userSkillId: skill.id,
      skillName: skill.displayName,
      skillColorHex: skill.colorHex,
      mode: modeToUse,
      plannedDurationSeconds: plannedSec,
      notes: sessionNotes.trim() || (isTwoMin ? '2-Minute Rule starter' : null),
      idempotencyKey: crypto.randomUUID(),
    });
  };

  // Instant 0ms local transitions — zero spinners!
  const handleTransition = (action: 'pause' | 'resume' | 'breakStart' | 'breakEnd') => {
    setActionError('');
    void timer.transition(action);
  };

  // Instant 0ms local discard; cancels server session quietly in background.
  const handleDiscard = () => {
    setActionError('');
    setShowTimeline(false);
    void timer.discard();
  };

  const handleComplete = async () => {
    if (!localSession || isCompleting) return;
    setActionError('');
    setIsCompleting(true);
    try {
      const skillName = localSession.skillName;
      const noteText = sessionNotes.trim() || localSession.notes || 'Completed focused practice session.';
      const result = await timer.complete({ notes: noteText });
      await invalidateDashboard();
      if (result.status === 'completed') {
        setCompletedSessionId(result.sessionId);
        setCompletedSkillId(result.userSkillId);
        setJournalTitle(`${skillName} Practice Reflection`);
        setJournalNotes(noteText);
      }
      setSessionNotes('');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not complete session');
    } finally {
      setIsCompleting(false);
    }
  };

  const journalMutation = useMutation({
    mutationFn: () =>
      client.createJournal({
        userSkillId: completedSkillId,
        focusSessionId: completedSessionId ?? undefined,
        title: journalTitle.trim(),
        notes: journalNotes.trim(),
        outcomes: journalOutcomes.trim() || undefined,
        tags: [],
      }),
    onSuccess: async () => {
      setCompletedSessionId(null);
      setJournalOutcomes('');
      await queryClient.invalidateQueries({ queryKey: ['journals'] });
    },
  });

  const renderSyncPill = (session: LocalFocusSession) => {
    if (session.syncStatus === 'syncing') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-[#F3F5F7] px-2.5 py-0.5 text-[11px] font-medium text-[#57606A]">
          <RefreshCw className="h-3 w-3 animate-spin" />
          Syncing
        </span>
      );
    }
    if (session.syncStatus === 'offline') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-[#FFF8E6] px-2.5 py-0.5 text-[11px] font-medium text-[#8A5A00]">
          <CloudOff className="h-3 w-3" />
          Saved locally
        </span>
      );
    }
    if (session.syncStatus === 'error') {
      return (
        <span
          title={session.lastError ?? 'Will retry on save'}
          className="inline-flex items-center gap-1 rounded-full bg-[#FFF8E6] px-2.5 py-0.5 text-[11px] font-medium text-[#8A5A00]"
        >
          <CloudOff className="h-3 w-3" />
          Local mode
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-[#EAF5ED] px-2.5 py-0.5 text-[11px] font-medium text-[#2D6A43]">
        <Cloud className="h-3 w-3" />
        Synced
      </span>
    );
  };

  const ringColor =
    live?.phase === 'BREAK'
      ? '#D97706'
      : live?.phase === 'PAUSED'
        ? '#8B949E'
        : '#4F9A66';

  return (
    <AppShell>
      <div className="mx-auto max-w-3xl space-y-6">
        {/* Clean Single-Row Header */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <h1 className="text-[22px] font-bold tracking-tight text-[#161B22]">Focus Timer</h1>
            <p className="mt-0.5 text-[13px] text-[#57606A]">
              Instant local timer with automatic background sync to your 10K mastery log.
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => setSoundEnabled((v) => !v)}
              aria-label={soundEnabled ? 'Mute timer chime' : 'Enable timer chime'}
              className={`inline-flex h-9 items-center gap-1.5 rounded-xl border px-3 text-[12px] font-medium transition-all duration-150 active:scale-[0.97] cursor-pointer ${
                soundEnabled
                  ? 'border-[#C8E6CE] bg-[#EAF5ED] text-[#2D6A43]'
                  : 'border-[#E5E8EB] bg-white text-[#57606A] hover:bg-[#F3F5F7]'
              }`}
            >
              {soundEnabled ? (
                <Volume2 className="h-3.5 w-3.5" />
              ) : (
                <VolumeX className="h-3.5 w-3.5" />
              )}
              {soundEnabled ? 'Chime On' : 'Muted'}
            </button>
            <Button variant="secondary" onClick={() => setAddManualOpen(true)}>
              <Plus className="h-4 w-4" />
              Log Session
            </Button>
          </div>
        </div>

        {/* Main Focus Stage */}
        <Card className="p-6 md:p-10">
          {!localSession ? (
            <div className="flex flex-col items-center space-y-7 text-center">
              {/* iOS-Style Segmented Mode Pill Bar */}
              <div className="w-full overflow-x-auto">
                <div className="mx-auto inline-flex min-w-max items-center gap-1 rounded-2xl border border-[#E5E8EB] bg-[#F3F5F7] p-1">
                  {MODE_PRESETS.map((preset) => {
                    const active = presetId === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => {
                          setPresetId(preset.id);
                          if (preset.defaultMinutes) {
                            setPlannedMinutes(String(preset.defaultMinutes));
                          }
                        }}
                        className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-[12px] font-semibold transition-all duration-150 cursor-pointer ${
                          active
                            ? 'bg-white text-[#161B22] shadow-[0_1px_3px_rgba(16,24,40,0.08)]'
                            : 'text-[#57606A] hover:text-[#161B22]'
                        }`}
                      >
                        {preset.id === 'two-minute' ? (
                          <Zap className={`h-3.5 w-3.5 ${active ? 'text-[#2D6A43]' : ''}`} />
                        ) : null}
                        {preset.shortLabel}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Clean Circular Clock */}
              <CircularProgress percent={0} size={248} strokeWidth={10} trackColor="#EEF1F4">
                <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#8B949E]">
                  {presetId === 'two-minute' ? '2-Min Spark' : 'Ready'}
                </span>
                <span className="mt-1.5 text-[48px] font-bold leading-none tracking-tight text-[#161B22] tabular-nums">
                  {formatTimerClock(displayClockSeconds)}
                </span>
                <span className="mt-2 text-[12px] text-[#57606A]">
                  {skills.find((s) => s.id === selectedSkillId)?.displayName ?? 'Choose a skill'}
                </span>
              </CircularProgress>

              {/* Minimal Setup Inputs */}
              <div className="grid w-full max-w-lg grid-cols-1 gap-3 text-left sm:grid-cols-2">
                <Select
                  label="Skill"
                  value={selectedSkillId}
                  onChange={(e) => setSelectedSkillId(e.target.value)}
                >
                  <option value="">Select skill...</option>
                  {skills.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.displayName}
                    </option>
                  ))}
                </Select>

                {currentPreset.mode === 'FLOWTIME' || currentPreset.mode === 'STOPWATCH' ? (
                  <div className="space-y-1.5">
                    <span className="block text-[12px] font-medium text-[#161B22]">Duration</span>
                    <div className="flex h-9 items-center rounded-lg border border-[#E5E8EB] bg-[#F7F8FA] px-3 text-[13px] text-[#57606A]">
                      Open-ended (counts up)
                    </div>
                  </div>
                ) : (
                  <Input
                    label="Target Duration (Minutes)"
                    type="number"
                    min={1}
                    max={960}
                    value={plannedMinutes}
                    onChange={(e) => setPlannedMinutes(e.target.value)}
                  />
                )}
              </div>

              <div className="w-full max-w-lg text-left">
                <Input
                  label="Session Goal (Optional)"
                  placeholder={
                    presetId === 'two-minute'
                      ? 'What small 2-minute step will start momentum?'
                      : 'What are you focusing on this block?'
                  }
                  value={sessionNotes}
                  onChange={(e) => setSessionNotes(e.target.value)}
                />
              </div>

              {skills.length === 0 ? (
                <p className="text-[13px] text-[#57606A]">
                  Add an active skill in{' '}
                  <Link href="/skills" className="font-medium text-[#4F9A66] hover:underline">
                    My Skills
                  </Link>{' '}
                  to start a session.
                </p>
              ) : null}

              {actionError ? (
                <p className="text-[12px] text-[#DC2626]" role="alert">
                  {actionError}
                </p>
              ) : null}

              {/* Primary CTA + Quick 2-Minute Rule Action */}
              <div className="flex flex-wrap items-center justify-center gap-3">
                <Button
                  size="lg"
                  disabled={!selectedSkillId}
                  onClick={() => handleStart()}
                  className="px-9 rounded-full shadow-[0_6px_20px_rgba(79,154,102,0.28)]"
                >
                  <Play className="h-4 w-4 fill-current" />
                  {presetId === 'two-minute' ? 'Start 2-Min Spark' : 'Start Focus Session'}
                </Button>

                {presetId !== 'two-minute' ? (
                  <Button
                    size="lg"
                    variant="secondary"
                    disabled={!selectedSkillId}
                    onClick={() => handleStart({ twoMinute: true })}
                    className="rounded-full border-[#C8E6CE] bg-[#EAF5ED] text-[#2D6A43] hover:bg-[#DCF0E2]"
                  >
                    <Zap className="h-4 w-4" />
                    2-Min Spark
                  </Button>
                ) : null}
              </div>

              {/* Compact Atomic Habits Hint */}
              <div className="w-full max-w-lg rounded-2xl border border-[#EEF1F4] bg-[#F7F8FA] px-4 py-3 text-left">
                <p className="text-[12px] text-[#57606A]">
                  <strong className="font-semibold text-[#161B22]">Two-Minute Rule:</strong> scale
                  any task down to a 2-minute start. Once momentum kicks in, keep flowing past
                  02:00 seamlessly.
                </p>
              </div>
            </div>
          ) : (
            <div className="flex flex-col items-center space-y-6 text-center">
              {/* Calm Status Pills */}
              <div className="flex flex-wrap items-center justify-center gap-2">
                <Badge tone="neutral">{localSession.mode.replace('_', ' ')}</Badge>
                {isTwoMinuteSession ? <Badge tone="green">2-Min Rule</Badge> : null}
                <Badge tone={live?.phase === 'FOCUSED' ? 'green' : 'amber'}>
                  {live?.phase === 'BREAK'
                    ? 'On Break'
                    : live?.phase === 'PAUSED'
                      ? 'Paused'
                      : 'Focusing'}
                </Badge>
                {renderSyncPill(localSession)}
              </div>

              <div>
                <h2 className="text-[20px] font-semibold tracking-tight text-[#161B22]">
                  {localSession.skillName}
                </h2>
                {localSession.notes ? (
                  <p className="mt-1 text-[13px] text-[#57606A]">{localSession.notes}</p>
                ) : null}
              </div>

              {twoMinuteComplete ? (
                <div className="w-full max-w-md rounded-2xl border border-[#C8E6CE] bg-[#EAF5ED] px-4 py-3 text-[13px] font-medium text-[#2D6A43]">
                  2-Minute Spark complete! Momentum unlocked — keep flowing or Finish &amp; Save.
                </div>
              ) : null}

              {/* Smooth 248px Progress Ring */}
              <CircularProgress
                percent={ringPercent}
                size={248}
                strokeWidth={11}
                color={ringColor}
                trackColor="#EEF1F4"
              >
                <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#8B949E]">
                  {live?.phase === 'BREAK'
                    ? 'Break'
                    : live?.phase === 'PAUSED'
                      ? 'Paused'
                      : twoMinuteComplete
                        ? 'Flowing'
                        : 'Focusing'}
                </span>
                <span className="mt-1.5 text-[48px] font-bold leading-none tracking-tight text-[#161B22] tabular-nums">
                  {formatTimerClock(displayClockSeconds)}
                </span>
                <span className="mt-2 text-[12px] text-[#57606A] tabular-nums">
                  Elapsed {formatTimerClock(live?.focusedSeconds ?? 0)}
                </span>
              </CircularProgress>

              {/* Soft Stats Tiles */}
              <div className="grid w-full max-w-md grid-cols-3 gap-2.5">
                <div className="rounded-2xl border border-[#EEF1F4] bg-[#F7F8FA] py-3 px-2">
                  <p className="text-[11px] font-medium text-[#8B949E]">Focused</p>
                  <p className="mt-0.5 text-[15px] font-semibold text-[#2D6A43] tabular-nums">
                    {formatTimerClock(live?.focusedSeconds ?? 0)}
                  </p>
                </div>
                <div className="rounded-2xl border border-[#EEF1F4] bg-[#F7F8FA] py-3 px-2">
                  <p className="text-[11px] font-medium text-[#8B949E]">Paused</p>
                  <p className="mt-0.5 text-[15px] font-semibold text-[#161B22] tabular-nums">
                    {formatTimerClock(live?.pausedSeconds ?? 0)}
                  </p>
                </div>
                <div className="rounded-2xl border border-[#EEF1F4] bg-[#F7F8FA] py-3 px-2">
                  <p className="text-[11px] font-medium text-[#8B949E]">Break</p>
                  <p className="mt-0.5 text-[15px] font-semibold text-[#161B22] tabular-nums">
                    {formatTimerClock(live?.breakSeconds ?? 0)}
                  </p>
                </div>
              </div>

              {actionError ? (
                <p className="text-[12px] text-[#DC2626]" role="alert">
                  {actionError}
                </p>
              ) : null}

              {/* Clean iOS Control Bar — Zero Multi-Button Spinners */}
              <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                {live?.phase === 'FOCUSED' ? (
                  <>
                    <Button
                      size="lg"
                      variant="secondary"
                      onClick={() => handleTransition('pause')}
                      className="rounded-full px-6"
                    >
                      <Pause className="h-4 w-4" />
                      Pause
                    </Button>
                    <Button
                      size="lg"
                      variant="subtle"
                      onClick={() => handleTransition('breakStart')}
                      className="rounded-full px-5"
                    >
                      <Coffee className="h-4 w-4" />
                      Break
                    </Button>
                  </>
                ) : live?.phase === 'PAUSED' ? (
                  <Button
                    size="lg"
                    variant="secondary"
                    onClick={() => handleTransition('resume')}
                    className="rounded-full px-7"
                  >
                    <Play className="h-4 w-4 fill-current text-[#4F9A66]" />
                    Resume
                  </Button>
                ) : live?.phase === 'BREAK' ? (
                  <Button
                    size="lg"
                    variant="secondary"
                    onClick={() => handleTransition('breakEnd')}
                    className="rounded-full px-7"
                  >
                    <Play className="h-4 w-4 fill-current text-[#4F9A66]" />
                    End Break
                  </Button>
                ) : null}

                <Button
                  size="lg"
                  disabled={!canComplete}
                  loading={isCompleting}
                  onClick={() => void handleComplete()}
                  className="rounded-full px-7 shadow-[0_6px_20px_rgba(79,154,102,0.22)]"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  Finish &amp; Save
                </Button>
              </div>

              <div className="flex flex-col items-center gap-2">
                {!canComplete ? (
                  <p className="text-[11px] text-[#8B949E]">
                    Save unlocks after 1 minute of focused time
                  </p>
                ) : null}
                <button
                  type="button"
                  onClick={handleDiscard}
                  className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[12px] font-medium text-[#8B949E] transition-colors hover:bg-[#FEF2F2] hover:text-[#DC2626] cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Discard session
                </button>
              </div>
            </div>
          )}
        </Card>

        {/* Quiet Collapsible Timeline */}
        {localSession ? (
          <Card padding={false} className="overflow-hidden">
            <button
              type="button"
              onClick={() => setShowTimeline((v) => !v)}
              className="flex w-full items-center justify-between px-5 py-3.5 text-left hover:bg-[#F7F8FA] transition-colors cursor-pointer"
            >
              <span className="text-[13px] font-semibold text-[#161B22]">
                Session Timeline ({localSession.events.length})
              </span>
              {showTimeline ? (
                <ChevronUp className="h-4 w-4 text-[#8B949E]" />
              ) : (
                <ChevronDown className="h-4 w-4 text-[#8B949E]" />
              )}
            </button>
            {showTimeline ? (
              <div className="divide-y divide-[#EEF1F4] border-t border-[#EEF1F4] px-5 pb-3">
                {localSession.events.map((ev, idx) => (
                  <div
                    key={`${ev.eventType}-${ev.occurredAt}-${idx}`}
                    className="flex items-center justify-between py-2.5 text-[12px]"
                  >
                    <span className="font-medium text-[#161B22]">
                      {ev.eventType.replace('_', ' ')}
                    </span>
                    <span className="text-[#57606A] tabular-nums">
                      {new Date(ev.occurredAt).toLocaleTimeString()}
                    </span>
                  </div>
                ))}
              </div>
            ) : null}
          </Card>
        ) : null}
      </div>

      <AddSessionModal open={addManualOpen} onClose={() => setAddManualOpen(false)} />

      {/* Post-completion reflection modal */}
      <Modal
        open={Boolean(completedSessionId)}
        onClose={() => setCompletedSessionId(null)}
        title="Session Completed"
        subtitle="Capture what you learned while it's fresh in mind."
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            journalMutation.mutate();
          }}
          className="space-y-4"
        >
          <Input
            label="Reflection Title"
            value={journalTitle}
            onChange={(e) => setJournalTitle(e.target.value)}
            required
          />
          <Textarea
            label="Notes"
            value={journalNotes}
            onChange={(e) => setJournalNotes(e.target.value)}
            required
          />
          <Textarea
            label="Key Outcomes (Optional)"
            placeholder="What concrete breakthrough or output did you finish?"
            value={journalOutcomes}
            onChange={(e) => setJournalOutcomes(e.target.value)}
          />
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setCompletedSessionId(null)}
            >
              Skip
            </Button>
            <Button type="submit" loading={journalMutation.isPending}>
              Save to Journal
            </Button>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}
