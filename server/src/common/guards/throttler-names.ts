/**
 * The global throttler list holds the auth limits and the public quotation
 * limits (plan 19b, 5.10). `ThrottlerGuard` applies every named limit unless a
 * route skips it, so each guard keeps only its own names: the auth guard
 * everything but `public*`, the public guard only `public*`. Auth limits are
 * therefore exactly as they were.
 */
export const PUBLIC_THROTTLER_PREFIX = 'public';

/** Plan 28e, 5.8: the admin password routes have their own guard and limit. */
export const ADMIN_PASSWORD_THROTTLER_PREFIX = 'adminPassword';

export function isAdminPasswordThrottler(name: string | undefined): boolean {
  return name !== undefined && name.startsWith(ADMIN_PASSWORD_THROTTLER_PREFIX);
}

export function isPublicThrottler(name: string | undefined): boolean {
  return name !== undefined && name.startsWith(PUBLIC_THROTTLER_PREFIX);
}

/** Plan 28c, 4.2: the test-push route has its own guard and limit. */
export const PUSH_TEST_THROTTLER_NAME = 'pushTest';

export function isPushTestThrottler(name: string | undefined): boolean {
  return name === PUSH_TEST_THROTTLER_NAME;
}
