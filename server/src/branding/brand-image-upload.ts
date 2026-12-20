import {
  Injectable,
  PayloadTooLargeException,
  type CallHandler,
  type ExecutionContext,
  type NestInterceptor,
} from '@nestjs/common';
import type { Request } from 'express';
import { catchError, type Observable, throwError } from 'rxjs';
import { BRAND_IMAGE_MAX_BYTES_ANY } from '../common/constants';
import { BRAND_IMAGE_KINDS, sizeMessage } from './brand-image-rules';

/**
 * Memory storage, one file in the part named `file`, no other field or part
 * (plan 19a, 4.2). Busboy fires its limit when the size equals `fileSize`, so
 * the limit is one byte above the largest maximum; the service checks the
 * kind's own maximum.
 */
export const BRAND_IMAGE_UPLOAD_OPTIONS = {
  limits: {
    fileSize: BRAND_IMAGE_MAX_BYTES_ANY + 1,
    files: 1,
    fields: 0,
    parts: 2,
    headerPairs: 20,
  },
  defParamCharset: 'utf8',
};

/** The upload parser's 413 gets the words of the kind in the query. */
@Injectable()
export class BrandImageTooLargeInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const request = context.switchToHttp().getRequest<Request>();
    const kind: unknown = request.query['kind'];
    return next.handle().pipe(
      catchError((error: unknown) => {
        if (!(error instanceof PayloadTooLargeException)) {
          return throwError(() => error);
        }
        const known = BRAND_IMAGE_KINDS.find((entry) => entry === kind);
        return throwError(() =>
          known === undefined
            ? error
            : new PayloadTooLargeException(sizeMessage(known)),
        );
      }),
    );
  }
}
