import { ExecutionContext } from '@nestjs/common';
import {
  ThrottlerException,
  type ThrottlerLimitDetail,
} from '@nestjs/throttler';

/**
 * Shared 429 answer for the auth and admin password guards: a plain
 * `Retry-After` header (the library only emits suffixed per-throttler names)
 * and a message with the remaining block time.
 */
export function rejectThrottled(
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
