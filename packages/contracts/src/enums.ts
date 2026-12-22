import { z } from 'zod';

export const UserRoleSchema = z.enum(['USER', 'ADMIN']);
export type UserRole = z.infer<typeof UserRoleSchema>;

export const UserStatusSchema = z.enum(['ACTIVE', 'SUSPENDED', 'DELETED']);
export type UserStatus = z.infer<typeof UserStatusSchema>;

export const DevicePlatformSchema = z.enum(['WEB', 'IOS', 'ANDROID']);
export type DevicePlatform = z.infer<typeof DevicePlatformSchema>;

export const UserSkillStatusSchema = z.enum(['ACTIVE', 'PAUSED', 'ARCHIVED', 'COMPLETED']);
export type UserSkillStatus = z.infer<typeof UserSkillStatusSchema>;

export const FocusModeSchema = z.enum([
  'POMODORO',
  'DEEP_WORK',
  'FLOWTIME',
  'STOPWATCH',
  'CUSTOM',
]);
export type FocusMode = z.infer<typeof FocusModeSchema>;

export const FocusSessionStatusSchema = z.enum([
  'ACTIVE',
  'PAUSED',
  'COMPLETED',
  'ABANDONED',
  'DISCARDED',
]);
export type FocusSessionStatus = z.infer<typeof FocusSessionStatusSchema>;

export const FocusSessionSourceSchema = z.enum(['TIMER', 'MANUAL', 'OFFLINE_SYNC']);
export type FocusSessionSource = z.infer<typeof FocusSessionSourceSchema>;

export const FocusEventTypeSchema = z.enum([
  'STARTED',
  'PAUSED',
  'RESUMED',
  'BREAK_STARTED',
  'BREAK_ENDED',
  'DEVICE_SWITCHED',
  'COMPLETED',
  'ABANDONED',
  'DISCARDED',
]);
export type FocusEventType = z.infer<typeof FocusEventTypeSchema>;

export const GoalTypeSchema = z.enum(['DAILY', 'WEEKLY', 'MONTHLY', 'TOTAL_HOURS']);
export type GoalType = z.infer<typeof GoalTypeSchema>;

export const GoalStatusSchema = z.enum(['ACTIVE', 'COMPLETED', 'PAUSED', 'ARCHIVED']);
export type GoalStatus = z.infer<typeof GoalStatusSchema>;

export const AchievementCategorySchema = z.enum([
  'HOURS',
  'STREAK',
  'SESSIONS',
  'SKILLS',
  'JOURNAL',
  'MILESTONE',
]);
export type AchievementCategory = z.infer<typeof AchievementCategorySchema>;

export const NotificationTypeSchema = z.enum([
  'ACHIEVEMENT_UNLOCKED',
  'MILESTONE_REACHED',
  'STREAK_AT_RISK',
  'GOAL_COMPLETED',
  'SYSTEM',
]);
export type NotificationType = z.infer<typeof NotificationTypeSchema>;

export const NotificationChannelSchema = z.enum(['IN_APP', 'PUSH', 'EMAIL']);
export type NotificationChannel = z.infer<typeof NotificationChannelSchema>;

export const NotificationStatusSchema = z.enum(['PENDING', 'SENT', 'READ', 'FAILED']);
export type NotificationStatus = z.infer<typeof NotificationStatusSchema>;

export const TaskStatusSchema = z.enum(['TODO', 'IN_PROGRESS', 'DONE', 'ARCHIVED']);
export type TaskStatus = z.infer<typeof TaskStatusSchema>;

export const TaskPrioritySchema = z.enum(['LOW', 'MEDIUM', 'HIGH', 'URGENT']);
export type TaskPriority = z.infer<typeof TaskPrioritySchema>;

export const SyncOperationSchema = z.enum([
  'MANUAL_SESSION_CREATE',
  'JOURNAL_CREATE',
  'JOURNAL_UPDATE',
  'JOURNAL_DELETE',
  'USER_SKILL_UPDATE',
  'SETTINGS_UPDATE',
  'TASK_CREATE',
  'TASK_UPDATE',
  'TASK_DELETE',
]);
export type SyncOperation = z.infer<typeof SyncOperationSchema>;

export const SyncMutationStatusSchema = z.enum([
  'APPLIED',
  'DUPLICATE',
  'CONFLICT',
  'REJECTED',
]);
export type SyncMutationStatus = z.infer<typeof SyncMutationStatusSchema>;
