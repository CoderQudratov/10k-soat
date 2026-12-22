import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Calendar as CalendarIcon,
  CheckCircle2,
  Circle,
  Clock,
  Flame,
  Layers,
  Play,
  Plus,
  Target,
  Zap,
} from 'lucide-react';
import {
  applyOptimisticTaskToggle,
  createOptimisticTask,
  isNetworkError,
  type PracticeTaskResponse,
} from '@10k-soat/api-client';
import {
  formatDuration,
  formatLocalDateKey,
  shiftDateKey,
} from '@10k-soat/design-tokens';
import {
  buildWeeklyTaskPlan,
  decodeTaskDescription,
  encodeTaskDescription,
  parseQuickTaskInput,
} from '@10k-soat/domain';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createOfflineQueryFn, generateUuid, getDesktopBridge } from '../lib/desktop-runtime.js';
import { Link, useRouter } from '../lib/router.js';
import { useDesktopApp } from '../providers/desktop-providers.js';
import {
  ActivityHeatmap,
  Badge,
  Card,
  CardHeader,
  EmptyState,
  LoadingState,
  ProgressBar,
} from '../components/ui/index.js';
import { AddSessionModal } from '../components/features/add-session-modal.js';
import { CreateSkillModal } from '../components/features/create-skill-modal.js';

export function DashboardPage() {
  const { client, queue, hasToken, refreshPendingCount, refreshDbStats } = useDesktopApp();
  const { navigate } = useRouter();
  const queryClient = useQueryClient();

  const [createSkillOpen, setCreateSkillOpen] = useState(false);
  const [addSessionOpen, setAddSessionOpen] = useState(false);
  const [quickTaskTitle, setQuickTaskTitle] = useState('');

  const meQuery = useQuery({
    queryKey: ['me'],
    enabled: hasToken,
    queryFn: createOfflineQueryFn('me', 'default', () => client.getMe()),
  });

  const userTz =
    meQuery.data?.data?.profile?.timezone ||
    Intl.DateTimeFormat().resolvedOptions().timeZone ||
    'UTC';
  const todayKey = useMemo(() => formatLocalDateKey(new Date(), userTz), [userTz]);
  const heatmapFrom = useMemo(() => shiftDateKey(todayKey, -181), [todayKey]);

  const overviewQuery = useQuery({
    queryKey: ['analytics', 'overview'],
    enabled: hasToken,
    queryFn: createOfflineQueryFn('overview', 'default', () => client.getAnalyticsOverview()),
  });

  const skillsQuery = useQuery({
    queryKey: ['skills', 'active'],
    enabled: hasToken,
    queryFn: createOfflineQueryFn('skills', 'active', () => client.listUserSkills()),
  });

  const heatmapQuery = useQuery({
    queryKey: ['calendar', 'heatmap', heatmapFrom, todayKey],
    enabled: hasToken,
    queryFn: createOfflineQueryFn('heatmap', '6m', () =>
      client.getCalendarHeatmap({ from: heatmapFrom, to: todayKey }),
    ),
  });

  const sessionsQuery = useQuery({
    queryKey: ['sessions', 'recent'],
    enabled: hasToken,
    queryFn: createOfflineQueryFn('sessions', 'recent', () =>
      client.listSessions({ limit: 5, status: 'COMPLETED' }),
    ),
  });

  const tasksQuery = useQuery({
    queryKey: ['tasks', 'all'],
    enabled: hasToken,
    queryFn: createOfflineQueryFn('tasks', 'all', () => client.listTasks({ limit: 100 })),
  });

  const user = meQuery.data?.data;
  const overview = overviewQuery.data?.data;
  const skills = skillsQuery.data?.data ?? [];
  const heatmapDays = heatmapQuery.data?.data.days ?? [];
  const recentSessions = sessionsQuery.data?.data ?? [];
  const allTasks = useMemo(() => tasksQuery.data?.data ?? [], [tasksQuery.data]);
  const weeklyPlan = useMemo(() => buildWeeklyTaskPlan(allTasks, todayKey), [allTasks, todayKey]);
  const tasks = [...weeklyPlan.overdue, ...weeklyPlan.today].slice(0, 6);

  const todayEntry = heatmapDays.find((d) => d.date === todayKey);
  const todaySeconds = todayEntry?.focusedSeconds ?? 0;
  const dailyTargetSeconds = (user?.settings?.dailyTargetMinutes ?? 120) * 60;
  const dailyPct = dailyTargetSeconds > 0 ? Math.min(100, Math.round((todaySeconds / dailyTargetSeconds) * 100)) : 0;

  const firstName = (user?.profile?.displayName || 'Builder').split(' ')[0];
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';

  const total6mSeconds = heatmapDays.reduce((acc, d) => acc + d.focusedSeconds, 0);

  if (overviewQuery.isLoading && !overview) {
    return <LoadingState label="Loading your 10K SOAT dashboard..." />;
  }

  const persistLocalTasks = async (next: PracticeTaskResponse[]) => {
    const wrapped = { success: true, data: next };
    queryClient.setQueryData(['tasks', 'all'], wrapped);
    await getDesktopBridge().cacheSet('tasks', 'all', wrapped);
  };

  const handleQuickAddTask = async (e: React.FormEvent) => {
    e.preventDefault();
    const raw = quickTaskTitle.trim();
    if (!raw) return;
    const parsed = parseQuickTaskInput(raw, todayKey);
    const idempotencyKey = generateUuid();
    const finalDate = parsed.plannedDate !== undefined ? parsed.plannedDate : todayKey;
    const encodedDescription = encodeTaskDescription({
      scheduledTime: parsed.scheduledTime ?? null,
      reminderEnabled: true,
    });
    const optimistic: PracticeTaskResponse = {
      ...createOptimisticTask({
        id: `local-${idempotencyKey}`,
        title: parsed.title,
        priority: parsed.priority ?? 'MEDIUM',
        plannedDate: finalDate,
        estimatedMinutes: parsed.estimatedMinutes ?? 25,
      }),
      description: encodedDescription,
    };
    setQuickTaskTitle('');
    await persistLocalTasks([optimistic, ...allTasks]);

    const dto = {
      title: parsed.title,
      description: encodedDescription ?? undefined,
      priority: parsed.priority ?? 'MEDIUM',
      status: 'TODO' as const,
      plannedDate: finalDate ?? undefined,
      estimatedMinutes: parsed.estimatedMinutes ?? 25,
      sortOrder: 0,
      idempotencyKey,
    };
    const enqueueOffline = async () => {
      await queue.enqueue({
        clientMutationId: idempotencyKey,
        operation: 'TASK_CREATE',
        clientTimestamp: new Date().toISOString(),
        payload: dto,
      });
      await refreshPendingCount();
      await refreshDbStats();
    };
    if (!navigator.onLine) {
      await enqueueOffline();
      return;
    }
    try {
      await client.createTask(dto);
      await queryClient.invalidateQueries({ queryKey: ['tasks'] });
    } catch (err) {
      if (isNetworkError(err)) await enqueueOffline();
    }
  };

  const toggleTask = async (task: PracticeTaskResponse) => {
    const nextStatus: PracticeTaskResponse['status'] =
      task.status === 'DONE' ? 'TODO' : 'DONE';
    const nextList = applyOptimisticTaskToggle(allTasks, task.id, nextStatus);
    await persistLocalTasks(nextList);

    const enqueueOffline = async () => {
      if (!task.id.startsWith('local-')) {
        await queue.enqueue({
          clientMutationId: generateUuid(),
          operation: 'TASK_UPDATE',
          entityId: task.id,
          expectedVersion: task.version,
          clientTimestamp: new Date().toISOString(),
          payload: { status: nextStatus },
        });
        await refreshPendingCount();
        await refreshDbStats();
      }
    };
    if (!navigator.onLine || task.id.startsWith('local-')) {
      await enqueueOffline();
      return;
    }
    try {
      await client.updateTask(task.id, { status: nextStatus });
      await queryClient.invalidateQueries({ queryKey: ['tasks'] });
    } catch (err) {
      if (isNetworkError(err)) await enqueueOffline();
    }
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[24px] font-bold tracking-tight text-[#161B22]">
            {greeting}, {firstName}
          </h1>
          <p className="mt-1 text-[13px] text-[#57606A]">
            Keep building your expertise. Consistent practice compounds over time.
          </p>
        </div>
        <div className="inline-flex items-center gap-2 rounded-xl border border-[#E5E8EB] bg-white px-3.5 py-2 text-[12px] font-medium text-[#57606A]">
          <CalendarIcon className="h-3.5 w-3.5" />
          <span>{todayKey}</span>
        </div>
      </div>

      {/* 4 KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card padding="md">
          <div className="flex items-center gap-2 text-[12px] font-medium text-[#57606A]">
            <Clock className="h-4 w-4 text-[#4F9A66]" />
            <span>Total Practice</span>
          </div>
          <p className="mt-2.5 text-[24px] font-bold tracking-tight text-[#161B22] tabular-nums">
            {formatDuration(overview?.totalFocusedSeconds ?? 0)}
          </p>
          <p className="mt-1 text-[11px] font-medium text-[#2D6A43] tabular-nums">
            +{formatDuration(overview?.last7DaysFocusedSeconds ?? 0)} last 7 days
          </p>
        </Card>

        <Card padding="md">
          <div className="flex items-center gap-2 text-[12px] font-medium text-[#57606A]">
            <Layers className="h-4 w-4 text-[#57606A]" />
            <span>Active Skills</span>
          </div>
          <p className="mt-2.5 text-[24px] font-bold tracking-tight text-[#161B22] tabular-nums">
            {overview?.activeSkillsCount ?? skills.length}
          </p>
          <p className="mt-1 truncate text-[11px] text-[#8B949E]">
            {skills.slice(0, 3).map((s) => s.displayName).join(', ') || 'Add your first skill'}
          </p>
        </Card>

        <Card padding="md">
          <div className="flex items-center gap-2 text-[12px] font-medium text-[#57606A]">
            <Flame className="h-4 w-4 text-[#D97706]" />
            <span>Streak</span>
          </div>
          <p className="mt-2.5 text-[24px] font-bold tracking-tight text-[#161B22] tabular-nums">
            {overview?.streak.currentStreak ?? 0} days
          </p>
          <p className="mt-1 text-[11px] text-[#8B949E] tabular-nums">
            Best: {overview?.streak.longestStreak ?? 0} days
          </p>
        </Card>

        <Card padding="md">
          <div className="flex items-center justify-between text-[12px] font-medium text-[#57606A]">
            <span className="flex items-center gap-2">
              <Target className="h-4 w-4 text-[#4F9A66]" />
              <span>Today&apos;s Goal</span>
            </span>
            <span className="font-semibold text-[#2D6A43] tabular-nums">{dailyPct}%</span>
          </div>
          <p className="mt-2.5 text-[24px] font-bold tracking-tight text-[#161B22] tabular-nums">
            {formatDuration(todaySeconds)}{' '}
            <span className="text-[13px] font-normal text-[#8B949E]">
              / {formatDuration(dailyTargetSeconds)}
            </span>
          </p>
          <ProgressBar value={todaySeconds} max={dailyTargetSeconds} height="xs" className="mt-2" />
        </Card>
      </div>

      {/* Heatmap + Quick Actions */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader
            title="Practice Activity"
            subtitle={`${formatDuration(total6mSeconds)} in the last 6 months`}
            action={
              <Link href="/calendar" className="text-[12px] font-medium text-[#2D6A43] hover:underline">
                Open calendar
              </Link>
            }
          />
          <ActivityHeatmap
            days={heatmapDays}
            weeks={26}
            referenceDateKey={todayKey}
            onSelectDate={(d) => navigate(`/calendar?date=${d}`)}
          />
        </Card>

        <Card>
          <CardHeader title="Quick Actions" />
          <div className="space-y-2">
            <button
              type="button"
              onClick={() => navigate('/focus?preset=two_min')}
              className="flex w-full items-center justify-between rounded-xl border border-[#C8E6CE] bg-[#EAF5ED] px-3.5 py-2.5 text-left transition-colors hover:bg-[#DCF0E1] cursor-pointer"
            >
              <span className="flex items-center gap-3">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#4F9A66] text-white">
                  <Zap className="h-4 w-4" />
                </span>
                <span>
                  <span className="block text-[13px] font-semibold text-[#161B22]">
                    2-Min Spark
                  </span>
                  <span className="block text-[11px] text-[#2D6A43]">
                    Atomic Habits instant start
                  </span>
                </span>
              </span>
              <ArrowRight className="h-4 w-4 text-[#2D6A43]" />
            </button>

            <button
              type="button"
              onClick={() => navigate('/focus')}
              className="flex w-full items-center justify-between rounded-xl border border-[#E5E8EB] bg-white px-3.5 py-2.5 text-left hover:bg-[#F7F8FA] cursor-pointer"
            >
              <span className="flex items-center gap-3">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#F3F5F7] text-[#161B22]">
                  <Play className="h-4 w-4" />
                </span>
                <span>
                  <span className="block text-[13px] font-semibold text-[#161B22]">Start Focus</span>
                  <span className="block text-[11px] text-[#57606A]">0ms local-first timer</span>
                </span>
              </span>
              <ArrowRight className="h-4 w-4 text-[#8B949E]" />
            </button>

            <button
              type="button"
              onClick={() => setAddSessionOpen(true)}
              className="flex w-full items-center justify-between rounded-xl border border-[#E5E8EB] bg-white px-3.5 py-2.5 text-left hover:bg-[#F7F8FA] cursor-pointer"
            >
              <span className="flex items-center gap-3">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#F3F5F7] text-[#161B22]">
                  <Plus className="h-4 w-4" />
                </span>
                <span>
                  <span className="block text-[13px] font-semibold text-[#161B22]">Add Session</span>
                  <span className="block text-[11px] text-[#57606A]">Log practiced time</span>
                </span>
              </span>
              <ArrowRight className="h-4 w-4 text-[#8B949E]" />
            </button>

            <button
              type="button"
              onClick={() => setCreateSkillOpen(true)}
              className="flex w-full items-center justify-between rounded-xl border border-[#E5E8EB] bg-white px-3.5 py-2.5 text-left hover:bg-[#F7F8FA] cursor-pointer"
            >
              <span className="flex items-center gap-3">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#F3F5F7] text-[#161B22]">
                  <Layers className="h-4 w-4" />
                </span>
                <span>
                  <span className="block text-[13px] font-semibold text-[#161B22]">New Skill</span>
                  <span className="block text-[11px] text-[#57606A]">Track a new mastery area</span>
                </span>
              </span>
              <ArrowRight className="h-4 w-4 text-[#8B949E]" />
            </button>
          </div>
        </Card>
      </div>

      {/* Today's Plan Widget */}
      <Card>
        <CardHeader
          title="Today's Plan"
          subtitle="High-leverage tasks synced with Web and Mobile"
          action={
            <Link href="/planner" className="text-[12px] font-medium text-[#2D6A43] hover:underline">
              Open Planner →
            </Link>
          }
        />
        <form onSubmit={(e) => void handleQuickAddTask(e)} className="mb-3 flex gap-2">
          <input
            value={quickTaskTitle}
            onChange={(e) => setQuickTaskTitle(e.target.value)}
            placeholder="Add task… e.g. Ship auth 09:30 !p1 45m @today"
            aria-label="Quick-add task for today"
            className="h-9 flex-1 rounded-lg border border-[#E5E8EB] bg-[#F7F8FA] px-3 text-[13px] text-[#161B22] placeholder:text-[#8B949E] focus:border-[#4F9A66] focus:bg-white focus:outline-none"
          />
          <button
            type="submit"
            className="inline-flex h-9 items-center gap-1 rounded-lg bg-[#4F9A66] px-3 text-[12px] font-semibold text-white hover:bg-[#3D8252] cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            Add
          </button>
        </form>
        {tasks.length === 0 ? (
          <div className="flex items-center justify-between rounded-xl border border-dashed border-[#D0D7DE] bg-[#FAFBFB] px-4 py-4">
            <span className="text-[13px] text-[#57606A]">
              No active tasks for today. Add one above or open Planner.
            </span>
            <Link href="/planner" className="text-[12px] font-semibold text-[#2D6A43] hover:underline">
              Open Planner
            </Link>
          </div>
        ) : (
          <div className="divide-y divide-[#EEF1F4]">
            {tasks.map((task) => (
              <div key={task.id} className="flex items-center justify-between gap-3 py-2.5">
                <div className="flex items-center gap-3 min-w-0">
                  <button
                    type="button"
                    onClick={() => void toggleTask(task)}
                    className="text-[#8B949E] hover:text-[#4F9A66] cursor-pointer"
                    aria-label="Toggle task"
                  >
                    {task.status === 'DONE' ? (
                      <CheckCircle2 className="h-4.5 w-4.5 text-[#4F9A66]" />
                    ) : (
                      <Circle className="h-4.5 w-4.5" />
                    )}
                  </button>
                  <div className="min-w-0">
                    <p className="truncate text-[13px] font-medium text-[#161B22]">{task.title}</p>
                    <div className="flex items-center gap-2 text-[11px] text-[#8B949E]">
                      {decodeTaskDescription(task.description).scheduledTime ? (
                        <span className="font-semibold text-[#2D6A43] tabular-nums">
                          {decodeTaskDescription(task.description).scheduledTime}
                        </span>
                      ) : null}
                      {task.userSkill ? (
                        <span>{task.userSkill.customName ?? task.userSkill.skill.name}</span>
                      ) : null}
                      {task.estimatedMinutes ? <span>· {task.estimatedMinutes}m</span> : null}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      navigate(
                        `/focus?preset=two_min${task.userSkillId ? `&skillId=${task.userSkillId}` : ''}`,
                      )
                    }
                    className="rounded-lg border border-[#C8E6CE] bg-[#EAF5ED] px-2 py-1 text-[11px] font-semibold text-[#2D6A43] hover:bg-[#DCF0E1] cursor-pointer"
                  >
                    2m
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      navigate(`/focus${task.userSkillId ? `?skillId=${task.userSkillId}` : ''}`)
                    }
                    className="rounded-lg border border-[#E5E8EB] bg-white px-2.5 py-1 text-[11px] font-medium text-[#161B22] hover:bg-[#F7F8FA] cursor-pointer"
                  >
                    Focus
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Bottom Row: My Skills + Recent Sessions */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader
            title="My Skills"
            action={
              <Link href="/skills" className="text-[12px] font-medium text-[#2D6A43] hover:underline">
                See all →
              </Link>
            }
          />
          {skills.length === 0 ? (
            <EmptyState
              title="No skills tracked yet"
              description="Add a skill with a custom target (default 10,000 hours)."
            />
          ) : (
            <div className="space-y-4">
              {skills.slice(0, 4).map((skill) => {
                const pct = Number(skill.mastery.progressPercent.toFixed(2));
                return (
                  <Link
                    key={skill.id}
                    href={`/skills/${skill.id}`}
                    className="block rounded-xl p-2 -mx-2 transition-colors hover:bg-[#F7F8FA]"
                  >
                    <div className="flex items-center justify-between gap-2 text-[13px]">
                      <span className="font-semibold text-[#161B22] truncate">
                        {skill.displayName}
                      </span>
                      <span className="text-[12px] font-medium text-[#57606A] tabular-nums shrink-0">
                        {pct}%
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-[#8B949E] tabular-nums">
                      {formatDuration(skill.totalFocusedSeconds)} /{' '}
                      {skill.targetHours.toLocaleString()}h
                    </p>
                    <ProgressBar
                      value={skill.mastery.progressPercent}
                      max={100}
                      height="xs"
                      colorHex={skill.colorHex ?? '#4F9A66'}
                      className="mt-2"
                    />
                  </Link>
                );
              })}
            </div>
          )}
        </Card>

        <Card>
          <CardHeader
            title="Recent Sessions"
            action={
              <Link href="/sessions" className="text-[12px] font-medium text-[#2D6A43] hover:underline">
                See all →
              </Link>
            }
          />
          {recentSessions.length === 0 ? (
            <EmptyState
              title="No completed sessions yet"
              description="Start a focus timer or log a manual session to begin building momentum."
            />
          ) : (
            <div className="divide-y divide-[#EEF1F4]">
              {recentSessions.map((sess, idx) => (
                <Link
                  key={sess.id}
                  href={`/sessions/${sess.id}`}
                  className="flex items-center justify-between gap-3 py-2.5 hover:bg-[#F7F8FA] rounded-lg px-2 -mx-2 transition-colors"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="h-2 w-2 rounded-full bg-[#4F9A66] shrink-0" />
                      <span className="text-[11px] font-medium text-[#8B949E] tabular-nums">
                        #{recentSessions.length - idx}
                      </span>
                      <span className="truncate text-[13px] font-medium text-[#161B22]">
                        {sess.userSkill?.customName ?? sess.userSkill?.skill.name ?? 'Practice'}
                      </span>
                    </div>
                    {sess.notes ? (
                      <p className="mt-0.5 truncate pl-4 text-[11px] text-[#57606A]">{sess.notes}</p>
                    ) : null}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <Badge variant="green">{formatDuration(sess.focusedSeconds)}</Badge>
                    <span className="text-[11px] text-[#8B949E]">
                      {new Date(sess.startedAt).toLocaleDateString()}
                    </span>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </Card>
      </div>

      <CreateSkillModal open={createSkillOpen} onClose={() => setCreateSkillOpen(false)} />
      <AddSessionModal open={addSessionOpen} onClose={() => setAddSessionOpen(false)} />
    </div>
  );
}
