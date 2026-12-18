import { z } from 'zod';

export const uuidParamSchema = z.uuid();

export const dateStringSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected YYYY-MM-DD date string');

export const isoDatetimeSchema = z.iso.datetime({ offset: true });

export const ianaTimezoneSchema = z.string().trim().min(1).max(100).refine((tz) => {
  try {
    Intl.DateTimeFormat(undefined, { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}, 'Invalid IANA timezone');

export const cursorPaginationQuerySchema = z.object({
  cursor: z.uuid().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
export type CursorPaginationQuery = z.infer<typeof cursorPaginationQuerySchema>;

export interface ApiMeta {
  nextCursor?: string | null;
  hasMore?: boolean;
  total?: number;
}

export interface ApiSuccessResponse<T> {
  data: T;
  meta?: ApiMeta;
}

export interface ApiErrorPayload {
  code: string;
  message: string;
  statusCode: number;
  details?: unknown;
  requestId?: string;
  timestamp: string;
}

export interface ApiErrorResponse {
  error: ApiErrorPayload;
}
