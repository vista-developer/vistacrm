import { ExecutionContext, Injectable } from '@nestjs/common';
import { ThrottlerGuard, type ThrottlerLimitDetail } from '@nestjs/throttler';
import { rejectThrottled } from './throttle-rejection';
import {
  isAdminPasswordThrottler,
  isPublicThrottler,
  isPushTestThrottler,
} from './throttler-names';

/**
 * Throttler guard for auth routes. Emits a plain `Retry-After` header (the
 * library only emits suffixed per-throttler names) and a message with the
 * remaining block time. It keeps every limit except the public quotation, admin password and test-push ones.
 */
@Injectable()
export class AuthThrottlerGuard extends ThrottlerGuard {
  override async onModuleInit(): Promise<void> {
    await super.onModuleInit();
    this.throttlers = this.throttlers.filter(
      (throttler) =>
        !isPublicThrottler(throttler.name) &&
        !isAdminPasswordThrottler(throttler.name) &&
        !isPushTestThrottler(throttler.name),
    );
  }

  protected throwThrottlingException(
    context: ExecutionContext,
    detail: ThrottlerLimitDetail,
  ): Promise<void> {
    return rejectThrottled(context, detail);
  }
}
