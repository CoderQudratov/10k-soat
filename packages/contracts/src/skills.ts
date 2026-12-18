import { z } from 'zod';
import { GoalStatusSchema, GoalTypeSchema, UserSkillStatusSchema } from './enums.js';

export const skillCatalogQuerySchema = z.object({
  categoryId: z.uuid().optional(),
  q: z.string().trim().max(100).optional(),
});
export type SkillCatalogQuery = z.infer<typeof skillCatalogQuerySchema>;

export const createUserSkillSchema = z
  .object({
    skillId: z.uuid().optional(),
    customName: z.string().trim().min(1).max(120).optional(),
    description: z.string().trim().max(500).optional(),
    targetHours: z.number().int().min(1).max(100000).default(10000),
    colorHex: z
      .string()
      .regex(/^#[0-9A-Fa-f]{6}$/)
      .optional(),
  })
  .refine((v) => Boolean(v.skillId || v.customName), {
    message: 'Either skillId or customName must be provided',
  });
export type CreateUserSkillDto = z.infer<typeof createUserSkillSchema>;

export const updateUserSkillSchema = z
  .object({
    customName: z.string().trim().min(1).max(120),
    description: z.string().trim().max(500),
    targetHours: z.number().int().min(1).max(100000),
    colorHex: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
    status: UserSkillStatusSchema,
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'At least one field is required');
export type UpdateUserSkillDto = z.infer<typeof updateUserSkillSchema>;

export const createGoalSchema = z.object({
  userSkillId: z.uuid().optional(),
  title: z.string().trim().min(1).max(140),
  type: GoalTypeSchema,
  targetMinutes: z.number().int().min(1).max(6000000),
});
export type CreateGoalDto = z.infer<typeof createGoalSchema>;

export const updateGoalSchema = z
  .object({
    title: z.string().trim().min(1).max(140),
    targetMinutes: z.number().int().min(1).max(6000000),
    status: GoalStatusSchema,
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'At least one field is required');
export type UpdateGoalDto = z.infer<typeof updateGoalSchema>;
