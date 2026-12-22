'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  Coffee,
  Pause,
  Play,
  Plus,
  Square,
  Trash2,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { computeLiveSessionMetrics, type HydratedSessionSnapshot } from '@10k-soat/api-client';
import type { FocusMode } from '@10k-soat/contracts';
import { formatTimerClock } from '@10k-soat/design-tokens';
import { useApi } from '@/providers/app-providers';
import { AppShell } from '@/components/layout/app-shell';
import { Card, CardHeader } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input, Select, Textarea } from '@/components/ui/input';
import { CircularProgress } from '@/components/ui/progress';
import { Modal } from '@/components/ui/modal';
import { AddSessionModal } from '@/components/features/add-session-modal';

const MODES: Array<{ value: FocusMode; label: string; defaultMinutes?: number }> = [
  { value: 'POMODORO', label: 'Pomodoro (25/5)', defaultMinutes: 25 },
  { value: 'DEEP_WORK', label: 'Deep Work (50m)', defaultMinutes: 50 },
  { value: 'FLOWTIME', label: 'Flowtime' },
  { value: 'STOPWATCH', label: 'Stopwatch' },
  { value: 'CUSTOM', label: 'Custom Duration', defaultMinutes: 45 },
];

function playFocusChime() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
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
  const { client, hydrated, hasToken } = useApi();

  const [selectedSkillId, setSelectedSkillId] = useState('');
  const [mode, setMode] = useState<FocusMode>('POMODORO');
  const [plannedMinutes, setPlannedMinutes] = useState('25');
  const [sessionNotes, setSessionNotes] = useState('');
  const [now, setNow] = useState(() => new Date());
  const [actionError, setActionError] = useState('');
  const [addManualOpen, setAddManualOpen] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [twoMinutePreset, setTwoMinutePreset] = useState(false);
  const chimedSessionRef = useRef<string | null>(null);

  // Post-completion journal modal state
  const [completedSessionId, setCompletedSessionId] = useState<string | null>(null);
  const [completedSkillId, setCompletedSkillId] = useState<string | undefined>(undefined);
  const [journalTitle, setJournalTitle] = useState('');
  const [journalNotes, setJournalNotes] = useState('');
  const [journalOutcomes, setJournalOutcomes] = useState('');

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const skillParam = params.get('skillId');
    const titleParam = params.get('title');
    const minutesParam = params.get('minutes');
    const presetParam = params.get('preset');
    if (skillParam) setSelectedSkillId(skillParam);
    if (titleParam) setSessionNotes(titleParam);
    if (presetParam === 'two-minute') {
      setTwoMinutePreset(true);
      setMode('CUSTOM');
      setPlannedMinutes('2');
    } else if (minutesParam) {
      const m = Number(minutesParam);
      if (Number.isFinite(m) && m >= 1 && m <= 960) {
        setPlannedMinutes(String(Math.round(m)));
        setMode(m === 25 ? 'POMODORO' : m === 50 ? 'DEEP_WORK' : 'CUSTOM');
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

  const activeQuery = useQuery({
    queryKey: ['active-session'],
    queryFn: () => client.getActiveSession(),
    enabled: hydrated && hasToken,
    refetchInterval: 15_000,
  });

  useEffect(() => {
    if (!selectedSkillId && skillsQuery.data?.data?.[0]?.id) {
      setSelectedSkillId(skillsQuery.data.data[0].id);
    }
  }, [selectedSkillId, skillsQuery.data]);

  const invalidateAll = async () => {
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

  const startMutation = useMutation({
    mutationFn: (opts?: { twoMinute?: boolean }) => {
      const isTwoMin = Boolean(opts?.twoMinute);
      const plannedSec = isTwoMin
        ? 120
        : mode === 'FLOWTIME' || mode === 'STOPWATCH'
          ? undefined
          : Math.max(1, Number(plannedMinutes) || 25) * 60;
      return client.startSession({
        userSkillId: selectedSkillId,
        mode: isTwoMin ? 'CUSTOM' : mode,
        plannedDurationSeconds: plannedSec,
        idempotencyKey: crypto.randomUUID(),
        notes: sessionNotes.trim() || (isTwoMin ? '2-Minute Rule starter' : undefined),
      });
    },
    onSuccess: async () => {
      setActionError('');
      await invalidateAll();
    },
    onError: (err) => setActionError(err instanceof Error ? err.message : 'Failed to start'),
  });

  const transitionMutation = useMutation({
    mutationFn: async (
      action: 'pause' | 'resume' | 'breakStart' | 'breakEnd' | 'complete' | 'abandon' | 'discard',
    ) => {
      const active = activeQuery.data?.data;
      if (!active) return null;
      switch (action) {
        case 'pause':
          return client.pauseSession(active.id);
        case 'resume':
          return client.resumeSession(active.id);
        case 'breakStart':
          return client.startBreak(active.id);
        case 'breakEnd':
          return client.endBreak(active.id);
        case 'complete': {
          const res = await client.completeSession(active.id, {
            notes: sessionNotes.trim() || active.notes || undefined,
          });
          setCompletedSessionId(res.data.session.id);
          setCompletedSkillId(res.data.session.userSkillId);
          setJournalTitle(
            `${active.userSkill.customName ?? active.userSkill.skill.name} Practice Reflection`,
          );
          setJournalNotes(sessionNotes.trim() || 'Completed focused practice session.');
          return res;
        }
        case 'abandon':
          return client.abandonSession(active.id);
        case 'discard':
          return client.discardSession(active.id);
      }
    },
    onSuccess: async () => {
      setActionError('');
      await invalidateAll();
    },
    onError: (err) => setActionError(err instanceof Error ? err.message : 'Action failed'),
  });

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

  const active = activeQuery.data?.data;
  const live = active
    ? computeLiveSessionMetrics(
        {
          id: active.id,
          userSkillId: active.userSkillId,
          status: active.status,
          events: active.events.map((e) => ({
            eventType: e.eventType,
            occurredAt: e.occurredAt,
          })),
        } satisfies HydratedSessionSnapshot,
        now,
      )
    : null;

  const activePlanned = active?.plannedDurationSeconds ?? null;
  const isTwoMinuteSession = activePlanned === 120;
  const twoMinuteComplete = Boolean(
    active && live && isTwoMinuteSession && live.focusedSeconds >= 120,
  );
  const displayClockSeconds =
    active && live
      ? activePlanned
        ? twoMinuteComplete
          ? live.focusedSeconds
          : Math.max(0, activePlanned - live.focusedSeconds)
        : live.focusedSeconds
      : mode === 'FLOWTIME' || mode === 'STOPWATCH'
        ? 0
        : (Number(plannedMinutes) || 25) * 60;

  const ringPercent =
    active && live
      ? activePlanned
        ? Math.min(100, (live.focusedSeconds / activePlanned) * 100)
        : Math.min(100, ((live.focusedSeconds % 3600) / 3600) * 100)
      : 0;

  const skills = (skillsQuery.data?.data ?? []).filter((s) => s.status === 'ACTIVE');

  useEffect(() => {
    const defaultTitle = '10K SOAT — Mastery & Deliberate Practice Tracking';
    if (active && live) {
      const prefix = active.status === 'PAUSED' ? 'Paused' : 'Focus';
      document.title = `${formatTimerClock(displayClockSeconds)} • ${prefix} — 10K SOAT`;
      if (
        soundEnabled &&
        activePlanned !== null &&
        live.focusedSeconds >= activePlanned &&
        active.status === 'ACTIVE' &&
        chimedSessionRef.current !== active.id
      ) {
        chimedSessionRef.current = active.id;
        playFocusChime();
      }
    } else {
      document.title = defaultTitle;
    }
    return () => {
      document.title = defaultTitle;
    };
  }, [active, live, displayClockSeconds, soundEnabled, activePlanned]);

  return (
    <AppShell>
      <div className="mx-auto max-w-3xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-[22px] font-bold tracking-tight text-[#161B22]">Focus Timer</h1>
            <p className="mt-1 text-[13px] text-[#57606A]">
              Only actual focused time counts toward mastery—pauses and breaks are tracked
              separately.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSoundEnabled((v) => !v)}
              aria-label={soundEnabled ? 'Mute timer chime' : 'Enable timer chime'}
              title={soundEnabled ? 'Completion chime enabled' : 'Completion chime muted'}
              className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-[12px] font-medium cursor-pointer transition-colors ${
                soundEnabled
                  ? 'border-[#C8E6CE] bg-[#EAF5ED] text-[#2D6A43]'
                  : 'border-[#E5E8EB] bg-white text-[#57606A]'
              }`}
            >
              {soundEnabled ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
              {soundEnabled ? 'Chime On' : 'Muted'}
            </button>
            <Button variant="secondary" onClick={() => setAddManualOpen(true)}>
              <Plus className="h-4 w-4" />
              Add Manual Session
            </Button>
          </div>
        </div>

        <Card className="p-6 md:p-8">
          {!active ? (
            <div className="flex flex-col items-center text-center space-y-6">
              <div className="grid w-full max-w-lg grid-cols-1 gap-3 sm:grid-cols-2 text-left">
                <Select
                  label="Focus Mode"
                  value={mode}
                  onChange={(e) => {
                    const nextMode = e.target.value as FocusMode;
                    setMode(nextMode);
                    const def = MODES.find((m) => m.value === nextMode)?.defaultMinutes;
                    if (def) setPlannedMinutes(String(def));
                  }}
                >
                  {MODES.map((m) => (
                    <option key={m.value} value={m.value}>
                      {m.label}
                    </option>
                  ))}
                </Select>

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
              </div>

              {mode === 'CUSTOM' || mode === 'POMODORO' || mode === 'DEEP_WORK' ? (
                <div className="w-full max-w-lg text-left">
                  <Input
                    label="Target Duration (Minutes)"
                    type="number"
                    min={1}
                    max={960}
                    value={plannedMinutes}
                    onChange={(e) => setPlannedMinutes(e.target.value)}
                  />
                </div>
              ) : null}

              <CircularProgress percent={0} size={220} strokeWidth={10}>
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#57606A]">
                  Ready
                </span>
                <span className="mt-1 text-[42px] font-bold tracking-tight text-[#161B22] tabular-nums">
                  {formatTimerClock(displayClockSeconds)}
                </span>
              </CircularProgress>

              <div className="w-full max-w-lg text-left">
                <Input
                  label="Session Goal / Note (Optional)"
                  placeholder={
                    twoMinutePreset
                      ? 'What small 2-minute step will start momentum?'
                      : 'What are you focusing on this block?'
                  }
                  value={sessionNotes}
                  onChange={(e) => setSessionNotes(e.target.value)}
                />
              </div>

              {/* Atomic Habits Two-Minute Rule Starter */}
              <div className="flex w-full max-w-lg flex-wrap items-center justify-between gap-3 rounded-xl border border-[#C8E6CE] bg-[#EAF5ED] px-4 py-3 text-left">
                <div className="flex min-w-0 flex-1 items-start gap-2.5">
                  <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white text-[#2D6A43] border border-[#C8E6CE]">
                    <Zap className="h-4 w-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-[13px] font-semibold text-[#2D6A43]">
                      Two-Minute Rule (Atomic Habits)
                    </p>
                    <p className="text-[12px] text-[#2D6A43]/80">
                      Scale resistance down to 2 minutes. Once you start, momentum takes over.
                    </p>
                  </div>
                </div>
                <Button
                  size="sm"
                  disabled={!selectedSkillId}
                  loading={startMutation.isPending}
                  onClick={() => startMutation.mutate({ twoMinute: true })}
                >
                  <Zap className="h-3.5 w-3.5" />
                  Start 2-Min Spark
                </Button>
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

              <Button
                size="lg"
                disabled={!selectedSkillId}
                loading={startMutation.isPending}
                onClick={() => startMutation.mutate(undefined)}
                className="px-8"
              >
                <Play className="h-4 w-4 fill-current" />
                Start Focus Session
              </Button>
            </div>
          ) : (
            <div className="flex flex-col items-center text-center space-y-6">
              <div className="flex flex-wrap items-center justify-center gap-2">
                <Badge tone="green">{active.mode.replace('_', ' ')}</Badge>
                {isTwoMinuteSession ? <Badge tone="green">2-Min Rule</Badge> : null}
                <Badge tone={live?.phase === 'FOCUSED' ? 'green' : 'amber'}>
                  {live?.phase ?? active.status}
                </Badge>
              </div>

              {twoMinuteComplete ? (
                <div className="w-full max-w-lg rounded-xl border border-[#C8E6CE] bg-[#EAF5ED] px-4 py-3 text-[13px] font-medium text-[#2D6A43]">
                  2-Minute Spark Complete! Momentum unlocked — keep flowing or Finish &amp; Save
                  your win.
                </div>
              ) : null}

              <div>
                <h2 className="text-[18px] font-semibold text-[#161B22]">
                  {active.userSkill.customName ?? active.userSkill.skill.name}
                </h2>
                {active.notes ? (
                  <p className="mt-1 text-[13px] text-[#57606A]">{active.notes}</p>
                ) : null}
              </div>

              <CircularProgress
                percent={ringPercent}
                size={232}
                strokeWidth={11}
                color={live?.phase === 'BREAK' ? '#D97706' : '#4F9A66'}
              >
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#57606A]">
                  {live?.phase === 'BREAK'
                    ? 'On Break'
                    : live?.phase === 'PAUSED'
                      ? 'Paused'
                      : 'Focusing'}
                </span>
                <span className="mt-1 text-[44px] font-bold tracking-tight text-[#161B22] tabular-nums">
                  {formatTimerClock(displayClockSeconds)}
                </span>
                <span className="mt-1 text-[12px] text-[#57606A] tabular-nums">
                  Elapsed: {formatTimerClock(live?.focusedSeconds ?? 0)}
                </span>
              </CircularProgress>

              {/* Breakdown Pills */}
              <div className="grid w-full max-w-md grid-cols-3 gap-3">
                <div className="rounded-xl border border-[#E5E8EB] bg-[#F7F8FA] p-3">
                  <p className="text-[11px] text-[#57606A]">Focused</p>
                  <p className="mt-0.5 text-[15px] font-semibold text-[#2D6A43] tabular-nums">
                    {formatTimerClock(live?.focusedSeconds ?? 0)}
                  </p>
                </div>
                <div className="rounded-xl border border-[#E5E8EB] bg-[#F7F8FA] p-3">
                  <p className="text-[11px] text-[#57606A]">Paused</p>
                  <p className="mt-0.5 text-[15px] font-semibold text-[#161B22] tabular-nums">
                    {formatTimerClock(live?.pausedSeconds ?? 0)}
                  </p>
                </div>
                <div className="rounded-xl border border-[#E5E8EB] bg-[#F7F8FA] p-3">
                  <p className="text-[11px] text-[#57606A]">Break</p>
                  <p className="mt-0.5 text-[15px] font-semibold text-[#161B22] tabular-nums">
                    {formatTimerClock(live?.breakSeconds ?? 0)}
                  </p>
                </div>
              </div>

              {actionError ? (
                <p className="rounded-lg bg-[#FEF2F2] px-3 py-2 text-[12px] text-[#DC2626]" role="alert">
                  {actionError}
                </p>
              ) : null}

              {/* Controls */}
              <div className="flex flex-wrap items-center justify-center gap-2.5">
                {live?.phase === 'FOCUSED' ? (
                  <>
                    <Button
                      variant="secondary"
                      loading={transitionMutation.isPending}
                      onClick={() => transitionMutation.mutate('pause')}
                    >
                      <Pause className="h-4 w-4" />
                      Pause
                    </Button>
                    <Button
                      variant="secondary"
                      loading={transitionMutation.isPending}
                      onClick={() => transitionMutation.mutate('breakStart')}
                    >
                      <Coffee className="h-4 w-4" />
                      Take Break
                    </Button>
                  </>
                ) : live?.phase === 'PAUSED' ? (
                  <Button
                    loading={transitionMutation.isPending}
                    onClick={() => transitionMutation.mutate('resume')}
                  >
                    <Play className="h-4 w-4 fill-current" />
                    Resume
                  </Button>
                ) : live?.phase === 'BREAK' ? (
                  <Button
                    loading={transitionMutation.isPending}
                    onClick={() => transitionMutation.mutate('breakEnd')}
                  >
                    <Play className="h-4 w-4 fill-current" />
                    End Break &amp; Focus
                  </Button>
                ) : null}

                <Button
                  variant="primary"
                  loading={transitionMutation.isPending}
                  onClick={() => transitionMutation.mutate('complete')}
                >
                  <CheckCircle2 className="h-4 w-4" />
                  Complete Session
                </Button>

                <Button
                  variant="ghost"
                  loading={transitionMutation.isPending}
                  onClick={() => transitionMutation.mutate('abandon')}
                >
                  <Square className="h-3.5 w-3.5" />
                  Abandon
                </Button>

                <Button
                  variant="ghost"
                  className="text-[#DC2626] hover:bg-[#FEF2F2]"
                  loading={transitionMutation.isPending}
                  onClick={() => transitionMutation.mutate('discard')}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Discard
                </Button>
              </div>
            </div>
          )}
        </Card>

        {active ? (
          <Card>
            <CardHeader title="Session Event Log" subtitle="Persisted server-authoritative timeline" />
            <div className="mt-3 divide-y divide-[#EEF1F4]">
              {active.events.map((ev) => (
                <div key={ev.id} className="flex items-center justify-between py-2 text-[12px]">
                  <span className="font-medium text-[#161B22]">{ev.eventType}</span>
                  <span className="text-[#57606A] tabular-nums">
                    {new Date(ev.occurredAt).toLocaleTimeString()}
                  </span>
                </div>
              ))}
            </div>
          </Card>
        ) : null}
      </div>

      <AddSessionModal open={addManualOpen} onClose={() => setAddManualOpen(false)} />

      <Modal
        open={Boolean(completedSessionId)}
        onClose={() => setCompletedSessionId(null)}
        title="Session Completed!"
        subtitle="Capture what you learned in your Practice Journal while it is fresh."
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
            label="Practice Notes"
            value={journalNotes}
            onChange={(e) => setJournalNotes(e.target.value)}
            required
          />
          <Textarea
            label="Key Outcomes (Optional)"
            placeholder="What clicked or what needs review next?"
            value={journalOutcomes}
            onChange={(e) => setJournalOutcomes(e.target.value)}
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setCompletedSessionId(null)}>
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
