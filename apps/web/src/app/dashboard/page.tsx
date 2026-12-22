'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowRight,
  Calendar as CalendarIcon,
  Check,
  CheckCircle2,
  CheckSquare,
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
  type PracticeTaskResponse,
} from '@10k-soat/api-client';
import type { ApiSuccessResponse } from '@10k-soat/contracts';
import {
  formatDuration,
  formatHeaderDate,
  formatLocalDateKey,
  formatRelativeDateTime,
  getTimeOfDayGreeting,
  shiftDateKey,
} from '@10k-soat/design-tokens';
import {
  buildWeeklyTaskPlan,
  decodeTaskDescription,
  encodeTaskDescription,
  parseQuickTaskInput,
} from '@10k-soat/domain';
import { useApi } from '@/providers/app-providers';
import { AppShell } from '@/components/layout/app-shell';
import { Card, CardHeader } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { LinearProgress } from '@/components/ui/progress';
import { ActivityHeatmap } from '@/components/ui/heatmap';
import { EmptyState, ErrorState, SkeletonCard, SkeletonRows } from '@/components/ui/states';
import { CreateEditSkillModal } from '@/components/features/create-skill-modal';
import { AddSessionModal } from '@/components/features/add-session-modal';

export default function DashboardPage() {
  const queryClient = useQueryClient();
  const router = useRouter();
  const { client, hydrated, hasToken, submitOffline } = useApi();

  const [createSkillOpen, setCreateSkillOpen] = useState(false);
  const [addSessionOpen, setAddSessionOpen] = useState(false);
  const [quickTaskTitle, setQuickTaskTitle] = useState('');

  const meQuery = useQuery({
    queryKey: ['me'],
    queryFn: () => client.getMe(),
    enabled: hydrated && hasToken,
  });

  const overviewQuery = useQuery({
    queryKey: ['analytics-overview'],
    queryFn: () => client.getAnalyticsOverview(),
    enabled: hydrated && hasToken,
  });

  const skillsQuery = useQuery({
    queryKey: ['skills'],
    queryFn: () => client.listUserSkills(),
    enabled: hydrated && hasToken,
  });

  const sessionsQuery = useQuery({
    queryKey: ['sessions', { limit: 5, status: 'COMPLETED' }],
    queryFn: () => client.listSessions({ limit: 5, status: 'COMPLETED' }),
    enabled: hydrated && hasToken,
  });

  const userTimezone = meQuery.data?.data?.profile?.timezone;
  const todayIso = formatLocalDateKey(new Date(), userTimezone);

  const heatmapQuery = useQuery({
    queryKey: ['calendar-heatmap', '6m', todayIso],
    queryFn: () =>
      client.getCalendarHeatmap({
        from: shiftDateKey(todayIso, -182),
        to: todayIso,
      }),
    enabled: hydrated && hasToken,
  });

  const activeSessionQuery = useQuery({
    queryKey: ['active-session'],
    queryFn: () => client.getActiveSession(),
    enabled: hydrated && hasToken,
  });

  const tasksQuery = useQuery({
    queryKey: ['tasks'],
    queryFn: () => client.listTasks({ limit: 100 }),
    enabled: hydrated && hasToken,
  });

  const updateTasksCache = (updater: (prev: PracticeTaskResponse[]) => PracticeTaskResponse[]) => {
    queryClient.setQueryData<ApiSuccessResponse<PracticeTaskResponse[]>>(['tasks'], (old) => ({
      success: true,
      data: updater(old?.data ?? []),
      meta: old?.meta,
    }));
  };

  const quickTaskMutation = useMutation({
    networkMode: 'always',
    mutationFn: () => {
      const raw = quickTaskTitle.trim();
      const parsed = parseQuickTaskInput(raw, todayIso);
      const idempotencyKey = crypto.randomUUID();
      const finalDate = parsed.plannedDate !== undefined ? parsed.plannedDate : todayIso;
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
      updateTasksCache((prev) => [optimistic, ...prev]);
      setQuickTaskTitle('');
      const payload = {
        title: parsed.title,
        description: encodedDescription ?? undefined,
        priority: parsed.priority ?? 'MEDIUM',
        status: 'TODO' as const,
        plannedDate: finalDate ?? undefined,
        estimatedMinutes: parsed.estimatedMinutes ?? 25,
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
        () => client.createTask(payload),
      );
    },
    onSuccess: async (res) => {
      if (res.status !== 'queued') {
        await queryClient.invalidateQueries({ queryKey: ['tasks'] });
      }
    },
  });

  const toggleTaskMutation = useMutation({
    networkMode: 'always',
    mutationFn: (task: PracticeTaskResponse) => {
      const nextStatus = task.status === 'DONE' ? 'TODO' : 'DONE';
      updateTasksCache((prev) => applyOptimisticTaskToggle(prev, task.id, nextStatus));
      if (task.id.startsWith('local-')) {
        return Promise.resolve({ status: 'queued' as const, clientMutationId: task.id });
      }
      return submitOffline(
        {
          clientMutationId: crypto.randomUUID(),
          operation: 'TASK_UPDATE',
          entityId: task.id,
          expectedVersion: task.version,
          clientTimestamp: new Date().toISOString(),
          payload: { status: nextStatus },
        },
        () => client.updateTask(task.id, { status: nextStatus }),
      );
    },
    onSuccess: async (res) => {
      if (res.status !== 'queued') {
        await queryClient.invalidateQueries({ queryKey: ['tasks'] });
      }
    },
  });

  const weeklyPlan = buildWeeklyTaskPlan(tasksQuery.data?.data ?? [], todayIso);
  const todayTasks = [...weeklyPlan.overdue, ...weeklyPlan.today].slice(0, 6);

  const todayHeatmapEntry = (heatmapQuery.data?.data?.days ?? []).find((d) => d.date === todayIso);
  const todayFocusedSeconds = todayHeatmapEntry?.focusedSeconds ?? 0;
  const dailyTargetMinutes = meQuery.data?.data?.settings?.dailyTargetMinutes ?? 120;
  const todayGoalPercent = Math.min(
    100,
    Math.round((todayFocusedSeconds / Math.max(1, dailyTargetMinutes * 60)) * 100),
  );

  const displayName = meQuery.data?.data?.profile?.displayName ?? 'there';
  const overview = overviewQuery.data?.data;
  const skills = skillsQuery.data?.data ?? [];
  const activeSkills = skills.filter((s) => s.status === 'ACTIVE');
  const recentSessions = sessionsQuery.data?.data ?? [];
  const heatmapDays = heatmapQuery.data?.data?.days ?? [];
  const sixMonthSeconds = heatmapDays.reduce((acc, d) => acc + d.focusedSeconds, 0);
  const activeSession = activeSessionQuery.data?.data;

  return (
    <AppShell>
      <div className="space-y-6">
        {/* Greeting + Date Pill */}
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-[24px] font-bold tracking-tight text-[#161B22]">
              {getTimeOfDayGreeting()}, {displayName}
            </h1>
            <p className="mt-1 text-[13px] text-[#57606A]">
              Keep building your expertise. Consistent practice compounds over time.
            </p>
          </div>
          <Link
            href="/calendar"
            className="inline-flex items-center gap-2 rounded-lg border border-[#E5E8EB] bg-white px-3 py-1.5 text-[12px] font-medium text-[#161B22] shadow-[0_1px_2px_rgba(16,24,40,0.04)] hover:bg-[#F3F5F7]"
          >
            <CalendarIcon className="h-3.5 w-3.5 text-[#57606A]" />
            {formatHeaderDate()}
          </Link>
        </div>

        {/* Active Session Banner */}
        {activeSession ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-[#C8E6CE] bg-[#EAF5ED] px-4 py-3">
            <div className="flex items-center gap-2.5 text-[13px] text-[#2D6A43]">
              <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-[#4F9A66]" />
              <span>
                Active <strong>{activeSession.mode.replace('_', ' ')}</strong> session for{' '}
                <strong>
                  {activeSession.userSkill.customName ?? activeSession.userSkill.skill.name}
                </strong>{' '}
                ({activeSession.status})
              </span>
            </div>
            <Link href="/focus">
              <Button size="sm">
                Return to Focus Timer
                <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            </Link>
          </div>
        ) : null}

        {/* 4 KPI Cards */}
        {overviewQuery.isLoading && !overviewQuery.data ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <SkeletonCard />
            <SkeletonCard />
            <SkeletonCard />
            <SkeletonCard />
          </div>
        ) : overviewQuery.isError && !overviewQuery.data ? (
          <ErrorState
            message="Could not load dashboard metrics."
            onRetry={() => overviewQuery.refetch()}
          />
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Card>
              <div className="flex items-center gap-2 text-[12px] font-medium text-[#57606A]">
                <Clock className="h-4 w-4 text-[#4F9A66]" />
                Total Practice
              </div>
              <p className="mt-2.5 text-[28px] font-bold tracking-tight text-[#161B22] tabular-nums">
                {formatDuration(overview?.totalFocusedSeconds ?? 0)}
              </p>
              <p className="mt-1 text-[12px] font-medium text-[#2D6A43] tabular-nums">
                +{formatDuration(overview?.last7DaysFocusedSeconds ?? 0)} this week
              </p>
            </Card>

            <Card>
              <div className="flex items-center gap-2 text-[12px] font-medium text-[#57606A]">
                <Layers className="h-4 w-4 text-[#57606A]" />
                Active Skills
              </div>
              <p className="mt-2.5 text-[28px] font-bold tracking-tight text-[#161B22] tabular-nums">
                {overview?.activeSkillsCount ?? 0}
              </p>
              <p className="mt-1 truncate text-[12px] text-[#57606A]">
                {activeSkills.length > 0
                  ? activeSkills
                      .slice(0, 3)
                      .map((s) => s.displayName)
                      .join(', ')
                  : 'No active skills yet'}
              </p>
            </Card>

            <Card>
              <div className="flex items-center gap-2 text-[12px] font-medium text-[#57606A]">
                <Flame className="h-4 w-4 text-[#D97706]" />
                Streak
              </div>
              <p className="mt-2.5 text-[28px] font-bold tracking-tight text-[#161B22] tabular-nums">
                {overview?.streak.currentStreak ?? 0} days
              </p>
              <p className="mt-1 text-[12px] text-[#57606A] tabular-nums">
                Best: {overview?.streak.longestStreak ?? 0} days
              </p>
            </Card>

            <Card>
              <div className="flex items-center justify-between text-[12px] font-medium text-[#57606A]">
                <span className="flex items-center gap-2">
                  <Target className="h-4 w-4 text-[#4F9A66]" />
                  Today&apos;s Goal
                </span>
                <span className="font-semibold text-[#161B22] tabular-nums">
                  {todayGoalPercent}%
                </span>
              </div>
              <p className="mt-2.5 text-[28px] font-bold tracking-tight text-[#161B22] tabular-nums">
                {formatDuration(todayFocusedSeconds)}{' '}
                <span className="text-[15px] font-normal text-[#57606A]">
                  / {formatDuration(dailyTargetMinutes * 60)}
                </span>
              </p>
              <LinearProgress percent={todayGoalPercent} className="mt-2.5" />
            </Card>
          </div>
        )}

        {/* Today's Plan Widget */}
        <Card>
          <CardHeader
            title="Today's Plan"
            icon={<CheckSquare className="h-4 w-4" />}
            action={
              <Link
                href="/planner"
                className="inline-flex items-center gap-1 text-[12px] font-medium text-[#57606A] hover:text-[#161B22]"
              >
                Open Planner
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            }
          />
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!quickTaskTitle.trim()) return;
              quickTaskMutation.mutate();
            }}
            className="mt-3 flex gap-2"
          >
            <input
              value={quickTaskTitle}
              onChange={(e) => setQuickTaskTitle(e.target.value)}
              placeholder="Add task… e.g. Ship auth 09:30 !p1 45m @today"
              aria-label="Quick-add task for today"
              className="h-9 flex-1 rounded-lg border border-[#E5E8EB] bg-[#F7F8FA] px-3 text-[13px] text-[#161B22] placeholder:text-[#8B949E] focus:border-[#4F9A66] focus:bg-white focus:outline-none"
            />
            <Button type="submit" size="sm" loading={quickTaskMutation.isPending}>
              <Plus className="h-3.5 w-3.5" />
              Add
            </Button>
          </form>
          <div className="mt-3">
            {tasksQuery.isLoading && !tasksQuery.data ? (
              <SkeletonRows count={2} />
            ) : todayTasks.length === 0 ? (
              <p className="py-2 text-[12px] text-[#57606A]">
                All clear for today. Add a focused task above or schedule items in Planner.
              </p>
            ) : (
              <div className="divide-y divide-[#EEF1F4]">
                {todayTasks.map((task) => {
                  const params = new URLSearchParams();
                  if (task.userSkillId) params.set('skillId', task.userSkillId);
                  params.set('title', task.title);
                  if (task.estimatedMinutes) params.set('minutes', String(task.estimatedMinutes));
                  return (
                    <div
                      key={task.id}
                      className="flex items-center justify-between gap-3 py-2.5"
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-2.5">
                        <button
                          type="button"
                          aria-label={`Complete ${task.title}`}
                          onClick={() => toggleTaskMutation.mutate(task)}
                          className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-[#D0D7DE] bg-white hover:border-[#4F9A66] cursor-pointer"
                        >
                          <Check className="h-3 w-3 text-transparent hover:text-[#4F9A66]" />
                        </button>
                        <span className="truncate text-[13px] font-medium text-[#161B22]">
                          {task.title}
                        </span>
                        {decodeTaskDescription(task.description).scheduledTime ? (
                          <Badge tone="green">
                            {decodeTaskDescription(task.description).scheduledTime}
                          </Badge>
                        ) : null}
                        {task.estimatedMinutes ? (
                          <Badge>{task.estimatedMinutes}m</Badge>
                        ) : null}
                      </div>
                      <Link href={`/focus?${params.toString()}`}>
                        <Button size="sm" variant="secondary">
                          <Play className="h-3 w-3 fill-current text-[#4F9A66]" />
                          Focus
                        </Button>
                      </Link>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </Card>

        {/* Middle Row: Practice Activity Heatmap (2 cols) + Quick Actions (1 col) */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader
              title="Practice Activity"
              action={
                <span className="text-[12px] text-[#57606A] tabular-nums">
                  {formatDuration(sixMonthSeconds)} in the last 6 months
                </span>
              }
            />
            <div className="mt-4">
              {heatmapQuery.isLoading && !heatmapQuery.data ? (
                <SkeletonRows count={3} />
              ) : (
                <ActivityHeatmap
                  days={heatmapDays}
                  weeks={26}
                  referenceDateKey={todayIso}
                  onSelectDate={(date) => router.push(`/calendar?date=${date}`)}
                />
              )}
            </div>
          </Card>

          <Card>
            <CardHeader title="Quick Actions" />
            <div className="mt-4 space-y-2.5">
              <Link
                href="/focus?preset=two-minute"
                className="flex items-center justify-between rounded-xl border border-[#C8E6CE] bg-[#EAF5ED] px-3.5 py-3 hover:bg-[#DCF0E2] transition-colors"
              >
                <span className="flex items-center gap-3">
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#C8E6CE] bg-white text-[#2D6A43]">
                    <Zap className="h-4 w-4" />
                  </span>
                  <span>
                    <span className="block text-[13px] font-semibold text-[#2D6A43]">
                      2-Minute Rule
                    </span>
                    <span className="block text-[12px] text-[#2D6A43]/80">
                      Beat friction — just start for 2m
                    </span>
                  </span>
                </span>
                <ArrowRight className="h-4 w-4 text-[#2D6A43]" />
              </Link>

              <Link
                href="/focus"
                className="flex items-center justify-between rounded-xl border border-[#E5E8EB] bg-white px-3.5 py-3 hover:bg-[#F7F8FA] transition-colors"
              >
                <span className="flex items-center gap-3">
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E5E8EB] bg-[#F7F8FA] text-[#4F9A66]">
                    <Play className="h-4 w-4" />
                  </span>
                  <span>
                    <span className="block text-[13px] font-semibold text-[#161B22]">
                      Start Focus
                    </span>
                    <span className="block text-[12px] text-[#57606A]">
                      Begin a practice session
                    </span>
                  </span>
                </span>
                <ArrowRight className="h-4 w-4 text-[#8B949E]" />
              </Link>

              <button
                type="button"
                onClick={() => setAddSessionOpen(true)}
                className="flex w-full items-center justify-between rounded-xl border border-[#E5E8EB] bg-white px-3.5 py-3 text-left hover:bg-[#F7F8FA] transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-3">
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E5E8EB] bg-[#F7F8FA] text-[#161B22]">
                    <Plus className="h-4 w-4" />
                  </span>
                  <span>
                    <span className="block text-[13px] font-semibold text-[#161B22]">
                      Add Session
                    </span>
                    <span className="block text-[12px] text-[#57606A]">Log practiced time</span>
                  </span>
                </span>
                <ArrowRight className="h-4 w-4 text-[#8B949E]" />
              </button>

              <button
                type="button"
                onClick={() => setCreateSkillOpen(true)}
                className="flex w-full items-center justify-between rounded-xl border border-[#E5E8EB] bg-white px-3.5 py-3 text-left hover:bg-[#F7F8FA] transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-3">
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E5E8EB] bg-[#F7F8FA] text-[#161B22]">
                    <Layers className="h-4 w-4" />
                  </span>
                  <span>
                    <span className="block text-[13px] font-semibold text-[#161B22]">
                      New Skill
                    </span>
                    <span className="block text-[12px] text-[#57606A]">Track a new area</span>
                  </span>
                </span>
                <ArrowRight className="h-4 w-4 text-[#8B949E]" />
              </button>
            </div>
          </Card>
        </div>

        {/* Bottom Row: My Skills + Recent Sessions */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader
              title="My Skills"
              action={
                <Link
                  href="/skills"
                  className="inline-flex items-center gap-1 text-[12px] font-medium text-[#57606A] hover:text-[#161B22]"
                >
                  See all
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              }
            />
            <div className="mt-4">
              {skillsQuery.isLoading && skills.length === 0 ? (
                <SkeletonRows count={3} />
              ) : skills.length === 0 ? (
                <EmptyState
                  icon={<Layers className="h-5 w-5" />}
                  title="No skills tracked yet"
                  description="Add your first skill with a custom hour target to begin tracking mastery."
                  action={
                    <Button size="sm" onClick={() => setCreateSkillOpen(true)}>
                      <Plus className="h-3.5 w-3.5" />
                      New Skill
                    </Button>
                  }
                />
              ) : (
                <div className="divide-y divide-[#EEF1F4]">
                  {skills.slice(0, 4).map((skill) => (
                    <Link
                      key={skill.id}
                      href={`/skills/${skill.id}`}
                      className="flex items-center justify-between gap-4 py-3 hover:bg-[#F7F8FA] -mx-2 px-2 rounded-lg transition-colors"
                    >
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate text-[13px] font-semibold text-[#161B22]">
                            {skill.displayName}
                          </span>
                          <span className="shrink-0 text-[12px] text-[#57606A] tabular-nums">
                            {formatDuration(skill.totalFocusedSeconds)} /{' '}
                            {skill.targetHours.toLocaleString()}h
                          </span>
                        </div>
                        <LinearProgress
                          percent={skill.mastery.progressPercent}
                          color={skill.colorHex ?? '#4F9A66'}
                          className="mt-2"
                        />
                      </div>
                      <span className="w-12 shrink-0 text-right text-[12px] font-semibold text-[#161B22] tabular-nums">
                        {skill.mastery.progressPercent.toFixed(1)}%
                      </span>
                    </Link>
                  ))}
                </div>
              )}
            </div>
          </Card>

          <Card>
            <CardHeader
              title="Recent Sessions"
              action={
                <Link
                  href="/sessions"
                  className="inline-flex items-center gap-1 text-[12px] font-medium text-[#57606A] hover:text-[#161B22]"
                >
                  See all
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              }
            />
            <div className="mt-4">
              {sessionsQuery.isLoading && recentSessions.length === 0 ? (
                <SkeletonRows count={3} />
              ) : recentSessions.length === 0 ? (
                <EmptyState
                  icon={<Clock className="h-5 w-5" />}
                  title="No sessions recorded yet"
                  description="Start a focus timer or log a completed practice block."
                  action={
                    <Link href="/focus">
                      <Button size="sm">Start Focus</Button>
                    </Link>
                  }
                />
              ) : (
                <div className="divide-y divide-[#EEF1F4]">
                  {recentSessions.map((sess, idx) => {
                    const skillName =
                      sess.userSkill?.customName ?? sess.userSkill?.skill.name ?? 'Skill';
                    const issueNum = recentSessions.length - idx;
                    return (
                      <Link
                        key={sess.id}
                        href={`/sessions/${sess.id}`}
                        className="flex items-center justify-between gap-3 py-3 hover:bg-[#F7F8FA] -mx-2 px-2 rounded-lg transition-colors"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <CheckCircle2 className="h-4 w-4 shrink-0 text-[#4F9A66]" />
                          <span className="text-[12px] text-[#8B949E] tabular-nums shrink-0">
                            #{issueNum}
                          </span>
                          <span className="truncate text-[13px] font-medium text-[#161B22]">
                            {skillName}
                            {sess.notes ? `: ${sess.notes}` : ''}
                          </span>
                        </div>
                        <div className="flex items-center gap-2.5 shrink-0">
                          <Badge>{formatDuration(sess.focusedSeconds)}</Badge>
                          <span className="hidden sm:inline text-[11px] text-[#8B949E] tabular-nums">
                            {formatRelativeDateTime(sess.startedAt)}
                          </span>
                        </div>
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>
          </Card>
        </div>
      </div>

      <CreateEditSkillModal open={createSkillOpen} onClose={() => setCreateSkillOpen(false)} />
      <AddSessionModal open={addSessionOpen} onClose={() => setAddSessionOpen(false)} />
    </AppShell>
  );
}
