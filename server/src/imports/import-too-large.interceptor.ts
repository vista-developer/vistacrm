import {
  Injectable,
  PayloadTooLargeException,
  type CallHandler,
  type ExecutionContext,
  type NestInterceptor,
} from '@nestjs/common';
import { catchError, throwError, type Observable } from 'rxjs';

export const MSG_FILE_TOO_BIG =
  'The file is larger than 5 MB. Split it into smaller files.';

/**
 * The upload layer answers an oversized file with its own 413 text. Runs
 * outside the file interceptor, so every import route says the same plain
 * thing with the same status.
 */
@Injectable()
export class ImportTooLargeInterceptor implements NestInterceptor {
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
              ? new PayloadTooLargeException(MSG_FILE_TOO_BIG)
              : error,
          ),
        ),
      );
  }
}
