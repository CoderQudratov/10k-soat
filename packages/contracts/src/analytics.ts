import { z } from 'zod';
import { cursorPaginationQuerySchema, dateStringSchema } from './common.js';

export const analyticsTrendsQuerySchema = z.object({
  days: z.coerce.number().int().min(7).max(365).default(30),
  userSkillId: z.uuid().optional(),
});
export type AnalyticsTrendsQuery = z.infer<typeof analyticsTrendsQuerySchema>;

export const calendarHeatmapQuerySchema = z.object({
  from: dateStringSchema.optional(),
  to: dateStringSchema.optional(),
  userSkillId: z.uuid().optional(),
});
export type CalendarHeatmapQuery = z.infer<typeof calendarHeatmapQuerySchema>;

export const listNotificationsQuerySchema = cursorPaginationQuerySchema.extend({
  unreadOnly: z.stringbool().optional(),
});
export type ListNotificationsQuery = z.infer<typeof listNotificationsQuerySchema>;
