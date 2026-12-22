'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Bell,
  BellOff,
  Calendar,
  Check,
  CheckSquare,
  Clock,
  Edit3,
  Flag,
  Play,
  Plus,
  RotateCcw,
  Trash2,
  Zap,
} from 'lucide-react';
import {
  applyOptimisticTaskPatch,
  applyOptimisticTaskRemove,
  applyOptimisticTaskToggle,
  createOptimisticTask,
  type PracticeTaskResponse,
} from '@10k-soat/api-client';
import type { ApiSuccessResponse, TaskPriority } from '@10k-soat/contracts';
import { formatLocalDateKey, shiftDateKey } from '@10k-soat/design-tokens';
import {
  buildWeeklyTaskPlan,
  computeExecutionScorecard,
  decodeTaskDescription,
  encodeTaskDescription,
  parseQuickTaskInput,
} from '@10k-soat/domain';
import {
  getWebNotificationPermission,
  requestWebNotificationPermission,
  type WebPermissionLabel,
} from '@/lib/local-reminders';
import { useApi } from '@/providers/app-providers';
import { AppShell } from '@/components/layout/app-shell';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input, Select, Textarea } from '@/components/ui/input';
import { Modal } from '@/components/ui/modal';
import { LinearProgress } from '@/components/ui/progress';
import { EmptyState, ErrorState, SkeletonRows } from '@/components/ui/states';

type PlannerTab = 'today' | 'week' | 'inbox' | 'done';

const PRIORITY_META: Record<
  TaskPriority,
  { label: string; short: string; color: string; tone: 'neutral' | 'green' | 'amber' | 'danger' }
> = {
  URGENT: { label: 'Urgent', short: 'P1', color: '#DC2626', tone: 'danger' },
  HIGH: { label: 'High', short: 'P2', color: '#D97706', tone: 'amber' },
  MEDIUM: { label: 'Medium', short: 'P3', color: '#4F9A66', tone: 'green' },
  LOW: { label: 'Low', short: 'P4', color: '#8B949E', tone: 'neutral' },
};

const DURATION_PRESETS = [15, 25, 50, 90] as const;
const QUICK_TIMES = ['09:00', '14:00', '18:00', '21:00'] as const;

export default function PlannerPage() {
  const queryClient = useQueryClient();
  const { client, hydrated, hasToken, isOnline, submitOffline } = useApi();

  const [tab, setTab] = useState<PlannerTab>('today');
  const [title, setTitle] = useState('');
  const [userSkillId, setUserSkillId] = useState('');
  const [priority, setPriority] = useState<TaskPriority>('MEDIUM');
  const [estimatedMinutes, setEstimatedMinutes] = useState('25');
  const [scheduledTime, setScheduledTime] = useState('');
  const [reminderEnabled, setReminderEnabled] = useState(true);
  const [notifPermission, setNotifPermission] = useState<WebPermissionLabel>('default');
  const [scheduleMode, setScheduleMode] = useState<'today' | 'tomorrow' | 'inbox' | 'custom'>('today');
  const [customDate, setCustomDate] = useState('');
  const [formError, setFormError] = useState('');

  // Edit modal
  const [editing, setEditing] = useState<PracticeTaskResponse | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editSkillId, setEditSkillId] = useState('');
  const [editPriority, setEditPriority] = useState<TaskPriority>('MEDIUM');
  const [editMinutes, setEditMinutes] = useState('');
  const [editDate, setEditDate] = useState('');
  const [editTime, setEditTime] = useState('');
  const [editReminder, setEditReminder] = useState(true);

  useEffect(() => {
    setNotifPermission(getWebNotificationPermission());
  }, []);

  const meQuery = useQuery({
    queryKey: ['me'],
    queryFn: () => client.getMe(),
    enabled: hydrated && hasToken,
  });

  const skillsQuery = useQuery({
    queryKey: ['skills'],
    queryFn: () => client.listUserSkills(),
    enabled: hydrated && hasToken,
  });

  const tasksQuery = useQuery({
    queryKey: ['tasks'],
    queryFn: () => client.listTasks({ limit: 100 }),
    enabled: hydrated && hasToken,
  });

  const userTimezone = meQuery.data?.data?.profile?.timezone;
  const todayIso = useMemo(() => formatLocalDateKey(new Date(), userTimezone), [userTimezone]);
  const tomorrowIso = useMemo(() => shiftDateKey(todayIso, 1), [todayIso]);

  const skills = (skillsQuery.data?.data ?? []).filter((s) => s.status === 'ACTIVE');
  const allTasks = useMemo(() => tasksQuery.data?.data ?? [], [tasksQuery.data]);
  const plan = useMemo(() => buildWeeklyTaskPlan(allTasks, todayIso), [allTasks, todayIso]);
  const scorecard = useMemo(
    () => computeExecutionScorecard(allTasks, todayIso),
    [allTasks, todayIso],
  );

  const updateTasksCache = (updater: (prev: PracticeTaskResponse[]) => PracticeTaskResponse[]) => {
    queryClient.setQueryData<ApiSuccessResponse<PracticeTaskResponse[]>>(['tasks'], (old) => ({
      success: true,
      data: updater(old?.data ?? []),
      meta: old?.meta,
    }));
  };

  const todayCompletion = useMemo(() => {
    const doneToday = plan.done.filter((t) => t.plannedDate === todayIso).length;
    const total = doneToday + plan.today.length;
    return { doneToday, total, pct: total > 0 ? Math.round((doneToday / total) * 100) : 0 };
  }, [plan.done, plan.today, todayIso]);

  const createMutation = useMutation({
    networkMode: 'always',
    mutationFn: async () => {
      const parsed = parseQuickTaskInput(title.trim(), todayIso);
      const finalPriority = parsed.priority ?? priority;
      const mins = parsed.estimatedMinutes ?? (Number(estimatedMinutes) > 0 ? Number(estimatedMinutes) : undefined);
      const finalTime = parsed.scheduledTime ?? (scheduledTime.trim() || null);
      const encodedDescription = encodeTaskDescription({
        scheduledTime: finalTime,
        reminderEnabled,
      });
      const defaultDate =
        scheduleMode === 'today'
          ? todayIso
          : scheduleMode === 'tomorrow'
            ? tomorrowIso
            : scheduleMode === 'custom'
              ? customDate || null
              : null;
      const plannedDate = parsed.plannedDate !== undefined ? parsed.plannedDate : defaultDate;
      const idempotencyKey = crypto.randomUUID();
      if (finalTime && reminderEnabled && notifPermission === 'default') {
        void requestWebNotificationPermission().then(setNotifPermission);
      }
      const optimistic: PracticeTaskResponse = {
        ...createOptimisticTask({
          id: `local-${idempotencyKey}`,
          title: parsed.title,
          priority: finalPriority,
          plannedDate,
          estimatedMinutes: mins ?? null,
          userSkillId: userSkillId || null,
        }),
        description: encodedDescription,
      };
      updateTasksCache((prev) => [optimistic, ...prev]);
      setTitle('');
      setFormError('');

      const payload = {
        title: parsed.title,
        description: encodedDescription ?? undefined,
        userSkillId: userSkillId || undefined,
        priority: finalPriority,
        status: 'TODO' as const,
        plannedDate: plannedDate ?? undefined,
        estimatedMinutes: mins ? Math.min(720, Math.round(mins)) : undefined,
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
    onError: (err) => setFormError(err instanceof Error ? err.message : 'Could not create task'),
  });

  const toggleMutation = useMutation({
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

  const rescheduleTodayMutation = useMutation({
    networkMode: 'always',
    mutationFn: (task: PracticeTaskResponse) => {
      updateTasksCache((prev) => applyOptimisticTaskPatch(prev, task.id, { plannedDate: todayIso }));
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
          payload: { plannedDate: todayIso },
        },
        () => client.updateTask(task.id, { plannedDate: todayIso }),
      );
    },
    onSuccess: async (res) => {
      if (res.status !== 'queued') {
        await queryClient.invalidateQueries({ queryKey: ['tasks'] });
      }
    },
  });

  const editMutation = useMutation({
    networkMode: 'always',
    mutationFn: () => {
      if (!editing) throw new Error('No task selected');
      const mins = Number(editMinutes);
      const encodedDescription = encodeTaskDescription({
        notes: editDescription,
        scheduledTime: editTime.trim() || null,
        reminderEnabled: editReminder,
      });
      const patch = {
        title: editTitle.trim(),
        description: encodedDescription,
        userSkillId: editSkillId || null,
        priority: editPriority,
        plannedDate: editDate || null,
        estimatedMinutes: mins > 0 ? Math.min(720, Math.round(mins)) : null,
      };
      const target = editing;
      updateTasksCache((prev) => applyOptimisticTaskPatch(prev, target.id, patch));
      setEditing(null);
      if (target.id.startsWith('local-')) {
        return Promise.resolve({ status: 'queued' as const, clientMutationId: target.id });
      }
      return submitOffline(
        {
          clientMutationId: crypto.randomUUID(),
          operation: 'TASK_UPDATE',
          entityId: target.id,
          expectedVersion: target.version,
          clientTimestamp: new Date().toISOString(),
          payload: patch,
        },
        () => client.updateTask(target.id, patch),
      );
    },
    onSuccess: async (res) => {
      if (res.status !== 'queued') {
        await queryClient.invalidateQueries({ queryKey: ['tasks'] });
      }
    },
  });

  const deleteMutation = useMutation({
    networkMode: 'always',
    mutationFn: (task: PracticeTaskResponse) => {
      updateTasksCache((prev) => applyOptimisticTaskRemove(prev, task.id));
      if (task.id.startsWith('local-')) {
        return Promise.resolve({ status: 'queued' as const, clientMutationId: task.id });
      }
      return submitOffline(
        {
          clientMutationId: crypto.randomUUID(),
          operation: 'TASK_DELETE',
          entityId: task.id,
          clientTimestamp: new Date().toISOString(),
          payload: {},
        },
        () => client.deleteTask(task.id),
      );
    },
    onSuccess: async (res) => {
      if (res.status !== 'queued') {
        await queryClient.invalidateQueries({ queryKey: ['tasks'] });
      }
    },
  });

  const openEdit = (t: PracticeTaskResponse) => {
    const meta = decodeTaskDescription(t.description);
    setEditing(t);
    setEditTitle(t.title);
    setEditDescription(meta.cleanNotes);
    setEditSkillId(t.userSkillId ?? '');
    setEditPriority(t.priority);
    setEditMinutes(t.estimatedMinutes ? String(t.estimatedMinutes) : '');
    setEditDate(t.plannedDate ?? '');
    setEditTime(meta.scheduledTime ?? '');
    setEditReminder(meta.reminderEnabled);
  };

  const focusHref = (task: PracticeTaskResponse, twoMinute = false) => {
    const params = new URLSearchParams();
    if (task.userSkillId) params.set('skillId', task.userSkillId);
    params.set('title', task.title);
    if (twoMinute) {
      params.set('minutes', '2');
      params.set('preset', 'two-minute');
    } else if (task.estimatedMinutes) {
      params.set('minutes', String(task.estimatedMinutes));
    }
    return `/focus?${params.toString()}`;
  };

  const renderTaskRow = (task: PracticeTaskResponse, showMoveToday = false) => {
    const isDone = task.status === 'DONE';
    const pMeta = PRIORITY_META[task.priority];
    const meta = decodeTaskDescription(task.description);
    const skillLabel = task.userSkill?.customName ?? task.userSkill?.skill.name ?? null;

    return (
      <div
        key={task.id}
        className="flex flex-wrap items-center justify-between gap-3 py-3 group"
      >
        <div className="flex min-w-0 flex-1 items-start gap-3">
          <button
            type="button"
            aria-label={isDone ? `Mark ${task.title} incomplete` : `Complete ${task.title}`}
            onClick={() => toggleMutation.mutate(task)}
            className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 transition-colors cursor-pointer ${
              isDone
                ? 'border-[#4F9A66] bg-[#4F9A66] text-white'
                : 'bg-white hover:bg-[#EAF5ED]'
            }`}
            style={!isDone ? { borderColor: pMeta.color } : undefined}
          >
            {isDone ? <Check className="h-3 w-3 stroke-[3]" /> : null}
          </button>

          <div className="min-w-0 flex-1">
            <p
              className={`text-[13.5px] font-medium ${
                isDone ? 'text-[#8B949E] line-through' : 'text-[#161B22]'
              }`}
            >
              {task.title}
            </p>
            {meta.cleanNotes ? (
              <p className="mt-0.5 truncate text-[12px] text-[#57606A]">{meta.cleanNotes}</p>
            ) : null}
            <div className="mt-1.5 flex flex-wrap items-center gap-2">
              {meta.scheduledTime ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-[#EAF5ED] px-2 py-0.5 text-[11px] font-semibold text-[#2D6A43] tabular-nums">
                  {meta.reminderEnabled ? (
                    <Bell className="h-3 w-3" />
                  ) : (
                    <Clock className="h-3 w-3" />
                  )}
                  {meta.scheduledTime}
                </span>
              ) : null}
              <span
                className="inline-flex items-center gap-1 text-[11px] font-semibold"
                style={{ color: pMeta.color }}
              >
                <Flag className="h-3 w-3" />
                {pMeta.short}
              </span>
              {skillLabel ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-[#F3F5F7] px-2 py-0.5 text-[11px] text-[#57606A]">
                  <span
                    className="h-1.5 w-1.5 rounded-full"
                    style={{ backgroundColor: task.userSkill?.colorHex ?? '#4F9A66' }}
                  />
                  {skillLabel}
                </span>
              ) : null}
              {task.estimatedMinutes ? (
                <span className="inline-flex items-center gap-1 text-[11px] text-[#57606A] tabular-nums">
                  <Clock className="h-3 w-3" />
                  {task.estimatedMinutes}m
                </span>
              ) : null}
              {task.plannedDate ? (
                <span
                  className={`inline-flex items-center gap-1 text-[11px] tabular-nums ${
                    task.plannedDate < todayIso && !isDone
                      ? 'font-medium text-[#DC2626]'
                      : 'text-[#57606A]'
                  }`}
                >
                  <Calendar className="h-3 w-3" />
                  {task.plannedDate === todayIso ? 'Today' : task.plannedDate}
                </span>
              ) : null}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {showMoveToday && !isDone ? (
            <Button
              size="sm"
              variant="secondary"
              onClick={() => rescheduleTodayMutation.mutate(task)}
            >
              <RotateCcw className="h-3 w-3 text-[#4F9A66]" />
              Today
            </Button>
          ) : null}
          {!isDone ? (
            <>
              <Link href={focusHref(task, true)} title="Start 2-Minute Rule">
                <Button size="sm" variant="secondary">
                  <Zap className="h-3 w-3 text-[#2D6A43]" />
                  2m
                </Button>
              </Link>
              <Link href={focusHref(task)}>
                <Button size="sm" variant="secondary">
                  <Play className="h-3 w-3 fill-current text-[#4F9A66]" />
                  Focus
                </Button>
              </Link>
            </>
          ) : null}
          <button
            type="button"
            aria-label={`Edit ${task.title}`}
            onClick={() => openEdit(task)}
            className="rounded-lg p-1.5 text-[#57606A] hover:bg-[#F3F5F7] hover:text-[#161B22] cursor-pointer"
          >
            <Edit3 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            aria-label={`Delete ${task.title}`}
            onClick={() => deleteMutation.mutate(task)}
            className="rounded-lg p-1.5 text-[#57606A] hover:bg-[#FEF2F2] hover:text-[#DC2626] cursor-pointer"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    );
  };

  const todayCount = plan.today.length + plan.overdue.length;
  const weekCount = plan.days.reduce((acc, d) => acc + d.tasks.length, 0);

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-[22px] font-bold tracking-tight text-[#161B22]">
              Tasks &amp; Weekly Planner
            </h1>
            <p className="mt-1 text-[13px] text-[#57606A]">
              Natural input:{' '}
              <code className="rounded bg-[#F3F5F7] px-1.5 py-0.5 text-[11px] text-[#2D6A43]">
                Deep Work 09:30 !p1 45m @juma
              </code>
            </p>
          </div>
          <div className="flex items-center gap-3">
            {notifPermission !== 'granted' && notifPermission !== 'unsupported' ? (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => void requestWebNotificationPermission().then(setNotifPermission)}
              >
                <Bell className="h-3.5 w-3.5 text-[#4F9A66]" />
                Enable Reminders
              </Button>
            ) : null}
            <div className="w-44 space-y-1">
              <div className="flex justify-between text-[11px] font-medium text-[#57606A] tabular-nums">
                <span>Today Progress</span>
                <span>
                  {todayCompletion.doneToday}/{todayCompletion.total}
                </span>
              </div>
              <LinearProgress percent={todayCompletion.pct} />
            </div>
          </div>
        </div>

        {/* Atomic Habits & Deep Work Execution Scorecard */}
        <Card className="bg-[#FAFDFB] border-[#C8E6CE]">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-0.5 min-w-0 flex-1">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#2D6A43]">
                Execution Scorecard
              </p>
              <p className="text-[13px] text-[#161B22]">{scorecard.principleCue}</p>
            </div>
            <div className="flex items-center gap-5 shrink-0 tabular-nums text-center">
              <div>
                <p className="text-[11px] text-[#57606A]">Done</p>
                <p className="text-[16px] font-bold text-[#2D6A43]">{scorecard.todayDone}</p>
              </div>
              <div>
                <p className="text-[11px] text-[#57606A]">Left</p>
                <p className="text-[16px] font-bold text-[#161B22]">{scorecard.todayRemaining}</p>
              </div>
              <div>
                <p className="text-[11px] text-[#57606A]">Week</p>
                <p className="text-[16px] font-bold text-[#161B22]">
                  {scorecard.weekDone}/{scorecard.weekTotal}
                </p>
              </div>
              {scorecard.nextTimedTask ? (
                <div className="text-left pl-3 border-l border-[#C8E6CE]">
                  <p className="text-[10px] font-semibold uppercase text-[#2D6A43]">Next Block</p>
                  <p className="text-[12px] font-semibold text-[#161B22]">
                    {scorecard.nextTimedTask.time}
                  </p>
                </div>
              ) : null}
            </div>
          </div>
        </Card>

        {/* Smart Quick-Add Bar */}
        <Card>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!title.trim()) {
                setFormError('Task title is required.');
                return;
              }
              createMutation.mutate();
            }}
            className="space-y-3"
          >
            <div className="flex flex-col gap-3 sm:flex-row">
              <div className="flex-1">
                <Input
                  placeholder="Add task… e.g. Review PR 09:30 !p1 25m @today"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  aria-label="Task title"
                />
              </div>
              <Button type="submit">
                <Plus className="h-4 w-4" />
                Add Task
              </Button>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
              <Select
                label="Skill"
                value={userSkillId}
                onChange={(e) => setUserSkillId(e.target.value)}
              >
                <option value="">General</option>
                {skills.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.displayName}
                  </option>
                ))}
              </Select>

              <Select
                label="Priority"
                value={priority}
                onChange={(e) => setPriority(e.target.value as TaskPriority)}
              >
                <option value="URGENT">P1 · Urgent</option>
                <option value="HIGH">P2 · High</option>
                <option value="MEDIUM">P3 · Medium</option>
                <option value="LOW">P4 · Low</option>
              </Select>

              <div className="space-y-1.5">
                <label className="block text-[12px] font-medium text-[#161B22]">Estimate</label>
                <div className="flex items-center gap-1">
                  {DURATION_PRESETS.map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setEstimatedMinutes(String(m))}
                      className={`h-9 flex-1 rounded-lg border text-[12px] font-medium tabular-nums cursor-pointer transition-colors ${
                        estimatedMinutes === String(m)
                          ? 'border-[#4F9A66] bg-[#EAF5ED] text-[#2D6A43]'
                          : 'border-[#E5E8EB] bg-white text-[#57606A] hover:bg-[#F7F8FA]'
                      }`}
                    >
                      {m}m
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-[12px] font-medium text-[#161B22]">Reminder Time</label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="time"
                    value={scheduledTime}
                    onChange={(e) => setScheduledTime(e.target.value)}
                    aria-label="Reminder time"
                    className="h-9 flex-1 rounded-lg border border-[#E5E8EB] bg-white px-2 text-[12px] text-[#161B22] tabular-nums focus:border-[#4F9A66] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setReminderEnabled((v) => !v)}
                    title={reminderEnabled ? 'Reminder bell ON' : 'Silent'}
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border cursor-pointer ${
                      reminderEnabled
                        ? 'border-[#C8E6CE] bg-[#EAF5ED] text-[#2D6A43]'
                        : 'border-[#E5E8EB] bg-white text-[#8B949E]'
                    }`}
                  >
                    {reminderEnabled ? <Bell className="h-4 w-4" /> : <BellOff className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-[12px] font-medium text-[#161B22]">Schedule</label>
                <div className="flex items-center gap-1.5">
                  <select
                    value={scheduleMode}
                    onChange={(e) =>
                      setScheduleMode(
                        e.target.value as 'today' | 'tomorrow' | 'inbox' | 'custom',
                      )
                    }
                    className="h-9 flex-1 rounded-lg border border-[#E5E8EB] bg-white px-2.5 text-[13px] text-[#161B22] focus:border-[#4F9A66] focus:outline-none"
                  >
                    <option value="today">Today</option>
                    <option value="tomorrow">Tomorrow</option>
                    <option value="inbox">Inbox (Unscheduled)</option>
                    <option value="custom">Pick date…</option>
                  </select>
                  {scheduleMode === 'custom' ? (
                    <input
                      type="date"
                      value={customDate}
                      onChange={(e) => setCustomDate(e.target.value)}
                      className="h-9 rounded-lg border border-[#E5E8EB] bg-white px-2 text-[12px] text-[#161B22]"
                    />
                  ) : null}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-[#8B949E]">Quick time:</span>
              {QUICK_TIMES.map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setScheduledTime((prev) => (prev === t ? '' : t))}
                  className={`rounded-full border px-2.5 py-0.5 text-[11px] tabular-nums cursor-pointer ${
                    scheduledTime === t
                      ? 'border-[#4F9A66] bg-[#EAF5ED] font-semibold text-[#2D6A43]'
                      : 'border-[#E5E8EB] bg-white text-[#57606A] hover:bg-[#F7F8FA]'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>

            {!isOnline ? (
              <p className="rounded-lg bg-[#FFF8E6] px-3 py-2 text-[12px] text-[#8A5A00]" role="status">
                Offline mode — changes appear instantly and sync automatically when reconnected.
              </p>
            ) : null}
            {formError ? (
              <p className="text-[12px] text-[#DC2626]" role="alert">
                {formError}
              </p>
            ) : null}
          </form>
        </Card>

        {/* Segmented Tabs */}
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              ['today', 'Today', todayCount],
              ['week', 'This Week', weekCount],
              ['inbox', 'Inbox', plan.inbox.length],
              ['done', 'Done', plan.done.length],
            ] as const
          ).map(([key, label, count]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-4 py-1.5 text-[12px] font-semibold cursor-pointer transition-colors ${
                tab === key
                  ? 'border-[#4F9A66] bg-[#EAF5ED] text-[#2D6A43]'
                  : 'border-[#E5E8EB] bg-white text-[#57606A] hover:bg-[#F7F8FA]'
              }`}
            >
              {label}
              <span className="rounded-full bg-black/5 px-1.5 text-[11px] tabular-nums">
                {count}
              </span>
            </button>
          ))}
        </div>

        {/* Content */}
        {tasksQuery.isLoading && !tasksQuery.data ? (
          <Card>
            <SkeletonRows count={4} />
          </Card>
        ) : tasksQuery.isError && !tasksQuery.data ? (
          <Card>
            <ErrorState message="Could not load tasks." onRetry={() => tasksQuery.refetch()} />
          </Card>
        ) : tab === 'today' ? (
          <div className="space-y-4">
            {plan.overdue.length > 0 ? (
              <Card className="border-[#FECACA]">
                <div className="mb-2 flex items-center justify-between">
                  <h2 className="text-[13px] font-bold text-[#DC2626]">
                    Overdue ({plan.overdue.length})
                  </h2>
                  <Badge tone="danger">Needs reschedule</Badge>
                </div>
                <div className="divide-y divide-[#EEF1F4]">
                  {plan.overdue.map((t) => renderTaskRow(t, true))}
                </div>
              </Card>
            ) : null}

            <Card>
              <h2 className="mb-2 text-[13px] font-bold text-[#161B22]">
                Today ({plan.today.length})
              </h2>
              {plan.today.length === 0 ? (
                <EmptyState
                  icon={<CheckSquare className="h-5 w-5" />}
                  title="All clear for today"
                  description="Add a focused task above to build momentum."
                />
              ) : (
                <div className="divide-y divide-[#EEF1F4]">
                  {plan.today.map((t) => renderTaskRow(t))}
                </div>
              )}
            </Card>
          </div>
        ) : tab === 'week' ? (
          <div className="space-y-3">
            {plan.days.map((day) => {
              const dt = new Date(`${day.dateKey}T00:00:00Z`);
              const dayLabel = day.isToday
                ? 'Today'
                : day.isTomorrow
                  ? 'Tomorrow'
                  : dt.toLocaleDateString('en-US', {
                      weekday: 'short',
                      month: 'short',
                      day: 'numeric',
                      timeZone: 'UTC',
                    });
              return (
                <Card key={day.dateKey} className={day.isToday ? 'border-[#C8E6CE]' : ''}>
                  <div className="mb-2 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <h2 className="text-[14px] font-bold text-[#161B22]">{dayLabel}</h2>
                      <span className="text-[12px] text-[#8B949E] tabular-nums">{day.dateKey}</span>
                      {day.isToday ? <Badge tone="green">Today</Badge> : null}
                    </div>
                    <span className="text-[12px] text-[#57606A] tabular-nums">
                      {day.tasks.length} {day.tasks.length === 1 ? 'task' : 'tasks'}
                    </span>
                  </div>
                  {day.tasks.length === 0 ? (
                    <p className="py-1.5 text-[12px] text-[#8B949E]">No tasks scheduled.</p>
                  ) : (
                    <div className="divide-y divide-[#EEF1F4]">
                      {day.tasks.map((t) => renderTaskRow(t))}
                    </div>
                  )}
                </Card>
              );
            })}
          </div>
        ) : tab === 'inbox' ? (
          <Card>
            {plan.inbox.length === 0 ? (
              <EmptyState
                icon={<CheckSquare className="h-5 w-5" />}
                title="Inbox is empty"
                description="Capture quick ideas anytime with @inbox."
              />
            ) : (
              <div className="divide-y divide-[#EEF1F4]">
                {plan.inbox.map((t) => renderTaskRow(t, true))}
              </div>
            )}
          </Card>
        ) : (
          <Card>
            {plan.done.length === 0 ? (
              <EmptyState
                icon={<CheckSquare className="h-5 w-5" />}
                title="No completed tasks yet"
                description="Check off tasks to track your daily execution."
              />
            ) : (
              <div className="divide-y divide-[#EEF1F4]">
                {plan.done.map((t) => renderTaskRow(t))}
              </div>
            )}
          </Card>
        )}
      </div>

      {/* Edit Modal */}
      <Modal
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title="Edit Task"
        subtitle="Update schedule, reminder time, estimate, or skill link."
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!editTitle.trim()) return;
            editMutation.mutate();
          }}
          className="space-y-4"
        >
          <Input
            label="Title"
            value={editTitle}
            onChange={(e) => setEditTitle(e.target.value)}
            required
          />
          <Textarea
            label="Notes / Details"
            value={editDescription}
            onChange={(e) => setEditDescription(e.target.value)}
          />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Select
              label="Skill"
              value={editSkillId}
              onChange={(e) => setEditSkillId(e.target.value)}
            >
              <option value="">General</option>
              {skills.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.displayName}
                </option>
              ))}
            </Select>
            <Select
              label="Priority"
              value={editPriority}
              onChange={(e) => setEditPriority(e.target.value as TaskPriority)}
            >
              <option value="URGENT">P1 · Urgent</option>
              <option value="HIGH">P2 · High</option>
              <option value="MEDIUM">P3 · Medium</option>
              <option value="LOW">P4 · Low</option>
            </Select>
            <Input
              label="Planned Date"
              type="date"
              value={editDate}
              onChange={(e) => setEditDate(e.target.value)}
            />
            <Input
              label="Reminder Time"
              type="time"
              value={editTime}
              onChange={(e) => setEditTime(e.target.value)}
            />
            <Input
              label="Estimated Minutes"
              type="number"
              min={1}
              max={720}
              value={editMinutes}
              onChange={(e) => setEditMinutes(e.target.value)}
            />
            <div className="flex items-end pb-1">
              <label className="flex items-center gap-2 text-[13px] text-[#161B22] cursor-pointer">
                <input
                  type="checkbox"
                  checked={editReminder}
                  onChange={(e) => setEditReminder(e.target.checked)}
                  className="accent-[#4F9A66]"
                />
                Remind at scheduled time
              </label>
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setEditing(null)}>
              Cancel
            </Button>
            <Button type="submit" loading={editMutation.isPending}>
              Save Changes
            </Button>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}
