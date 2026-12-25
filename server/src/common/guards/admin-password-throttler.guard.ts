import { ExecutionContext, Injectable } from '@nestjs/common';
import { ThrottlerGuard, type ThrottlerLimitDetail } from '@nestjs/throttler';
import { rejectThrottled } from './throttle-rejection';
import { isAdminPasswordThrottler } from './throttler-names';

/**
 * Throttler guard for the two admin password routes (plan 28e, 5.8). It keeps
 * only the `adminPassword*` limit, so the auth limits never apply here, and
 * answers 429 with a plain `Retry-After` and the same message as the auth guard.
 *
 * The library keys a counter on class, handler, name and tracker. The limit is
 * per admin across both routes, so the key leaves the handler out and the two
 * routes share one bucket.
 */
@Injectable()
export class AdminPasswordThrottlerGuard extends ThrottlerGuard {
  override async onModuleInit(): Promise<void> {
    await super.onModuleInit();
    this.throttlers = this.throttlers
      .filter((throttler) => isAdminPasswordThrottler(throttler.name))
      .map((throttler) => ({
        ...throttler,
        generateKey: (
          _context: ExecutionContext,
          tracker: string,
          name: string,
        ): string => `${name}-${tracker}`,
      }));
  }

  protected throwThrottlingException(
    context: ExecutionContext,
    detail: ThrottlerLimitDetail,
  ): Promise<void> {
    return rejectThrottled(context, detail);
  }
}
