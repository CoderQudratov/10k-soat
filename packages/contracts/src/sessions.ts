import { z } from 'zod';
import { FocusModeSchema, FocusSessionStatusSchema } from './enums.js';
import { cursorPaginationQuerySchema, isoDatetimeSchema } from './common.js';

export const startFocusSessionSchema = z.object({
  userSkillId: z.uuid(),
  mode: FocusModeSchema,
  plannedDurationSeconds: z.number().int().min(60).max(57600).optional(),
  deviceId: z.uuid().optional(),
  idempotencyKey: z.string().trim().min(4).max(128),
  startedAt: isoDatetimeSchema.optional(),
  notes: z.string().trim().max(500).optional(),
});
export type StartFocusSessionDto = z.infer<typeof startFocusSessionSchema>;

export const sessionTransitionSchema = z.object({
  deviceId: z.uuid().optional(),
  occurredAt: isoDatetimeSchema.optional(),
  reason: z.string().trim().max(255).optional(),
});
export type SessionTransitionDto = z.infer<typeof sessionTransitionSchema>;

export const completeFocusSessionSchema = z.object({
  deviceId: z.uuid().optional(),
  completedAt: isoDatetimeSchema.optional(),
  notes: z.string().trim().max(2000).optional(),
});
export type CompleteFocusSessionDto = z.infer<typeof completeFocusSessionSchema>;

export const createManualSessionSchema = z
  .object({
    userSkillId: z.uuid(),
    mode: FocusModeSchema.default('CUSTOM'),
    startedAt: isoDatetimeSchema,
    endedAt: isoDatetimeSchema,
    breakSeconds: z.number().int().min(0).max(28800).default(0),
    pausedSeconds: z.number().int().min(0).max(28800).default(0),
    idempotencyKey: z.string().trim().min(4).max(128),
    deviceId: z.uuid().optional(),
    notes: z.string().trim().max(2000).optional(),
  })
  .refine((v) => new Date(v.endedAt).getTime() > new Date(v.startedAt).getTime(), {
    message: 'endedAt must be strictly after startedAt',
  });
export type CreateManualSessionDto = z.infer<typeof createManualSessionSchema>;

export const listFocusSessionsQuerySchema = cursorPaginationQuerySchema.extend({
  userSkillId: z.uuid().optional(),
  status: FocusSessionStatusSchema.optional(),
  mode: FocusModeSchema.optional(),
  from: isoDatetimeSchema.optional(),
  to: isoDatetimeSchema.optional(),
});
export type ListFocusSessionsQuery = z.infer<typeof listFocusSessionsQuerySchema>;
