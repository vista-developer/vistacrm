// Needs @nestjs/passport (ESM-only), so it runs under test:db with --experimental-vm-modules.
import type { Request } from 'express';
import { extractAccessToken } from '../src/auth/jwt.strategy';

function req(
  cookies?: Record<string, string>,
  authorization?: string,
): Request {
  return {
    cookies,
    headers: authorization ? { authorization } : {},
  } as unknown as Request;
}

describe('extractAccessToken', () => {
  it('prefers the cookie over bearer', () => {
    expect(extractAccessToken(req({ vista_at: 'cookieTok' }, 'Bearer b'))).toBe(
      'cookieTok',
    );
  });

  it('falls back to bearer when there is no cookie', () => {
    expect(extractAccessToken(req({}, 'Bearer bearerTok'))).toBe('bearerTok');
    expect(extractAccessToken(req(undefined, 'Bearer bearerTok'))).toBe(
      'bearerTok',
    );
  });

  it('returns null with neither', () => {
    expect(extractAccessToken(req({}))).toBeNull();
  });
});
