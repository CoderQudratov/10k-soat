import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  GENERAL_FOCUS_SKILL_ID,
  GENERAL_FOCUS_SKILL_NAME,
  computeLiveSessionMetrics,
} from '@10k-soat/api-client';
import type { FocusMode } from '@10k-soat/contracts';
import { formatTimerClock } from '@10k-soat/design-tokens';
import { useQuery, useQueryClient } from '@tanstack/react-query';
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
import { createOfflineQueryFn, generateUuid } from '../lib/desktop-runtime.js';
import { useRouter } from '../lib/router.js';
import { useDesktopApp } from '../providers/desktop-providers.js';
import {
  Badge,
  Button,
  Card,
  CircularTimerRing,
  Input,
  Textarea,
} from '../components/ui/index.js';
import { AddSessionModal } from '../components/features/add-session-modal.js';

type PresetId = 'two_min' | 'pomodoro' | 'deep_work' | 'flowtime' | 'stopwatch' | 'custom';

const PRESETS: Array<{
  id: PresetId;
  label: string;
  subtitle: string;
  mode: FocusMode;
  minutes: number | null;
  highlight?: boolean;
}> = [
  { id: 'two_min', label: '2-Min Spark', subtitle: 'Atomic Habits start', mode: 'CUSTOM', minutes: 2, highlight: true },
  { id: 'pomodoro', label: 'Pomodoro', subtitle: '25 min sprint', mode: 'POMODORO', minutes: 25 },
  { id: 'deep_work', label: 'Deep Work', subtitle: '50 min block', mode: 'DEEP_WORK', minutes: 50 },
  { id: 'flowtime', label: 'Flowtime', subtitle: 'Open-ended flow', mode: 'FLOWTIME', minutes: null },
  { id: 'stopwatch', label: 'Stopwatch', subtitle: 'Count up freely', mode: 'STOPWATCH', minutes: null },
  { id: 'custom', label: 'Custom', subtitle: 'Pick duration', mode: 'CUSTOM', minutes: 35 },
];

function playChime() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(660, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.16);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.55);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.6);
  } catch {
    // ignore audio block
  }
}

export function FocusPage() {
  const { client, timer, timerSession, hasToken, refreshPendingCount, refreshDbStats } =
    useDesktopApp();
  const { params } = useRouter();
  const queryClient = useQueryClient();

  const initialPreset = (params.get('preset') as PresetId | null) ?? 'pomodoro';
  const initialSkillId = params.get('skillId') ?? '';

  const [selectedSkillId, setSelectedSkillId] = useState(initialSkillId);
  const [preset, setPreset] = useState<PresetId>(
    PRESETS.some((p) => p.id === initialPreset) ? initialPreset : 'pomodoro',
  );
  const [customMinutes, setCustomMinutes] = useState('35');
  const [notes, setNotes] = useState('');
  const [chimeOn, setChimeOn] = useState(true);
  const [completing, setCompleting] = useState(false);
  const [manualOpen, setManualOpen] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [nowTick, setNowTick] = useState(() => Date.now());
  const chimedRef = useRef<Set<string>>(new Set());

  const skillsQuery = useQuery({
    queryKey: ['skills', 'active'],
    enabled: hasToken,
    queryFn: createOfflineQueryFn('skills', 'active', () => client.listUserSkills()),
  });
  const skills = skillsQuery.data?.data ?? [];

  useEffect(() => {
    const p = params.get('preset') as PresetId | null;
    if (p && PRESETS.some((x) => x.id === p)) setPreset(p);
    const s = params.get('skillId');
    if (s) setSelectedSkillId(s);
  }, [params]);

  useEffect(() => {
    if (!timerSession) return;
    const id = window.setInterval(() => setNowTick(Date.now()), 250);
    return () => window.clearInterval(id);
  }, [timerSession]);

  const activePreset = PRESETS.find((p) => p.id === preset) ?? PRESETS[1]!;
  const resolvedSkillId = selectedSkillId || skills[0]?.id || GENERAL_FOCUS_SKILL_ID;
  const selectedSkill = skills.find((s) => s.id === resolvedSkillId);
  const selectedSkillName = selectedSkill?.displayName ?? GENERAL_FOCUS_SKILL_NAME;

  const metrics = useMemo(() => {
    if (!timerSession) return null;
    return computeLiveSessionMetrics(
      {
        id: timerSession.serverId ?? timerSession.idempotencyKey,
        userSkillId: timerSession.userSkillId,
        status: timerSession.status,
        events: timerSession.events,
      },
      new Date(nowTick),
    );
  }, [timerSession, nowTick]);

  const currentPhase = useMemo(() => {
    if (!timerSession) return 'IDLE';
    const last = timerSession.events[timerSession.events.length - 1];
    if (last?.eventType === 'BREAK_STARTED') return 'BREAK';
    return timerSession.status === 'ACTIVE' ? 'FOCUSED' : 'PAUSED';
  }, [timerSession]);

  useEffect(() => {
    if (!timerSession || !metrics || !chimeOn) return;
    const planned = timerSession.plannedDurationSeconds;
    if (
      planned &&
      planned > 0 &&
      metrics.focusedSeconds >= planned &&
      timerSession.status === 'ACTIVE' &&
      !chimedRef.current.has(timerSession.idempotencyKey)
    ) {
      chimedRef.current.add(timerSession.idempotencyKey);
      playChime();
    }
  }, [chimeOn, metrics, timerSession]);

  const handleStart = () => {
    setError(null);
    setFeedback(null);
    const mins =
      preset === 'custom' ? Math.max(1, Number(customMinutes) || 25) : activePreset.minutes;
    void timer.start({
      userSkillId: selectedSkill?.id ?? GENERAL_FOCUS_SKILL_ID,
      skillName: selectedSkillName,
      skillColorHex: selectedSkill?.colorHex ?? '#4F9A66',
      mode: activePreset.mode,
      plannedDurationSeconds: mins ? mins * 60 : null,
      notes: notes.trim() || null,
      idempotencyKey: generateUuid(),
    });
  };

  const handleComplete = async () => {
    setError(null);
    setFeedback(null);
    setCompleting(true);
    try {
      const res = await timer.complete({ notes: notes.trim() || undefined });
      await refreshPendingCount();
      await refreshDbStats();
      await queryClient.invalidateQueries();
      setNotes('');
      setFeedback(
        res.status === 'queued'
          ? 'Session saved offline in local SQLite queue. It will sync automatically!'
          : 'Session completed and synced across Web, Mobile, and Desktop.',
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not complete session');
    } finally {
      setCompleting(false);
    }
  };

  const plannedSec = timerSession?.plannedDurationSeconds ?? null;
  const displayClock = timerSession && metrics
    ? plannedSec && plannedSec > 0
      ? formatTimerClock(Math.max(0, plannedSec - metrics.focusedSeconds))
      : formatTimerClock(metrics.focusedSeconds)
    : formatTimerClock(
        (preset === 'custom' ? Math.max(1, Number(customMinutes) || 25) : activePreset.minutes ?? 0) *
          60,
      );

  const ringProgress =
    timerSession && metrics
      ? plannedSec && plannedSec > 0
        ? Math.min(1, metrics.focusedSeconds / plannedSec)
        : (metrics.focusedSeconds % 3600) / 3600
      : 0;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[24px] font-bold tracking-tight text-[#161B22]">Focus Timer</h1>
          <p className="mt-1 text-[13px] text-[#57606A]">
            0ms local-first timer with OS tray sync, native notifications, and offline SQLite backup.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant={chimeOn ? 'secondary' : 'outline'}
            size="sm"
            onClick={() => setChimeOn((v) => !v)}
          >
            {chimeOn ? <Volume2 className="h-3.5 w-3.5 text-[#4F9A66]" /> : <VolumeX className="h-3.5 w-3.5" />}
            {chimeOn ? 'Chime On' : 'Chime Off'}
          </Button>
          <Button variant="outline" size="sm" onClick={() => setManualOpen(true)}>
            <Plus className="h-3.5 w-3.5" />
            Add Manual Session
          </Button>
        </div>
      </div>

      <Card padding="lg" className="mx-auto max-w-3xl">
          {!timerSession ? (
            <div className="space-y-6">
              {/* Skill Picker Pills — General Focus always available for 0ms start */}
              <div>
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[#8B949E]">
                  Skill
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedSkillId(GENERAL_FOCUS_SKILL_ID)}
                    className={`rounded-full border px-3.5 py-1.5 text-[12px] font-medium transition-all cursor-pointer ${
                      resolvedSkillId === GENERAL_FOCUS_SKILL_ID
                        ? 'border-[#161B22] bg-[#161B22] text-white shadow-xs'
                        : 'border-[#E5E8EB] bg-[#F7F8FA] text-[#57606A] hover:bg-[#EEF1F4]'
                    }`}
                  >
                    {GENERAL_FOCUS_SKILL_NAME}
                  </button>
                  {skills.map((skill) => {
                    const active = skill.id === resolvedSkillId;
                    return (
                      <button
                        key={skill.id}
                        type="button"
                        onClick={() => setSelectedSkillId(skill.id)}
                        className={`rounded-full border px-3.5 py-1.5 text-[12px] font-medium transition-all cursor-pointer ${
                          active
                            ? 'border-[#161B22] bg-[#161B22] text-white shadow-xs'
                            : 'border-[#E5E8EB] bg-[#F7F8FA] text-[#57606A] hover:bg-[#EEF1F4]'
                        }`}
                      >
                        {skill.displayName}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Mode Grid */}
              <div>
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[#8B949E]">
                  Focus Method
                </p>
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                  {PRESETS.map((p) => {
                    const active = p.id === preset;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setPreset(p.id)}
                        className={`rounded-2xl border p-3 text-left transition-all cursor-pointer ${
                          active
                            ? 'border-[#4F9A66] bg-[#EAF5ED] ring-1 ring-[#4F9A66]/20'
                            : 'border-[#E5E8EB] bg-white hover:bg-[#F7F8FA]'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-[13px] font-semibold text-[#161B22]">{p.label}</span>
                          {p.highlight ? <Zap className="h-3.5 w-3.5 text-[#4F9A66]" /> : null}
                        </div>
                        <span className="mt-0.5 block text-[11px] text-[#57606A]">{p.subtitle}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {preset === 'custom' ? (
                <div className="max-w-[180px]">
                  <Input
                    label="Custom minutes"
                    type="number"
                    min={1}
                    max={240}
                    value={customMinutes}
                    onChange={(e) => setCustomMinutes(e.target.value)}
                  />
                </div>
              ) : null}

              <div className="flex flex-col items-center gap-4 pt-2">
                <CircularTimerRing progress={0} size={220} strokeWidth={10}>
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[#8B949E]">
                    {activePreset.label}
                  </span>
                  <span className="mt-1 text-[44px] font-bold tracking-tight text-[#161B22] tabular-nums">
                    {displayClock}
                  </span>
                  <span className="mt-1 text-[12px] text-[#57606A] truncate max-w-[160px]">
                    {selectedSkillName}
                  </span>
                </CircularTimerRing>

                <div className="w-full max-w-md">
                  <Input
                    placeholder="Session intention (optional)..."
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                  />
                </div>

                <Button size="lg" onClick={handleStart} className="px-10">
                  <Play className="h-4 w-4" />
                  Start {activePreset.label}
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-5">
              <div className="flex items-center gap-2">
                <Badge variant="neutral">{timerSession.mode}</Badge>
                <Badge
                  variant={
                    currentPhase === 'FOCUSED'
                      ? 'green'
                      : currentPhase === 'BREAK'
                        ? 'blue'
                        : 'amber'
                  }
                >
                  {currentPhase}
                </Badge>
                <Badge
                  variant={
                    timerSession.syncStatus === 'synced'
                      ? 'green'
                      : timerSession.syncStatus === 'offline'
                        ? 'amber'
                        : timerSession.syncStatus === 'error'
                          ? 'red'
                          : 'neutral'
                  }
                >
                  {timerSession.syncStatus}
                </Badge>
              </div>

              <h2 className="text-[20px] font-bold text-[#161B22]">{timerSession.skillName}</h2>

              <CircularTimerRing
                progress={ringProgress}
                size={240}
                strokeWidth={11}
                activeColor={currentPhase === 'BREAK' ? '#2563EB' : currentPhase === 'PAUSED' ? '#D97706' : '#4F9A66'}
              >
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#8B949E]">
                  {currentPhase === 'FOCUSED'
                    ? 'FOCUSING'
                    : currentPhase === 'BREAK'
                      ? 'ON BREAK'
                      : 'PAUSED'}
                </span>
                <span className="mt-1 text-[48px] font-bold tracking-tight text-[#161B22] tabular-nums">
                  {displayClock}
                </span>
              </CircularTimerRing>

              {metrics && (metrics.pausedSeconds > 0 || metrics.breakSeconds > 0) ? (
                <p className="text-[12px] text-[#8B949E] tabular-nums">
                  {metrics.pausedSeconds > 0 ? `Paused ${formatTimerClock(metrics.pausedSeconds)}` : ''}
                  {metrics.pausedSeconds > 0 && metrics.breakSeconds > 0 ? ' · ' : ''}
                  {metrics.breakSeconds > 0 ? `Break ${formatTimerClock(metrics.breakSeconds)}` : ''}
                </p>
              ) : null}

              <div className="w-full max-w-md">
                <Textarea
                  placeholder="Capture insights or outcomes from this session..."
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                />
              </div>

              {/* Instant Controls */}
              <div className="flex flex-wrap items-center justify-center gap-2">
                {currentPhase === 'FOCUSED' ? (
                  <>
                    <Button variant="outline" onClick={() => void timer.transition('pause')}>
                      <Pause className="h-4 w-4" />
                      Pause
                    </Button>
                    <Button variant="outline" onClick={() => void timer.transition('breakStart')}>
                      <Coffee className="h-4 w-4" />
                      Take Break
                    </Button>
                  </>
                ) : currentPhase === 'BREAK' ? (
                  <Button variant="secondary" onClick={() => void timer.transition('breakEnd')}>
                    <Play className="h-4 w-4" />
                    End Break
                  </Button>
                ) : (
                  <Button variant="secondary" onClick={() => void timer.transition('resume')}>
                    <Play className="h-4 w-4" />
                    Resume
                  </Button>
                )}

                <Button
                  loading={completing}
                  onClick={() => void handleComplete()}
                >
                  <CheckCircle2 className="h-4 w-4" />
                  Complete Session
                </Button>

                <Button
                  variant="ghost"
                  onClick={() => void timer.discard()}
                >
                  <Square className="h-3.5 w-3.5" />
                  Discard
                </Button>
              </div>
            </div>
          )}

          {feedback ? (
            <div className="mt-5 rounded-xl border border-[#C8E6CE] bg-[#EAF5ED] px-4 py-2.5 text-[12px] text-[#2D6A43]">
              {feedback}
            </div>
          ) : null}
          {error ? (
            <div className="mt-5 rounded-xl border border-[#F5C2C7] bg-[#FFF5F5] px-4 py-2.5 text-[12px] text-[#CF222E]">
              {error}
            </div>
          ) : null}
      </Card>

      {/* Event Timeline */}
      {timerSession && timerSession.events.length > 0 ? (
        <Card className="mx-auto max-w-3xl">
          <p className="text-[13px] font-semibold text-[#161B22]">Session Event Timeline</p>
          <p className="text-[11px] text-[#8B949E]">
            Authoritative local-first timestamps mirrored to PostgreSQL
          </p>
          <div className="mt-3 space-y-1.5">
            {timerSession.events.map((ev, i) => (
              <div key={`${ev.eventType}-${i}`} className="flex items-center justify-between text-[12px]">
                <span className="font-medium text-[#57606A]">{ev.eventType}</span>
                <span className="text-[#8B949E] tabular-nums">
                  {new Date(ev.occurredAt).toLocaleTimeString()}
                </span>
              </div>
            ))}
          </div>
          <div className="mt-3 pt-2 border-t border-[#EEF1F4] flex justify-end">
            <button
              type="button"
              onClick={() => void timer.discard()}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-[#CF222E] hover:underline cursor-pointer"
            >
              <Trash2 className="h-3 w-3" />
              Reset active timer
            </button>
          </div>
        </Card>
      ) : null}

      <AddSessionModal open={manualOpen} onClose={() => setManualOpen(false)} />
    </div>
  );
}
