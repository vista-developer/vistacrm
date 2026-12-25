import {
  Injectable,
  PayloadTooLargeException,
  type CallHandler,
  type ExecutionContext,
  type NestInterceptor,
} from '@nestjs/common';
import { catchError, type Observable, throwError } from 'rxjs';
import { AVATAR_UPLOAD_MAX_BYTES } from '../common/constants';

export const MSG_AVATAR_TOO_LARGE = 'The picture must be 2 MB or smaller';

/**
 * Memory storage, one file in the part named `file`, no other field or part
 * (plan 28d, 4.4). Busboy fires its limit when the size equals `fileSize`, so
 * the limit is one byte above the maximum; the service checks the exact size.
 */
export const AVATAR_UPLOAD_OPTIONS = {
  limits: {
    fileSize: AVATAR_UPLOAD_MAX_BYTES + 1,
    files: 1,
    fields: 0,
    parts: 2,
    headerPairs: 20,
  },
  defParamCharset: 'utf8',
};

/** The upload parser's 413 gets the picture's own words. */
@Injectable()
export class AvatarTooLargeInterceptor implements NestInterceptor {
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
              ? new PayloadTooLargeException(MSG_AVATAR_TOO_LARGE)
              : error,
          ),
        ),
      );
  }
}
