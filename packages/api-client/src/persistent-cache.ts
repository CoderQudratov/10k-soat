import type { TaskPriority, TaskStatus } from '@10k-soat/contracts';
import type { PracticeTaskResponse, UserSkillResponse } from './types.js';

export interface KeyValueCacheStorage {
  getItem(key: string): Promise<string | null> | string | null;
  setItem(key: string, value: string): Promise<void> | void;
  removeItem(key: string): Promise<void> | void;
}

export interface CreateOptimisticTaskInput {
  id: string;
  title: string;
  userSkillId?: string | null;
  priority: TaskPriority;
  plannedDate?: string | null;
  estimatedMinutes?: number | null;
  sortOrder?: number;
  skills?: UserSkillResponse[];
}

export function createOptimisticTask(input: CreateOptimisticTaskInput): PracticeTaskResponse {
  const now = new Date().toISOString();
  const matched = input.userSkillId
    ? input.skills?.find((s) => s.id === input.userSkillId)
    : undefined;

  return {
    id: input.id,
    userId: 'local',
    userSkillId: input.userSkillId ?? null,
    title: input.title,
    description: null,
    status: 'TODO',
    priority: input.priority,
    plannedDate: input.plannedDate ?? null,
    estimatedMinutes: input.estimatedMinutes ?? null,
    completedAt: null,
    sortOrder: input.sortOrder ?? 0,
    version: 1,
    createdAt: now,
    updatedAt: now,
    userSkill: matched
      ? {
          id: matched.id,
          customName: matched.customName,
          colorHex: matched.colorHex,
          skill: {
            id: matched.skill.id,
            name: matched.skill.name,
            slug: matched.skill.slug,
          },
        }
      : null,
  };
}

export function applyOptimisticTaskToggle(
  tasks: PracticeTaskResponse[],
  taskId: string,
  nextStatus?: TaskStatus,
): PracticeTaskResponse[] {
  const now = new Date().toISOString();
  return tasks.map((t) => {
    if (t.id !== taskId) return t;
    const resolved: TaskStatus = nextStatus ?? (t.status === 'DONE' ? 'TODO' : 'DONE');
    return {
      ...t,
      status: resolved,
      completedAt: resolved === 'DONE' ? now : null,
      updatedAt: now,
    };
  });
}

export function applyOptimisticTaskPatch(
  tasks: PracticeTaskResponse[],
  taskId: string,
  patch: Partial<
    Pick<
      PracticeTaskResponse,
      'title' | 'description' | 'priority' | 'plannedDate' | 'estimatedMinutes' | 'status' | 'userSkillId'
    >
  >,
): PracticeTaskResponse[] {
  const now = new Date().toISOString();
  return tasks.map((t) => (t.id === taskId ? { ...t, ...patch, updatedAt: now } : t));
}

export function applyOptimisticTaskRemove(
  tasks: PracticeTaskResponse[],
  taskId: string,
): PracticeTaskResponse[] {
  return tasks.filter((t) => t.id !== taskId);
}
