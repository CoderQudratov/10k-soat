import React, { useMemo, useState } from 'react';
import {
  applyOptimisticTaskPatch,
  applyOptimisticTaskRemove,
  applyOptimisticTaskToggle,
  createOptimisticTask,
  isNetworkError,
  type PracticeTaskResponse,
} from '@10k-soat/api-client';
import type { TaskPriority } from '@10k-soat/contracts';
import { formatLocalDateKey, shiftDateKey } from '@10k-soat/design-tokens';
import {
  buildWeeklyTaskPlan,
  computeExecutionScorecard,
  decodeTaskDescription,
  encodeTaskDescription,
  parseQuickTaskInput,
} from '@10k-soat/domain';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Bell,
  BellOff,
  Calendar,
  Check,
  Clock,
  Edit3,
  Flag,
  Play,
  Plus,
  RotateCcw,
  Trash2,
  Zap,
} from 'lucide-react';
import { createOfflineQueryFn, generateUuid, getDesktopBridge } from '../lib/desktop-runtime.js';
import { useRouter } from '../lib/router.js';
import { useDesktopApp } from '../providers/desktop-providers.js';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  LoadingState,
  Modal,
  ProgressBar,
  Select,
  Textarea,
} from '../components/ui/index.js';

type PlannerTab = 'today' | 'week' | 'inbox' | 'done';

const PRIORITY_META: Record<TaskPriority, { label: string; short: string; color: string }> = {
  URGENT: { label: 'P1 · Urgent', short: 'P1', color: '#DC2626' },
  HIGH: { label: 'P2 · High', short: 'P2', color: '#D97706' },
  MEDIUM: { label: 'P3 · Medium', short: 'P3', color: '#4F9A66' },
  LOW: { label: 'P4 · Low', short: 'P4', color: '#8B949E' },
};

const DURATION_PRESETS = [15, 25, 50, 90] as const;
const QUICK_TIMES = ['09:00', '14:00', '18:00', '21:00'] as const;

export function PlannerPage() {
  const { client, queue, hasToken, refreshPendingCount, refreshDbStats } = useDesktopApp();
  const { navigate } = useRouter();
  const queryClient = useQueryClient();

  const [tab, setTab] = useState<PlannerTab>('today');
  const [title, setTitle] = useState('');
  const [userSkillId, setUserSkillId] = useState('');
  const [priority, setPriority] = useState<TaskPriority>('MEDIUM');
  const [scheduleMode, setScheduleMode] = useState<'today' | 'tomorrow' | 'inbox' | 'custom'>('today');
  const [customDate, setCustomDate] = useState('');
  const [estimatedMinutes, setEstimatedMinutes] = useState('25');
  const [scheduledTime, setScheduledTime] = useState('');
  const [reminderEnabled, setReminderEnabled] = useState(true);
  const [feedback, setFeedback] = useState<string | null>(null);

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

  const meQuery = useQuery({
    queryKey: ['me'],
    enabled: hasToken,
    queryFn: createOfflineQueryFn('me', 'default', () => client.getMe()),
  });

  const tasksQuery = useQuery({
    queryKey: ['tasks', 'all'],
    enabled: hasToken,
    queryFn: createOfflineQueryFn('tasks', 'all', () => client.listTasks({ limit: 100 })),
  });

  const skillsQuery = useQuery({
    queryKey: ['skills', 'active'],
    enabled: hasToken,
    queryFn: createOfflineQueryFn('skills', 'active', () => client.listUserSkills()),
  });

  const userTz =
    meQuery.data?.data?.profile?.timezone ||
    Intl.DateTimeFormat().resolvedOptions().timeZone ||
    'UTC';
  const todayKey = useMemo(() => formatLocalDateKey(new Date(), userTz), [userTz]);
  const tomorrowKey = useMemo(() => shiftDateKey(todayKey, 1), [todayKey]);

  const tasks = useMemo(() => tasksQuery.data?.data ?? [], [tasksQuery.data]);
  const skills = skillsQuery.data?.data ?? [];
  const plan = useMemo(() => buildWeeklyTaskPlan(tasks, todayKey), [tasks, todayKey]);
  const scorecard = useMemo(
    () => computeExecutionScorecard(tasks, todayKey),
    [tasks, todayKey],
  );

  const todayCompletion = useMemo(() => {
    const doneToday = plan.done.filter((t) => t.plannedDate === todayKey).length;
    const total = doneToday + plan.today.length;
    return { doneToday, total, pct: total > 0 ? Math.round((doneToday / total) * 100) : 0 };
  }, [plan.done, plan.today, todayKey]);

  const persistLocalTasks = async (next: PracticeTaskResponse[]) => {
    const wrapped = { success: true, data: next };
    queryClient.setQueryData(['tasks', 'all'], wrapped);
    await getDesktopBridge().cacheSet('tasks', 'all', wrapped);
  };

  const createMutation = useMutation({
    mutationFn: async () => {
      const raw = title.trim();
      if (!raw) throw new Error('Enter a task title');
      const parsed = parseQuickTaskInput(raw, todayKey);
      const finalPriority = parsed.priority ?? priority;
      const mins = parsed.estimatedMinutes ?? (Number(estimatedMinutes) > 0 ? Number(estimatedMinutes) : undefined);
      const defaultDate =
        scheduleMode === 'today'
          ? todayKey
          : scheduleMode === 'tomorrow'
            ? tomorrowKey
            : scheduleMode === 'custom'
              ? customDate || null
              : null;
      const finalDate = parsed.plannedDate !== undefined ? parsed.plannedDate : defaultDate;
      const finalTime = parsed.scheduledTime ?? (scheduledTime.trim() || null);
      const encodedDescription = encodeTaskDescription({
        scheduledTime: finalTime,
        reminderEnabled,
      });
      const idempotencyKey = generateUuid();

      const localSkill = skills.find((s) => s.id === userSkillId);
      const optimisticBase: PracticeTaskResponse = {
        ...createOptimisticTask({
          id: `local-${idempotencyKey}`,
          title: parsed.title,
          priority: finalPriority,
          plannedDate: finalDate,
          estimatedMinutes: mins ?? null,
          userSkillId: userSkillId || null,
        }),
        description: encodedDescription,
      };
      const optimistic: PracticeTaskResponse = localSkill
        ? {
            ...optimisticBase,
            userSkill: {
              id: localSkill.id,
              customName: localSkill.customName,
              colorHex: localSkill.colorHex,
              skill: {
                id: localSkill.skill.id,
                name: localSkill.skill.name,
                slug: localSkill.skill.slug,
              },
            },
          }
        : optimisticBase;

      await persistLocalTasks([optimistic, ...tasks]);
      setTitle('');

      const dto = {
        title: parsed.title,
        description: encodedDescription ?? undefined,
        userSkillId: userSkillId || undefined,
        priority: finalPriority,
        plannedDate: finalDate ?? undefined,
        estimatedMinutes: mins ? Math.min(720, Math.round(mins)) : undefined,
        idempotencyKey,
        status: 'TODO' as const,
        sortOrder: 0,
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
        return { queued: true };
      };

      if (!navigator.onLine) return enqueueOffline();

      try {
        await client.createTask(dto);
        return { queued: false };
      } catch (err) {
        if (isNetworkError(err)) return enqueueOffline();
        throw err;
      }
    },
    onSuccess: async (res) => {
      if (res.queued) {
        setFeedback('Saved offline in SQLite — will sync automatically.');
      } else {
        setFeedback(null);
        await queryClient.invalidateQueries({ queryKey: ['tasks'] });
      }
    },
  });

  const toggleMutation = useMutation({
    mutationFn: async (task: PracticeTaskResponse) => {
      const nextStatus: PracticeTaskResponse['status'] =
        task.status === 'DONE' ? 'TODO' : 'DONE';
      const updatedList = applyOptimisticTaskToggle(tasks, task.id, nextStatus);
      await persistLocalTasks(updatedList);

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
        else throw err;
      }
    },
  });

  const rescheduleTodayMutation = useMutation({
    mutationFn: async (task: PracticeTaskResponse) => {
      const updatedList = applyOptimisticTaskPatch(tasks, task.id, { plannedDate: todayKey });
      await persistLocalTasks(updatedList);

      const enqueueOffline = async () => {
        if (!task.id.startsWith('local-')) {
          await queue.enqueue({
            clientMutationId: generateUuid(),
            operation: 'TASK_UPDATE',
            entityId: task.id,
            expectedVersion: task.version,
            clientTimestamp: new Date().toISOString(),
            payload: { plannedDate: todayKey },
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
        await client.updateTask(task.id, { plannedDate: todayKey });
        await queryClient.invalidateQueries({ queryKey: ['tasks'] });
      } catch (err) {
        if (isNetworkError(err)) await enqueueOffline();
        else throw err;
      }
    },
  });

  const editMutation = useMutation({
    mutationFn: async () => {
      if (!editing) return;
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
      const updatedList = applyOptimisticTaskPatch(tasks, editing.id, patch);
      const target = editing;
      setEditing(null);
      await persistLocalTasks(updatedList);

      const enqueueOffline = async () => {
        if (!target.id.startsWith('local-')) {
          await queue.enqueue({
            clientMutationId: generateUuid(),
            operation: 'TASK_UPDATE',
            entityId: target.id,
            expectedVersion: target.version,
            clientTimestamp: new Date().toISOString(),
            payload: patch,
          });
          await refreshPendingCount();
          await refreshDbStats();
        }
      };

      if (!navigator.onLine || target.id.startsWith('local-')) {
        await enqueueOffline();
        return;
      }
      try {
        await client.updateTask(target.id, patch);
        await queryClient.invalidateQueries({ queryKey: ['tasks'] });
      } catch (err) {
        if (isNetworkError(err)) await enqueueOffline();
        else throw err;
      }
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (task: PracticeTaskResponse) => {
      const nextList = applyOptimisticTaskRemove(tasks, task.id);
      await persistLocalTasks(nextList);

      const enqueueOffline = async () => {
        if (!task.id.startsWith('local-')) {
          await queue.enqueue({
            clientMutationId: generateUuid(),
            operation: 'TASK_DELETE',
            entityId: task.id,
            clientTimestamp: new Date().toISOString(),
            payload: {},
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
        await client.deleteTask(task.id);
        await queryClient.invalidateQueries({ queryKey: ['tasks'] });
      } catch (err) {
        if (isNetworkError(err)) await enqueueOffline();
        else throw err;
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

  const renderTaskRow = (task: PracticeTaskResponse, showMoveToday = false) => {
    const isDone = task.status === 'DONE';
    const pMeta = PRIORITY_META[task.priority];
    const meta = decodeTaskDescription(task.description);
    return (
      <div key={task.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5">
        <div className="flex items-start gap-3 min-w-0 flex-1">
          <button
            type="button"
            onClick={() => toggleMutation.mutate(task)}
            aria-label={isDone ? `Mark ${task.title} incomplete` : `Complete ${task.title}`}
            className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 transition-colors cursor-pointer ${
              isDone ? 'border-[#4F9A66] bg-[#4F9A66] text-white' : 'bg-white hover:bg-[#EAF5ED]'
            }`}
            style={!isDone ? { borderColor: pMeta.color } : undefined}
          >
            {isDone ? <Check className="h-3 w-3 stroke-[3]" /> : null}
          </button>
          <div className="min-w-0 flex-1">
            <p
              className={`text-[13px] font-semibold ${
                isDone ? 'line-through text-[#8B949E]' : 'text-[#161B22]'
              }`}
            >
              {task.title}
            </p>
            {meta.cleanNotes ? (
              <p className="mt-0.5 truncate text-[12px] text-[#57606A]">{meta.cleanNotes}</p>
            ) : null}
            <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-[#57606A]">
              {meta.scheduledTime ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-[#EAF5ED] px-2 py-0.5 text-[11px] font-semibold text-[#2D6A43] tabular-nums">
                  {meta.reminderEnabled ? <Bell className="h-3 w-3" /> : <Clock className="h-3 w-3" />}
                  {meta.scheduledTime}
                </span>
              ) : null}
              <span
                className="inline-flex items-center gap-1 font-semibold"
                style={{ color: pMeta.color }}
              >
                <Flag className="h-3 w-3" />
                {pMeta.short}
              </span>
              {task.userSkill ? (
                <Badge variant="green">
                  {task.userSkill.customName ?? task.userSkill.skill.name}
                </Badge>
              ) : null}
              {task.estimatedMinutes ? (
                <span className="inline-flex items-center gap-1 tabular-nums">
                  <Clock className="h-3 w-3" />
                  {task.estimatedMinutes}m
                </span>
              ) : null}
              {task.plannedDate ? (
                <span
                  className={`inline-flex items-center gap-1 tabular-nums ${
                    task.plannedDate < todayKey && !isDone ? 'font-semibold text-[#DC2626]' : ''
                  }`}
                >
                  <Calendar className="h-3 w-3" />
                  {task.plannedDate === todayKey ? 'Today' : task.plannedDate}
                </span>
              ) : null}
              {task.id.startsWith('local-') ? (
                <Badge variant="amber">Queued Offline</Badge>
              ) : null}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {showMoveToday && !isDone ? (
            <Button
              size="sm"
              variant="outline"
              onClick={() => rescheduleTodayMutation.mutate(task)}
            >
              <RotateCcw className="h-3 w-3 text-[#4F9A66]" />
              Today
            </Button>
          ) : null}
          {!isDone ? (
            <>
              <button
                type="button"
                onClick={() =>
                  navigate(
                    `/focus?preset=two_min${task.userSkillId ? `&skillId=${task.userSkillId}` : ''}`,
                  )
                }
                className="inline-flex items-center gap-1 rounded-lg border border-[#C8E6CE] bg-[#EAF5ED] px-2.5 py-1.5 text-[11px] font-semibold text-[#2D6A43] hover:bg-[#DCF0E1] cursor-pointer"
              >
                <Zap className="h-3 w-3" />
                2m
              </button>
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  navigate(`/focus${task.userSkillId ? `?skillId=${task.userSkillId}` : ''}`)
                }
              >
                <Play className="h-3 w-3 fill-current text-[#4F9A66]" />
                Focus
              </Button>
            </>
          ) : null}
          <button
            type="button"
            onClick={() => openEdit(task)}
            aria-label={`Edit ${task.title}`}
            className="rounded-lg p-1.5 text-[#8B949E] hover:bg-[#F3F5F7] hover:text-[#161B22] cursor-pointer"
          >
            <Edit3 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => deleteMutation.mutate(task)}
            aria-label={`Delete ${task.title}`}
            className="rounded-lg p-1.5 text-[#8B949E] hover:bg-[#FFEBE9] hover:text-[#CF222E] cursor-pointer"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      </div>
    );
  };

  const todayCount = plan.today.length + plan.overdue.length;
  const weekCount = plan.days.reduce((acc, d) => acc + d.tasks.length, 0);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[24px] font-bold tracking-tight text-[#161B22]">
            Tasks &amp; Weekly Planner
          </h1>
          <p className="mt-1 text-[13px] text-[#57606A]">
            Todoist-style offline planner — try{' '}
            <code className="rounded bg-[#F3F5F7] px-1.5 py-0.5 text-[11px] text-[#2D6A43]">
              Deep Work 09:30 !p1 45m @juma
            </code>
          </p>
        </div>
        <div className="w-48 space-y-1">
          <div className="flex justify-between text-[11px] font-medium text-[#57606A] tabular-nums">
            <span>Today Progress</span>
            <span>
              {todayCompletion.doneToday}/{todayCompletion.total}
            </span>
          </div>
          <ProgressBar value={todayCompletion.pct} max={100} height="xs" />
        </div>
      </div>

      {/* Atomic Habits & Deep Work Execution Scorecard */}
      <Card className="border-[#D8EBD9] bg-[#F5FBF6]/70">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex items-center gap-2">
              <Badge variant="green">Execution Scorecard</Badge>
              {scorecard.nextTimedTask ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-white px-2 py-0.5 text-[11px] font-semibold text-[#2D6A43] border border-[#C8E6CE] tabular-nums">
                  <Bell className="h-3 w-3" />
                  Next: {scorecard.nextTimedTask.time} · {scorecard.nextTimedTask.title}
                </span>
              ) : null}
            </div>
            <p className="text-[12px] text-[#2D4A35]">{scorecard.principleCue}</p>
          </div>
          <div className="flex items-center gap-5 shrink-0 tabular-nums">
            <div className="text-right">
              <p className="text-[11px] text-[#57606A]">Today Done</p>
              <p className="text-[16px] font-bold text-[#2D6A43]">{scorecard.todayDone}</p>
            </div>
            <div className="text-right">
              <p className="text-[11px] text-[#57606A]">Remaining</p>
              <p className="text-[16px] font-bold text-[#161B22]">{scorecard.todayRemaining}</p>
            </div>
            <div className="text-right">
              <p className="text-[11px] text-[#57606A]">This Week</p>
              <p className="text-[16px] font-bold text-[#161B22]">
                {scorecard.weekDone}/{scorecard.weekTotal}
              </p>
            </div>
          </div>
        </div>
      </Card>

      {/* Smart Quick-Add Bar */}
      <Card>
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            createMutation.mutate();
          }}
        >
          <div className="flex gap-2.5">
            <div className="flex-1">
              <Input
                placeholder="Add task… e.g. Review PR !p1 25m @today"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </div>
            <Button type="submit" loading={createMutation.isPending}>
              <Plus className="h-4 w-4" />
              Add Task
            </Button>
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4 items-end">
            <Select label="Skill" value={userSkillId} onChange={(e) => setUserSkillId(e.target.value)}>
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

            <div className="space-y-1">
              <label className="block text-[12px] font-medium text-[#161B22]">Estimate</label>
              <div className="flex items-center gap-1">
                {DURATION_PRESETS.map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setEstimatedMinutes(String(m))}
                    className={`h-9 flex-1 rounded-lg border text-[12px] font-medium tabular-nums cursor-pointer ${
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

            <div className="space-y-1">
              <label className="block text-[12px] font-medium text-[#161B22]">Schedule</label>
              <div className="flex items-center gap-1.5">
                <select
                  value={scheduleMode}
                  onChange={(e) =>
                    setScheduleMode(e.target.value as 'today' | 'tomorrow' | 'inbox' | 'custom')
                  }
                  className="h-9 flex-1 rounded-lg border border-[#E5E8EB] bg-white px-2.5 text-[12px] text-[#161B22] focus:border-[#4F9A66] focus:outline-none"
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

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#EEF1F4] pt-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[12px] font-medium text-[#57606A]">Time Block</span>
              <input
                type="time"
                aria-label="Scheduled time"
                value={scheduledTime}
                onChange={(e) => setScheduledTime(e.target.value)}
                className="h-8 rounded-lg border border-[#E5E8EB] bg-white px-2 text-[12px] text-[#161B22] tabular-nums focus:border-[#4F9A66] focus:outline-none"
              />
              {QUICK_TIMES.map((qt) => (
                <button
                  key={qt}
                  type="button"
                  onClick={() => setScheduledTime((prev) => (prev === qt ? '' : qt))}
                  className={`h-8 rounded-full border px-2.5 text-[11px] font-medium tabular-nums cursor-pointer ${
                    scheduledTime === qt
                      ? 'border-[#4F9A66] bg-[#EAF5ED] text-[#2D6A43]'
                      : 'border-[#E5E8EB] bg-white text-[#57606A] hover:bg-[#F7F8FA]'
                  }`}
                >
                  {qt}
                </button>
              ))}
              {scheduledTime ? (
                <button
                  type="button"
                  onClick={() => setScheduledTime('')}
                  className="text-[11px] text-[#8B949E] hover:text-[#161B22] cursor-pointer"
                >
                  Clear
                </button>
              ) : null}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setReminderEnabled((v) => !v)}
                className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[11px] font-semibold cursor-pointer ${
                  reminderEnabled
                    ? 'border-[#C8E6CE] bg-[#EAF5ED] text-[#2D6A43]'
                    : 'border-[#E5E8EB] bg-white text-[#8B949E]'
                }`}
              >
                {reminderEnabled ? <Bell className="h-3.5 w-3.5" /> : <BellOff className="h-3.5 w-3.5" />}
                {reminderEnabled ? 'Reminder On' : 'Muted'}
              </button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  void getDesktopBridge().showNotification({
                    title: '10K SOAT Reminder Test',
                    body: 'Desktop OS notifications are working!',
                  });
                  setFeedback('Sent a test OS notification.');
                }}
              >
                <Bell className="h-3.5 w-3.5" />
                Test Alert
              </Button>
            </div>
          </div>
        </form>
        {feedback ? <p className="mt-2.5 text-[12px] text-[#7A5200]">{feedback}</p> : null}
      </Card>

      {/* Segmented Tabs */}
      <div className="flex flex-wrap items-center gap-2">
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
            className={`inline-flex items-center gap-1.5 rounded-full border px-4 py-1.5 text-[12px] font-semibold transition-colors cursor-pointer ${
              tab === key
                ? 'border-[#4F9A66] bg-[#EAF5ED] text-[#2D6A43]'
                : 'border-[#E5E8EB] bg-white text-[#57606A] hover:bg-[#F7F8FA]'
            }`}
          >
            {label}
            <span className="rounded-full bg-black/5 px-1.5 text-[11px] tabular-nums">{count}</span>
          </button>
        ))}
      </div>

      {/* Content */}
      {tasksQuery.isLoading && tasks.length === 0 ? (
        <LoadingState label="Loading tasks..." />
      ) : tab === 'today' ? (
        <div className="space-y-4">
          {plan.overdue.length > 0 ? (
            <Card padding="none" className="border-[#FECACA]">
              <div className="flex items-center justify-between border-b border-[#FEE2E2] px-5 py-3">
                <h2 className="text-[13px] font-bold text-[#DC2626]">
                  Overdue ({plan.overdue.length})
                </h2>
                <Badge variant="red">Needs reschedule</Badge>
              </div>
              <div className="divide-y divide-[#EEF1F4]">
                {plan.overdue.map((t) => renderTaskRow(t, true))}
              </div>
            </Card>
          ) : null}

          <Card padding="none">
            <div className="border-b border-[#EEF1F4] px-5 py-3">
              <h2 className="text-[13px] font-bold text-[#161B22]">
                Today ({plan.today.length})
              </h2>
            </div>
            {plan.today.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  title="All clear for today"
                  description="Add a focused task above — then launch it in 2 minutes."
                />
              </div>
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
              <Card key={day.dateKey} padding="none" className={day.isToday ? 'border-[#C8E6CE]' : ''}>
                <div className="flex items-center justify-between border-b border-[#EEF1F4] px-5 py-3">
                  <div className="flex items-center gap-2">
                    <h2 className="text-[13px] font-bold text-[#161B22]">{dayLabel}</h2>
                    <span className="text-[11px] text-[#8B949E] tabular-nums">{day.dateKey}</span>
                    {day.isToday ? <Badge variant="green">Today</Badge> : null}
                  </div>
                  <span className="text-[11px] text-[#57606A] tabular-nums">
                    {day.tasks.length} {day.tasks.length === 1 ? 'task' : 'tasks'}
                  </span>
                </div>
                {day.tasks.length === 0 ? (
                  <p className="px-5 py-3 text-[12px] text-[#8B949E]">No tasks scheduled.</p>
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
        <Card padding="none">
          {plan.inbox.length === 0 ? (
            <div className="p-6">
              <EmptyState
                title="Inbox is empty"
                description="Capture quick ideas anytime using @inbox."
              />
            </div>
          ) : (
            <div className="divide-y divide-[#EEF1F4]">
              {plan.inbox.map((t) => renderTaskRow(t, true))}
            </div>
          )}
        </Card>
      ) : (
        <Card padding="none">
          {plan.done.length === 0 ? (
            <div className="p-6">
              <EmptyState
                title="No completed tasks yet"
                description="Check off tasks to track daily execution."
              />
            </div>
          ) : (
            <div className="divide-y divide-[#EEF1F4]">
              {plan.done.map((t) => renderTaskRow(t))}
            </div>
          )}
        </Card>
      )}

      {/* Edit Modal */}
      <Modal
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title="Edit Task"
        subtitle="Update schedule, estimate, priority, or skill link."
      >
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!editTitle.trim()) return;
            editMutation.mutate();
          }}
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
            <Select label="Skill" value={editSkillId} onChange={(e) => setEditSkillId(e.target.value)}>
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
              label="Estimated Minutes"
              type="number"
              min={1}
              max={720}
              value={editMinutes}
              onChange={(e) => setEditMinutes(e.target.value)}
            />
            <Input
              label="Scheduled Time (HH:MM)"
              type="time"
              value={editTime}
              onChange={(e) => setEditTime(e.target.value)}
            />
            <div className="flex items-end pb-1.5">
              <label className="inline-flex items-center gap-2 text-[12px] font-medium text-[#161B22] cursor-pointer">
                <input
                  type="checkbox"
                  checked={editReminder}
                  onChange={(e) => setEditReminder(e.target.checked)}
                  className="h-4 w-4 rounded border-[#D0D7DE] accent-[#4F9A66]"
                />
                Enable OS reminder alert
              </label>
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setEditing(null)}>
              Cancel
            </Button>
            <Button type="submit" loading={editMutation.isPending}>
              Save Changes
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
