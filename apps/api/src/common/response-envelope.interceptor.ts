import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import type { Observable } from 'rxjs';
import { map } from 'rxjs/operators';

@Injectable()
export class ResponseEnvelopeInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') {
      return next.handle();
    }

    return next.handle().pipe(
      map((value: unknown) => {
        if (value === undefined) {
          return undefined;
        }
        if (
          value &&
          typeof value === 'object' &&
          'data' in (value as Record<string, unknown>) &&
          !('id' in (value as Record<string, unknown>))
        ) {
          return value;
        }
        return { data: value };
      }),
    );
  }
}
