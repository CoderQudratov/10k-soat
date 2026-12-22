'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Calendar,
  Check,
  CheckSquare,
  Clock,
  Edit3,
  Play,
  Plus,
  Trash2,
  Zap,
} from 'lucide-react';
import type { PracticeTaskResponse } from '@10k-soat/api-client';
import type { TaskPriority } from '@10k-soat/contracts';
import { formatLocalDateKey, shiftDateKey } from '@10k-soat/design-tokens';
import { useApi } from '@/providers/app-providers';
import { AppShell } from '@/components/layout/app-shell';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input, Select, Textarea } from '@/components/ui/input';
import { Modal } from '@/components/ui/modal';
import { EmptyState, ErrorState, SkeletonRows } from '@/components/ui/states';

type PlannerTab = 'today' | 'upcoming' | 'backlog' | 'done' | 'all';

const PRIORITY_BADGE: Record<TaskPriority, { label: string; tone: 'neutral' | 'green' | 'amber' | 'danger' }> = {
  LOW: { label: 'Low', tone: 'neutral' },
  MEDIUM: { label: 'Medium', tone: 'green' },
  HIGH: { label: 'High', tone: 'amber' },
  URGENT: { label: 'Urgent', tone: 'danger' },
};

const DURATION_PRESETS = [25, 50, 90] as const;

export default function PlannerPage() {
  const queryClient = useQueryClient();
  const { client, hydrated, hasToken, isOnline, submitOffline } = useApi();

  const [tab, setTab] = useState<PlannerTab>('today');
  const [title, setTitle] = useState('');
  const [userSkillId, setUserSkillId] = useState('');
  const [priority, setPriority] = useState<TaskPriority>('MEDIUM');
  const [estimatedMinutes, setEstimatedMinutes] = useState('50');
  const [scheduleMode, setScheduleMode] = useState<'today' | 'tomorrow' | 'backlog' | 'custom'>('today');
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
  const todayIso = formatLocalDateKey(new Date(), userTimezone);
  const tomorrowIso = shiftDateKey(todayIso, 1);

  const skills = (skillsQuery.data?.data ?? []).filter((s) => s.status === 'ACTIVE');
  const allTasks = useMemo(() => tasksQuery.data?.data ?? [], [tasksQuery.data]);

  const counts = useMemo(() => {
    const incomplete = allTasks.filter((t) => t.status !== 'DONE' && t.status !== 'ARCHIVED');
    return {
      today: incomplete.filter((t) => t.plannedDate === todayIso).length,
      upcoming: incomplete.filter((t) => t.plannedDate && t.plannedDate > todayIso).length,
      backlog: incomplete.filter((t) => !t.plannedDate).length,
      done: allTasks.filter((t) => t.status === 'DONE').length,
      all: allTasks.length,
    };
  }, [allTasks, todayIso]);

  const filteredTasks = useMemo(() => {
    switch (tab) {
      case 'today':
        return allTasks.filter(
          (t) => t.status !== 'DONE' && t.status !== 'ARCHIVED' && t.plannedDate === todayIso,
        );
      case 'upcoming':
        return allTasks.filter(
          (t) =>
            t.status !== 'DONE' &&
            t.status !== 'ARCHIVED' &&
            t.plannedDate &&
            t.plannedDate > todayIso,
        );
      case 'backlog':
        return allTasks.filter(
          (t) => t.status !== 'DONE' && t.status !== 'ARCHIVED' && !t.plannedDate,
        );
      case 'done':
        return allTasks.filter((t) => t.status === 'DONE');
      case 'all':
        return allTasks;
    }
  }, [allTasks, tab, todayIso]);

  const createMutation = useMutation({
    networkMode: 'always',
    mutationFn: async () => {
      const plannedDate =
        scheduleMode === 'today'
          ? todayIso
          : scheduleMode === 'tomorrow'
            ? tomorrowIso
            : scheduleMode === 'custom'
              ? customDate || undefined
              : undefined;
      const idempotencyKey = crypto.randomUUID();
      const mins = Number(estimatedMinutes);
      const payload = {
        title: title.trim(),
        userSkillId: userSkillId || undefined,
        priority,
        status: 'TODO' as const,
        plannedDate,
        estimatedMinutes: mins > 0 ? Math.min(720, Math.round(mins)) : undefined,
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
      setTitle('');
      setFormError('');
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

  const editMutation = useMutation({
    networkMode: 'always',
    mutationFn: () => {
      if (!editing) throw new Error('No task selected');
      const mins = Number(editMinutes);
      const payload = {
        title: editTitle.trim(),
        description: editDescription.trim() || null,
        userSkillId: editSkillId || null,
        priority: editPriority,
        plannedDate: editDate || null,
        estimatedMinutes: mins > 0 ? Math.min(720, Math.round(mins)) : null,
      };
      return submitOffline(
        {
          clientMutationId: crypto.randomUUID(),
          operation: 'TASK_UPDATE',
          entityId: editing.id,
          expectedVersion: editing.version,
          clientTimestamp: new Date().toISOString(),
          payload,
        },
        () => client.updateTask(editing.id, payload),
      );
    },
    onSuccess: async (res) => {
      setEditing(null);
      if (res.status !== 'queued') {
        await queryClient.invalidateQueries({ queryKey: ['tasks'] });
      }
    },
  });

  const deleteMutation = useMutation({
    networkMode: 'always',
    mutationFn: (task: PracticeTaskResponse) =>
      submitOffline(
        {
          clientMutationId: crypto.randomUUID(),
          operation: 'TASK_DELETE',
          entityId: task.id,
          clientTimestamp: new Date().toISOString(),
          payload: {},
        },
        () => client.deleteTask(task.id),
      ),
    onSuccess: async (res) => {
      if (res.status !== 'queued') {
        await queryClient.invalidateQueries({ queryKey: ['tasks'] });
      }
    },
  });

  const openEdit = (t: PracticeTaskResponse) => {
    setEditing(t);
    setEditTitle(t.title);
    setEditDescription(t.description ?? '');
    setEditSkillId(t.userSkillId ?? '');
    setEditPriority(t.priority);
    setEditMinutes(t.estimatedMinutes ? String(t.estimatedMinutes) : '');
    setEditDate(t.plannedDate ?? '');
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

  const plannedTotalMinutes = filteredTasks
    .filter((t) => t.status !== 'DONE')
    .reduce((acc, t) => acc + (t.estimatedMinutes ?? 0), 0);

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-[22px] font-bold tracking-tight text-[#161B22]">
              Work Planner &amp; Tasks
            </h1>
            <p className="mt-1 text-[13px] text-[#57606A]">
              Plan focused work, link tasks to your 10K skills, and launch directly into the timer.
            </p>
          </div>
          {plannedTotalMinutes > 0 ? (
            <div className="inline-flex items-center gap-2 rounded-lg border border-[#C8E6CE] bg-[#EAF5ED] px-3 py-1.5 text-[12px] font-medium text-[#2D6A43] tabular-nums">
              <Clock className="h-3.5 w-3.5" />
              {plannedTotalMinutes >= 60
                ? `${Math.floor(plannedTotalMinutes / 60)}h ${plannedTotalMinutes % 60}m planned`
                : `${plannedTotalMinutes}m planned`}
            </div>
          ) : null}
        </div>

        {/* Quick Add Card */}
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
                  placeholder="What do you want to finish? (e.g. Implement auth refresh rotation)"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  aria-label="Task title"
                />
              </div>
              <Button type="submit" loading={createMutation.isPending}>
                <Plus className="h-4 w-4" />
                Add Task
              </Button>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
              <Select
                label="Skill"
                value={userSkillId}
                onChange={(e) => setUserSkillId(e.target.value)}
              >
                <option value="">No skill linked</option>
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
                <option value="LOW">Low</option>
                <option value="MEDIUM">Medium</option>
                <option value="HIGH">High</option>
                <option value="URGENT">Urgent</option>
              </Select>

              <div className="space-y-1.5">
                <label className="block text-[12px] font-medium text-[#161B22]">
                  Estimate (min)
                </label>
                <div className="flex items-center gap-1.5">
                  {DURATION_PRESETS.map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setEstimatedMinutes(String(m))}
                      className={`h-9 rounded-lg border px-2.5 text-[12px] font-medium tabular-nums cursor-pointer transition-colors ${
                        estimatedMinutes === String(m)
                          ? 'border-[#4F9A66] bg-[#EAF5ED] text-[#2D6A43]'
                          : 'border-[#E5E8EB] bg-white text-[#57606A] hover:bg-[#F7F8FA]'
                      }`}
                    >
                      {m}m
                    </button>
                  ))}
                  <input
                    type="number"
                    min={1}
                    max={720}
                    value={estimatedMinutes}
                    onChange={(e) => setEstimatedMinutes(e.target.value)}
                    aria-label="Custom estimated minutes"
                    className="h-9 w-16 rounded-lg border border-[#E5E8EB] bg-white px-2 text-[12px] text-[#161B22] tabular-nums focus:border-[#4F9A66] focus:outline-none"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-[12px] font-medium text-[#161B22]">Schedule</label>
                <div className="flex items-center gap-1.5">
                  <select
                    value={scheduleMode}
                    onChange={(e) =>
                      setScheduleMode(
                        e.target.value as 'today' | 'tomorrow' | 'backlog' | 'custom',
                      )
                    }
                    className="h-9 flex-1 rounded-lg border border-[#E5E8EB] bg-white px-2.5 text-[13px] text-[#161B22] focus:border-[#4F9A66] focus:outline-none"
                  >
                    <option value="today">Today</option>
                    <option value="tomorrow">Tomorrow</option>
                    <option value="backlog">Backlog</option>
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

            {!isOnline ? (
              <p className="rounded-lg bg-[#FFF8E6] px-3 py-2 text-[12px] text-[#8A5A00]" role="status">
                You are offline. New tasks and updates will sync automatically when you reconnect.
              </p>
            ) : null}
            {formError ? (
              <p className="text-[12px] text-[#DC2626]" role="alert">
                {formError}
              </p>
            ) : null}
          </form>
        </Card>

        {/* Filter Pills */}
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              ['today', 'Today', counts.today],
              ['upcoming', 'Upcoming', counts.upcoming],
              ['backlog', 'Backlog', counts.backlog],
              ['done', 'Completed', counts.done],
              ['all', 'All', counts.all],
            ] as const
          ).map(([key, label, count]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-[12px] font-medium cursor-pointer transition-colors ${
                tab === key
                  ? 'border-[#4F9A66] bg-[#EAF5ED] text-[#2D6A43]'
                  : 'border-[#E5E8EB] bg-white text-[#57606A] hover:bg-[#F7F8FA]'
              }`}
            >
              {label}
              <span className="rounded-full bg-black/5 px-1.5 py-0.2 text-[11px] tabular-nums">
                {count}
              </span>
            </button>
          ))}
        </div>

        {/* Task List */}
        <Card>
          {tasksQuery.isLoading ? (
            <SkeletonRows count={4} />
          ) : tasksQuery.isError ? (
            <ErrorState message="Could not load tasks." onRetry={() => tasksQuery.refetch()} />
          ) : filteredTasks.length === 0 ? (
            <EmptyState
              icon={<CheckSquare className="h-5 w-5" />}
              title={`No tasks in ${tab}`}
              description="Add a task above to plan deliberate practice blocks and track daily execution."
            />
          ) : (
            <div className="divide-y divide-[#EEF1F4]">
              {filteredTasks.map((task) => {
                const isDone = task.status === 'DONE';
                const pMeta = PRIORITY_BADGE[task.priority];
                const skillLabel =
                  task.userSkill?.customName ?? task.userSkill?.skill.name ?? null;

                return (
                  <div
                    key={task.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-3"
                  >
                    <div className="flex min-w-0 flex-1 items-start gap-3">
                      <button
                        type="button"
                        aria-label={isDone ? `Mark ${task.title} incomplete` : `Complete ${task.title}`}
                        onClick={() => toggleMutation.mutate(task)}
                        className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-colors cursor-pointer ${
                          isDone
                            ? 'border-[#4F9A66] bg-[#4F9A66] text-white'
                            : 'border-[#D0D7DE] bg-white hover:border-[#4F9A66]'
                        }`}
                      >
                        {isDone ? <Check className="h-3 w-3 stroke-[3]" /> : null}
                      </button>

                      <div className="min-w-0 flex-1">
                        <p
                          className={`text-[13px] font-medium ${
                            isDone ? 'text-[#8B949E] line-through' : 'text-[#161B22]'
                          }`}
                        >
                          {task.title}
                        </p>
                        {task.description ? (
                          <p className="mt-0.5 truncate text-[12px] text-[#57606A]">
                            {task.description}
                          </p>
                        ) : null}
                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                          <Badge tone={pMeta.tone}>{pMeta.label}</Badge>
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
                            <span className="inline-flex items-center gap-1 text-[11px] text-[#57606A] tabular-nums">
                              <Calendar className="h-3 w-3" />
                              {task.plannedDate === todayIso ? 'Today' : task.plannedDate}
                            </span>
                          ) : null}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {!isDone ? (
                        <>
                          <Link href={focusHref(task, true)} title="Start with the 2-Minute Rule">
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
              })}
            </div>
          )}
        </Card>
      </div>

      {/* Edit Modal */}
      <Modal
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title="Edit Task"
        subtitle="Update schedule, estimate, or skill link."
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
              <option value="">No skill linked</option>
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
              <option value="LOW">Low</option>
              <option value="MEDIUM">Medium</option>
              <option value="HIGH">High</option>
              <option value="URGENT">Urgent</option>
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
