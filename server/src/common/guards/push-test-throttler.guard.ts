import { ExecutionContext, Injectable } from '@nestjs/common';
import { ThrottlerGuard, type ThrottlerLimitDetail } from '@nestjs/throttler';
import { rejectThrottled } from './throttle-rejection';
import { isPushTestThrottler } from './throttler-names';

/**
 * Throttler guard for the test-push route (plan 28c, 4.2): keeps only the
 * `pushTest` limit (3 per minute per signed-in person, in memory).
 */
@Injectable()
export class PushTestThrottlerGuard extends ThrottlerGuard {
  override async onModuleInit(): Promise<void> {
    await super.onModuleInit();
    this.throttlers = this.throttlers.filter((throttler) =>
      isPushTestThrottler(throttler.name),
    );
  }

  protected throwThrottlingException(
    context: ExecutionContext,
    detail: ThrottlerLimitDetail,
  ): Promise<void> {
    return rejectThrottled(context, detail);
  }
}
