import { randomUUID } from 'node:crypto';
import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { Request, Response } from 'express';
import { formatUtcIso } from '../validation/date.validator';

export interface SanitizedErrorResponse {
  statusCode: number;
  error: string;
  message: string | string[];
  requestId: string;
  timestamp: string;
}

const HTTP_STATUS_LABELS: Record<number, string> = {
  [HttpStatus.BAD_REQUEST]: 'Bad Request',
  [HttpStatus.UNAUTHORIZED]: 'Unauthorized',
  [HttpStatus.FORBIDDEN]: 'Forbidden',
  [HttpStatus.NOT_FOUND]: 'Not Found',
  [HttpStatus.CONFLICT]: 'Conflict',
  [HttpStatus.UNPROCESSABLE_ENTITY]: 'Unprocessable Entity',
  [HttpStatus.TOO_MANY_REQUESTS]: 'Too Many Requests',
  [HttpStatus.INTERNAL_SERVER_ERROR]: 'Internal Server Error',
};

function resolveRequestId(request: Request): string {
  const headerValue = request.headers?.['x-request-id'];
  if (typeof headerValue === 'string') {
    const trimmed = headerValue.trim();
    if (trimmed.length > 0 && trimmed.length <= 128) {
      return trimmed;
    }
  }

  return randomUUID();
}

function resolveStatusLabel(statusCode: number): string {
  return HTTP_STATUS_LABELS[statusCode] ?? 'Error';
}

function extractHttpExceptionBody(
  exception: HttpException,
  statusCode: number,
): { error: string; message: string | string[] } {
  const rawResponse = exception.getResponse();

  if (typeof rawResponse === 'string') {
    return {
      error: resolveStatusLabel(statusCode),
      message: rawResponse,
    };
  }

  if (typeof rawResponse === 'object' && rawResponse !== null) {
    const record = rawResponse as Record<string, unknown>;
    const error =
      typeof record.error === 'string'
        ? record.error
        : resolveStatusLabel(statusCode);

    const rawMessage = record.message;
    if (
      typeof rawMessage === 'string' ||
      (Array.isArray(rawMessage) &&
        rawMessage.every((item) => typeof item === 'string'))
    ) {
      return { error, message: rawMessage };
    }

    return { error, message: exception.message };
  }

  return {
    error: resolveStatusLabel(statusCode),
    message: exception.message,
  };
}

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const request = ctx.getRequest<Request>();
    const response = ctx.getResponse<Response>();

    const requestId = resolveRequestId(request);
    const timestamp = formatUtcIso(new Date());

    response.setHeader('X-Request-Id', requestId);

    const payload = this.buildErrorPayload(
      exception,
      request,
      requestId,
      timestamp,
    );

    response.status(payload.statusCode).json(payload);
  }

  private buildErrorPayload(
    exception: unknown,
    request: Request,
    requestId: string,
    timestamp: string,
  ): SanitizedErrorResponse {
    if (exception instanceof HttpException) {
      const statusCode = exception.getStatus();
      if (statusCode === HttpStatus.INTERNAL_SERVER_ERROR) {
        this.logUnexpectedError(exception, request, requestId);
        return {
          statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
          error: 'Internal Server Error',
          message: 'An unexpected error occurred',
          requestId,
          timestamp,
        };
      }

      const { error, message } = extractHttpExceptionBody(
        exception,
        statusCode,
      );
      return {
        statusCode,
        error,
        message,
        requestId,
        timestamp,
      };
    }

    if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      if (exception.code === 'P2002') {
        return {
          statusCode: HttpStatus.CONFLICT,
          error: 'Conflict',
          message: 'A record with this unique value already exists',
          requestId,
          timestamp,
        };
      }

      if (exception.code === 'P2025') {
        return {
          statusCode: HttpStatus.NOT_FOUND,
          error: 'Not Found',
          message: 'Resource not found',
          requestId,
          timestamp,
        };
      }
    }

    this.logUnexpectedError(exception, request, requestId);

    return {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      error: 'Internal Server Error',
      message: 'An unexpected error occurred',
      requestId,
      timestamp,
    };
  }

  private logUnexpectedError(
    exception: unknown,
    request: Request,
    requestId: string,
  ): void {
    const method = request.method ?? 'UNKNOWN';
    const url = request.url ?? 'UNKNOWN';

    if (exception instanceof Error) {
      this.logger.error(
        `[${requestId}] ${method} ${url} failed: ${exception.message}`,
        exception.stack,
      );
      return;
    }

    this.logger.error(
      `[${requestId}] ${method} ${url} failed with non-Error exception: ${String(exception)}`,
    );
  }
}
