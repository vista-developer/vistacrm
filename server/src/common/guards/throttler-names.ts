/**
 * The global throttler list holds the auth limits and the public quotation
 * limits (plan 19b, 5.10). `ThrottlerGuard` applies every named limit unless a
 * route skips it, so each guard keeps only its own names: the auth guard
 * everything but `public*`, the public guard only `public*`. Auth limits are
 * therefore exactly as they were.
 */
export const PUBLIC_THROTTLER_PREFIX = 'public';

export function isPublicThrottler(name: string | undefined): boolean {
  return name !== undefined && name.startsWith(PUBLIC_THROTTLER_PREFIX);
}
