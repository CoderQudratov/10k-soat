import React, { useMemo, useState } from 'react';
import { isNetworkError, type PracticeTaskResponse } from '@10k-soat/api-client';
import type { TaskPriority } from '@10k-soat/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Circle, Plus, Trash2, Zap } from 'lucide-react';
import { createOfflineQueryFn, generateUuid, getDesktopBridge } from '../lib/desktop-runtime.js';
import { useRouter } from '../lib/router.js';
import { useDesktopApp } from '../providers/desktop-providers.js';
import { Badge, Button, Card, EmptyState, Input, LoadingState, Select } from '../components/ui/index.js';

export function PlannerPage() {
  const { client, queue, hasToken, refreshPendingCount, refreshDbStats } = useDesktopApp();
  const { navigate } = useRouter();
  const queryClient = useQueryClient();

  const [filter, setFilter] = useState<'ACTIVE' | 'ALL' | 'DONE'>('ACTIVE');
  const [title, setTitle] = useState('');
  const [userSkillId, setUserSkillId] = useState('');
  const [priority, setPriority] = useState<TaskPriority>('MEDIUM');
  const [plannedDate, setPlannedDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [estimatedMinutes, setEstimatedMinutes] = useState('25');
  const [feedback, setFeedback] = useState<string | null>(null);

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

  const tasks = tasksQuery.data?.data ?? [];
  const skills = skillsQuery.data?.data ?? [];

  const persistLocalTasks = async (next: PracticeTaskResponse[]) => {
    const wrapped = { success: true, data: next };
    queryClient.setQueryData(['tasks', 'all'], wrapped);
    await getDesktopBridge().cacheSet('tasks', 'all', wrapped);
  };

  const createMutation = useMutation({
    mutationFn: async () => {
      const cleanTitle = title.trim();
      if (!cleanTitle) throw new Error('Enter a task title');
      const idempotencyKey = generateUuid();
      const dto = {
        title: cleanTitle,
        userSkillId: userSkillId || undefined,
        priority,
        plannedDate: plannedDate || undefined,
        estimatedMinutes: Number(estimatedMinutes) || undefined,
        idempotencyKey,
        status: 'TODO' as const,
        sortOrder: tasks.length,
      };

      const enqueueOffline = async () => {
        await queue.enqueue({
          clientMutationId: idempotencyKey,
          operation: 'TASK_CREATE',
          clientTimestamp: new Date().toISOString(),
          payload: dto,
        });
        const localSkill = skills.find((s) => s.id === userSkillId);
        const optimistic: PracticeTaskResponse = {
          id: `local-${idempotencyKey}`,
          userId: 'local',
          userSkillId: userSkillId || null,
          title: cleanTitle,
          description: null,
          status: 'TODO',
          priority,
          plannedDate: plannedDate || null,
          estimatedMinutes: Number(estimatedMinutes) || null,
          completedAt: null,
          sortOrder: tasks.length,
          version: 1,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          userSkill: localSkill
            ? {
                id: localSkill.id,
                customName: localSkill.customName,
                colorHex: localSkill.colorHex,
                skill: {
                  id: localSkill.skill.id,
                  name: localSkill.skill.name,
                  slug: localSkill.skill.slug,
                },
              }
            : null,
        };
        await persistLocalTasks([optimistic, ...tasks]);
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
      setTitle('');
      if (res.queued) {
        setFeedback('Queued offline in SQLite — will sync when online.');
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
      const updatedList: PracticeTaskResponse[] = tasks.map((t) =>
        t.id === task.id ? { ...t, status: nextStatus } : t,
      );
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
        await persistLocalTasks(updatedList);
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

  const deleteMutation = useMutation({
    mutationFn: async (task: PracticeTaskResponse) => {
      const nextList = tasks.filter((t) => t.id !== task.id);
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
        await persistLocalTasks(nextList);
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

  const filtered = useMemo(() => {
    if (filter === 'ACTIVE') return tasks.filter((t) => t.status !== 'DONE');
    if (filter === 'DONE') return tasks.filter((t) => t.status === 'DONE');
    return tasks;
  }, [tasks, filter]);

  const priorityVariant = (p: TaskPriority) =>
    p === 'URGENT' ? 'red' : p === 'HIGH' ? 'amber' : p === 'LOW' ? 'neutral' : 'blue';

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-[24px] font-bold tracking-tight text-[#161B22]">Work Planner</h1>
        <p className="mt-1 text-[13px] text-[#57606A]">
          Plan deliberate practice tasks offline or online — synced through local SQLite.
        </p>
      </div>

      {/* Quick Add Form */}
      <Card>
        <form
          className="grid grid-cols-1 gap-3 md:grid-cols-12 items-end"
          onSubmit={(e) => {
            e.preventDefault();
            createMutation.mutate();
          }}
        >
          <div className="md:col-span-4">
            <Input
              label="Task title"
              placeholder="e.g. Implement JWT refresh test cases"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </div>
          <div className="md:col-span-2">
            <Select label="Skill" value={userSkillId} onChange={(e) => setUserSkillId(e.target.value)}>
              <option value="">General</option>
              {skills.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.displayName}
                </option>
              ))}
            </Select>
          </div>
          <div className="md:col-span-2">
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
          </div>
          <div className="md:col-span-2">
            <Input
              label="Date"
              type="date"
              value={plannedDate}
              onChange={(e) => setPlannedDate(e.target.value)}
            />
          </div>
          <div className="md:col-span-1">
            <Input
              label="Min"
              type="number"
              min={1}
              max={720}
              value={estimatedMinutes}
              onChange={(e) => setEstimatedMinutes(e.target.value)}
            />
          </div>
          <div className="md:col-span-1">
            <Button type="submit" loading={createMutation.isPending} className="w-full h-10">
              <Plus className="h-4 w-4" />
            </Button>
          </div>
        </form>
        {feedback ? (
          <p className="mt-2.5 text-[12px] text-[#7A5200]">{feedback}</p>
        ) : null}
      </Card>

      {/* Filter Pills */}
      <div className="flex items-center gap-2">
        {(['ACTIVE', 'ALL', 'DONE'] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setFilter(tab)}
            className={`rounded-full border px-3.5 py-1.5 text-[12px] font-medium transition-colors cursor-pointer ${
              filter === tab
                ? 'border-[#4F9A66] bg-[#EAF5ED] text-[#2D6A43]'
                : 'border-[#E5E8EB] bg-white text-[#57606A] hover:bg-[#F7F8FA]'
            }`}
          >
            {tab === 'ACTIVE' ? 'Active' : tab === 'DONE' ? 'Completed' : 'All Tasks'}
          </button>
        ))}
      </div>

      {/* Task List */}
      <Card padding="none">
        {tasksQuery.isLoading && tasks.length === 0 ? (
          <LoadingState label="Loading tasks..." />
        ) : filtered.length === 0 ? (
          <div className="p-6">
            <EmptyState
              title="No tasks in this view"
              description="Add a focused practice task above — then launch it in 2 minutes."
            />
          </div>
        ) : (
          <div className="divide-y divide-[#EEF1F4]">
            {filtered.map((task) => (
              <div key={task.id} className="flex items-center justify-between gap-4 px-5 py-3.5">
                <div className="flex items-start gap-3 min-w-0">
                  <button
                    type="button"
                    onClick={() => toggleMutation.mutate(task)}
                    className="mt-0.5 text-[#8B949E] hover:text-[#4F9A66] cursor-pointer"
                  >
                    {task.status === 'DONE' ? (
                      <CheckCircle2 className="h-5 w-5 text-[#4F9A66]" />
                    ) : (
                      <Circle className="h-5 w-5" />
                    )}
                  </button>
                  <div className="min-w-0">
                    <p
                      className={`text-[13px] font-semibold ${
                        task.status === 'DONE' ? 'line-through text-[#8B949E]' : 'text-[#161B22]'
                      }`}
                    >
                      {task.title}
                    </p>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-[#57606A]">
                      <Badge variant={priorityVariant(task.priority)}>{task.priority}</Badge>
                      {task.userSkill ? (
                        <Badge variant="green">
                          {task.userSkill.customName ?? task.userSkill.skill.name}
                        </Badge>
                      ) : null}
                      {task.plannedDate ? <span>{task.plannedDate}</span> : null}
                      {task.estimatedMinutes ? <span>· {task.estimatedMinutes}m</span> : null}
                      {task.id.startsWith('local-') ? (
                        <Badge variant="amber">Queued Offline</Badge>
                      ) : null}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {task.status !== 'DONE' ? (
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
                        Focus
                      </Button>
                    </>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => deleteMutation.mutate(task)}
                    aria-label="Delete task"
                    className="rounded-lg p-1.5 text-[#8B949E] hover:bg-[#FFEBE9] hover:text-[#CF222E] cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
