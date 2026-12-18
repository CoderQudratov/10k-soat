import type { ApiErrorResponse } from '@10k-soat/contracts';
import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Prisma } from '@10k-soat/database';
import type { Request, Response } from 'express';
import { ErrorMonitoringService } from '../integrations/integrations.module.js';

@Catch()
export class HttpErrorFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpErrorFilter.name);

  constructor(private readonly errorMonitoring?: ErrorMonitoringService) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const req = ctx.getRequest<Request & { requestId?: string }>();
    const res = ctx.getResponse<Response>();
    const requestId = req.requestId ?? req.header('x-request-id');
    const timestamp = new Date().toISOString();

    if (exception instanceof HttpException) {
      const statusCode = exception.getStatus();
      const raw = exception.getResponse();
      let message = exception.message;
      let code = HttpStatus[statusCode] ?? 'HTTP_ERROR';
      let details: unknown;

      if (typeof raw === 'string') {
        message = raw;
      } else if (raw && typeof raw === 'object') {
        const obj = raw as Record<string, unknown>;
        if (typeof obj.code === 'string') {
          code = obj.code;
        }
        if (Array.isArray(obj.message)) {
          message = obj.message.join('; ');
          details = obj.message;
        } else if (typeof obj.message === 'string') {
          message = obj.message;
        }
        if (obj.details !== undefined) {
          details = obj.details;
        }
      }

      const body: ApiErrorResponse = {
        error: {
          code,
          message,
          statusCode,
          ...(details !== undefined ? { details } : {}),
          ...(requestId ? { requestId } : {}),
          timestamp,
        },
      };
      res.status(statusCode).json(body);
      return;
    }

    if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      if (exception.code === 'P2002') {
        const body: ApiErrorResponse = {
          error: {
            code: 'UNIQUE_CONSTRAINT_VIOLATION',
            message: 'A conflicting record already exists',
            statusCode: HttpStatus.CONFLICT,
            ...(requestId ? { requestId } : {}),
            timestamp,
          },
        };
        res.status(HttpStatus.CONFLICT).json(body);
        return;
      }
      if (exception.code === 'P2025') {
        const body: ApiErrorResponse = {
          error: {
            code: 'NOT_FOUND',
            message: 'Requested record was not found',
            statusCode: HttpStatus.NOT_FOUND,
            ...(requestId ? { requestId } : {}),
            timestamp,
          },
        };
        res.status(HttpStatus.NOT_FOUND).json(body);
        return;
      }
    }

    this.logger.error({ err: exception, requestId, path: req.url }, 'Unhandled exception');
    this.errorMonitoring?.captureException(exception, { requestId, path: req.url, method: req.method });

    const body: ApiErrorResponse = {
      error: {
        code: 'INTERNAL_SERVER_ERROR',
        message: 'Internal server error',
        statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
        ...(requestId ? { requestId } : {}),
        timestamp,
      },
    };
    res.status(HttpStatus.INTERNAL_SERVER_ERROR).json(body);
  }
}
