import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { describeError } from '../errors/describe-error';
import { RetryAfterException } from '../errors/retry-after.exception';

export type ErrorEnvelope = {
  success: false;
  error: string;
  fieldErrors?: Record<string, string[]>;
};

const GENERIC_ERROR = 'Something went wrong';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFieldErrors(value: unknown): value is Record<string, string[]> {
  return (
    isRecord(value) &&
    Object.values(value).every(
      (v) => Array.isArray(v) && v.every((m) => typeof m === 'string'),
    )
  );
}

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger('http');

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const response = http.getResponse<Response>();
    const request = http.getRequest<Request>();

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const body = exception.getResponse();
      const envelope: ErrorEnvelope = {
        success: false,
        error: exception.message,
      };
      if (typeof body === 'string') {
        envelope.error = body;
      } else if (isRecord(body)) {
        const message = body.message;
        if (typeof message === 'string') envelope.error = message;
        else if (Array.isArray(message) && typeof message[0] === 'string') {
          envelope.error = message[0];
        }
        if (
          (status === (HttpStatus.BAD_REQUEST as number) ||
            status === (HttpStatus.CONFLICT as number)) &&
          isFieldErrors(body.fieldErrors)
        ) {
          envelope.fieldErrors = body.fieldErrors;
        }
      }
      if (exception instanceof RetryAfterException) {
        response.setHeader('Retry-After', String(exception.retryAfterSeconds));
      }
      response.status(status).json(envelope);
      return;
    }

    this.logger.error(
      `[http] ${request.method} ${request.path} unhandled error: ${describeError(
        exception,
      )}`,
    );
    const envelope: ErrorEnvelope = { success: false, error: GENERIC_ERROR };
    response.status(HttpStatus.INTERNAL_SERVER_ERROR).json(envelope);
  }
}
