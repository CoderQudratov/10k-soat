import { z } from 'zod';
import { FocusModeSchema } from './enums.js';
import { ianaTimezoneSchema } from './common.js';

export const updateProfileSchema = z
  .object({
    displayName: z.string().trim().min(1).max(120),
    username: z
      .string()
      .trim()
      .min(3)
      .max(40)
      .regex(/^[a-zA-Z0-9_.-]+$/, 'Username may contain letters, numbers, _, ., -'),
    bio: z.string().trim().max(500),
    avatarUrl: z.url().max(500),
    timezone: ianaTimezoneSchema,
    locale: z.string().trim().min(2).max(20),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'At least one field is required');
export type UpdateProfileDto = z.infer<typeof updateProfileSchema>;

export const updateSettingsSchema = z
  .object({
    defaultFocusMode: FocusModeSchema,
    pomodoroWorkMinutes: z.number().int().min(5).max(180),
    pomodoroBreakMinutes: z.number().int().min(1).max(60),
    deepWorkMinutes: z.number().int().min(15).max(240),
    dailyTargetMinutes: z.number().int().min(5).max(1440),
    weekStartsOn: z.number().int().min(0).max(6),
    notificationsEnabled: z.boolean(),
    pushNotificationsEnabled: z.boolean(),
    emailDigestEnabled: z.boolean(),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'At least one field is required');
export type UpdateSettingsDto = z.infer<typeof updateSettingsSchema>;

export const updateUserSchema = z
  .object({
    defaultTimezone: ianaTimezoneSchema,
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'At least one field is required');
export type UpdateUserDto = z.infer<typeof updateUserSchema>;
