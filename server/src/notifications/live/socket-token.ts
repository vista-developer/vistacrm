import { ACCESS_COOKIE_NAME } from '../../common/constants';

/**
 * The access token of a socket handshake, in the same order as HTTP: the
 * cookie first, then `auth.token`. Anything that is not a non-empty string is
 * ignored. The caller never logs the result.
 */
export function pickSocketToken(
  cookies: unknown,
  auth: unknown,
): string | null {
  if (typeof cookies === 'object' && cookies !== null) {
    const fromCookie = (cookies as Record<string, unknown>)[ACCESS_COOKIE_NAME];
    if (typeof fromCookie === 'string' && fromCookie !== '') return fromCookie;
  }
  if (typeof auth === 'object' && auth !== null) {
    const fromAuth = (auth as Record<string, unknown>).token;
    if (typeof fromAuth === 'string' && fromAuth !== '') return fromAuth;
  }
  return null;
}
