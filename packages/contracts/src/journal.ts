import { z } from 'zod';
import { cursorPaginationQuerySchema, isoDatetimeSchema } from './common.js';

export const createJournalSchema = z.object({
  userSkillId: z.uuid().optional(),
  focusSessionId: z.uuid().optional(),
  title: z.string().trim().min(1).max(200),
  notes: z.string().trim().min(1).max(10000),
  outcomes: z.string().trim().max(5000).optional(),
  moodRating: z.number().int().min(1).max(5).optional(),
  energyRating: z.number().int().min(1).max(5).optional(),
  tags: z.array(z.string().trim().min(1).max(40)).max(15).default([]),
  idempotencyKey: z.string().trim().min(4).max(128).optional(),
});
export type CreateJournalDto = z.infer<typeof createJournalSchema>;

export const updateJournalSchema = z
  .object({
    userSkillId: z.uuid().nullable(),
    title: z.string().trim().min(1).max(200),
    notes: z.string().trim().min(1).max(10000),
    outcomes: z.string().trim().max(5000).nullable(),
    moodRating: z.number().int().min(1).max(5).nullable(),
    energyRating: z.number().int().min(1).max(5).nullable(),
    tags: z.array(z.string().trim().min(1).max(40)).max(15),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'At least one field is required');
export type UpdateJournalDto = z.infer<typeof updateJournalSchema>;

export const listJournalQuerySchema = cursorPaginationQuerySchema.extend({
  userSkillId: z.uuid().optional(),
  focusSessionId: z.uuid().optional(),
  tag: z.string().trim().max(40).optional(),
  from: isoDatetimeSchema.optional(),
  to: isoDatetimeSchema.optional(),
});
export type ListJournalQuery = z.infer<typeof listJournalQuerySchema>;
