import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
  StreamableFile,
} from '@nestjs/common';
import { Observable, map } from 'rxjs';

export type SuccessEnvelope<T> = { success: true; data: T | null };

@Injectable()
export class ResponseInterceptor<T> implements NestInterceptor<
  T,
  SuccessEnvelope<T> | StreamableFile
> {
  intercept(
    _context: ExecutionContext,
    next: CallHandler<T>,
  ): Observable<SuccessEnvelope<T> | StreamableFile> {
    return next.handle().pipe(
      // A file stream is the response itself; errors still use the envelope.
      map((data) =>
        data instanceof StreamableFile
          ? data
          : { success: true as const, data: data ?? null },
      ),
    );
  }
}
