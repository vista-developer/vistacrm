import { HttpException, HttpStatus } from '@nestjs/common';

/** 429 that tells the client how long to wait; the filter sets `Retry-After`. */
export class RetryAfterException extends HttpException {
  constructor(
    message: string,
    readonly retryAfterSeconds: number,
  ) {
    super(message, HttpStatus.TOO_MANY_REQUESTS);
  }
}
