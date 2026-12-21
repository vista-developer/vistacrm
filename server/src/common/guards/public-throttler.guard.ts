import { ExecutionContext, Injectable } from '@nestjs/common';
import {
  ThrottlerException,
  ThrottlerGuard,
  type ThrottlerLimitDetail,
} from '@nestjs/throttler';
import { isPublicThrottler } from './throttler-names';

/**
 * Throttler guard for the public quotation routes (plan 19b, 5.10). It keeps
 * only the `public*` limits, so the auth limits never apply here, and answers
 * 429 with a plain `Retry-After`.
 */
@Injectable()
export class PublicThrottlerGuard extends ThrottlerGuard {
  override async onModuleInit(): Promise<void> {
    await super.onModuleInit();
    this.throttlers = this.throttlers.filter((throttler) =>
      isPublicThrottler(throttler.name),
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
        `Too many requests. Try again in ${seconds} seconds.`,
      ),
    );
  }
}
