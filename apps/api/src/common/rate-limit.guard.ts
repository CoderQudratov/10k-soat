import {
  type CanActivate,
  type ExecutionContext,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
} from '@nestjs/common';

export const RATE_LIMIT_OPTIONS = Symbol('RATE_LIMIT_OPTIONS');

export interface RateLimitOptions {
  ttlMs: number;
  limit: number;
}

interface Bucket {
  count: number;
  resetAt: number;
}

/**
 * Lightweight native-ESM fixed-window rate limiter guard.
 * Replaces CJS `@nestjs/throttler` so NestJS 12 runs cleanly under strict ESM loaders
 * (such as Vercel Functions where `require(esm)` is blocked).
 */
@Injectable()
export class RateLimitGuard implements CanActivate {
  private readonly buckets = new Map<string, Bucket>();

  constructor(
    @Inject(RATE_LIMIT_OPTIONS) private readonly options: RateLimitOptions,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const http = context.switchToHttp();
    const req = http.getRequest<{
      ip?: string;
      socket?: { remoteAddress?: string };
    }>();
    const res = http.getResponse<{
      setHeader?: (name: string, value: string) => void;
    }>();

    const key = req?.ip ?? req?.socket?.remoteAddress ?? 'unknown';
    const now = Date.now();
    const { ttlMs, limit } = this.options;

    if (this.buckets.size > 5000) {
      for (const [k, b] of this.buckets) {
        if (b.resetAt <= now) this.buckets.delete(k);
      }
    }

    let bucket = this.buckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      bucket = { count: 0, resetAt: now + ttlMs };
      this.buckets.set(key, bucket);
    }

    bucket.count += 1;
    const remaining = Math.max(0, limit - bucket.count);
    res?.setHeader?.('X-RateLimit-Limit', String(limit));
    res?.setHeader?.('X-RateLimit-Remaining', String(remaining));

    if (bucket.count > limit) {
      throw new HttpException('Too Many Requests', HttpStatus.TOO_MANY_REQUESTS);
    }

    return true;
  }
}
