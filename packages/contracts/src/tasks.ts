import { z } from 'zod';
import { dateStringSchema } from './common.js';
import { TaskPrioritySchema, TaskStatusSchema } from './enums.js';

export const createTaskSchema = z.object({
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(4000).optional(),
  userSkillId: z.uuid().optional(),
  status: TaskStatusSchema.default('TODO'),
  priority: TaskPrioritySchema.default('MEDIUM'),
  plannedDate: dateStringSchema.optional(),
  estimatedMinutes: z.number().int().min(1).max(720).optional(),
  sortOrder: z.number().int().min(0).max(100000).default(0),
  idempotencyKey: z.string().trim().min(4).max(128).optional(),
});
export type CreateTaskDto = z.infer<typeof createTaskSchema>;

export const updateTaskSchema = z
  .object({
    title: z.string().trim().min(1).max(200),
    description: z.string().trim().max(4000).nullable(),
    userSkillId: z.uuid().nullable(),
    status: TaskStatusSchema,
    priority: TaskPrioritySchema,
    plannedDate: dateStringSchema.nullable(),
    estimatedMinutes: z.number().int().min(1).max(720).nullable(),
    sortOrder: z.number().int().min(0).max(100000),
  })
  .partial();
export type UpdateTaskDto = z.infer<typeof updateTaskSchema>;

export const listTasksQuerySchema = z.object({
  status: TaskStatusSchema.optional(),
  priority: TaskPrioritySchema.optional(),
  userSkillId: z.uuid().optional(),
  plannedDate: dateStringSchema.optional(),
  from: dateStringSchema.optional(),
  to: dateStringSchema.optional(),
  includeCompleted: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});
export type ListTasksQuery = z.infer<typeof listTasksQuerySchema>;
