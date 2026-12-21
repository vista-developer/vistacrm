import { ExecutionContext, Injectable } from '@nestjs/common';
import {
  ThrottlerException,
  ThrottlerGuard,
  type ThrottlerLimitDetail,
} from '@nestjs/throttler';
import { isPublicThrottler } from './throttler-names';

/**
 * Throttler guard for auth routes. Emits a plain `Retry-After` header (the
 * library only emits suffixed per-throttler names) and a message with the
 * remaining block time. It keeps every limit except the public quotation ones.
 */
@Injectable()
export class AuthThrottlerGuard extends ThrottlerGuard {
  override async onModuleInit(): Promise<void> {
    await super.onModuleInit();
    this.throttlers = this.throttlers.filter(
      (throttler) => !isPublicThrottler(throttler.name),
    );
  }

  protected throwThrottlingException(
    context: ExecutionContext,
    detail: ThrottlerLimitDetail,
  ): Promise<void> {
    const seconds = Math.max(1, Math.ceil(detail.timeToBlockExpire));
    const res = context.switchToHttp().getResponse<{
      setHeader: (name: string, value: string) => void;
    }>();
    res.setHeader('Retry-After', String(seconds));
    return Promise.reject(
      new ThrottlerException(
        `Too many attempts. Try again in ${seconds} seconds.`,
      ),
    );
  }
}
