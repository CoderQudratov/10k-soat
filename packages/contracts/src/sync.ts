import { z } from 'zod';
import { SyncMutationStatusSchema, SyncOperationSchema } from './enums.js';
import { isoDatetimeSchema } from './common.js';

export const syncMutationItemSchema = z.object({
  clientMutationId: z.string().trim().min(4).max(128),
  operation: SyncOperationSchema,
  entityId: z.string().trim().max(128).optional(),
  clientTimestamp: isoDatetimeSchema,
  expectedVersion: z.number().int().min(1).optional(),
  payload: z.record(z.string(), z.unknown()),
});
export type SyncMutationItem = z.infer<typeof syncMutationItemSchema>;

export const syncPushSchema = z.object({
  deviceId: z.uuid(),
  mutations: z.array(syncMutationItemSchema).min(1).max(100),
});
export type SyncPushDto = z.infer<typeof syncPushSchema>;

export const syncPullQuerySchema = z.object({
  deviceId: z.uuid().optional(),
  cursor: isoDatetimeSchema.optional(),
});
export type SyncPullQuery = z.infer<typeof syncPullQuerySchema>;

export const syncMutationReceiptSchema = z.object({
  clientMutationId: z.string(),
  status: SyncMutationStatusSchema,
  serverEntityId: z.string().optional(),
  reason: z.string().optional(),
  serverVersion: z.number().int().optional(),
});
export type SyncMutationReceipt = z.infer<typeof syncMutationReceiptSchema>;
