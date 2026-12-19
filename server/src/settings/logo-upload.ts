import {
  PayloadTooLargeException,
  type CallHandler,
  type ExecutionContext,
  type NestInterceptor,
} from '@nestjs/common';
import { Injectable } from '@nestjs/common';
import { catchError, type Observable, throwError } from 'rxjs';
import { COMPANY_LOGO_MAX_BYTES } from '../common/constants';

export const MSG_LOGO_TOO_LARGE = 'The logo must be 1 MB or smaller';

/**
 * Memory storage, one file in the part named `file`, no other field or part
 * (plan 19, 4.2). Busboy fires its limit when the size equals `fileSize`, so
 * the limit is one byte above the maximum; the service refuses anything over
 * the maximum. Guards run before the interceptor, so nobody without
 * permission makes the server read a file.
 */
export const LOGO_UPLOAD_OPTIONS = {
  limits: {
    fileSize: COMPANY_LOGO_MAX_BYTES + 1,
    files: 1,
    fields: 0,
    parts: 2,
    headerPairs: 20,
  },
  defParamCharset: 'utf8',
};

/**
 * Wraps the file interceptor: the size limit of the upload parser ends as a
 * 413 with the generic "File too large"; the logo page gets its own words.
 */
@Injectable()
export class LogoTooLargeInterceptor implements NestInterceptor {
  intercept(
    _context: ExecutionContext,
    next: CallHandler,
  ): Observable<unknown> {
    return next
      .handle()
      .pipe(
        catchError((error: unknown) =>
          throwError(() =>
            error instanceof PayloadTooLargeException
              ? new PayloadTooLargeException(MSG_LOGO_TOO_LARGE)
              : error,
          ),
        ),
      );
  }
}
