import type { CookieOptions, Response } from 'express';
import {
  ACCESS_COOKIE_NAME,
  ACCESS_TOKEN_TTL_SECONDS,
  REFRESH_COOKIE_NAME,
  REFRESH_TOKEN_TTL_DAYS,
} from '../common/constants';

const SECONDS_PER_DAY = 86_400;

function baseOptions(path: string): CookieOptions {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path,
  };
}

export function setAuthCookies(
  res: Response,
  tokens: { accessToken: string; refreshToken: string },
): void {
  res.cookie(ACCESS_COOKIE_NAME, tokens.accessToken, {
    ...baseOptions('/'),
    maxAge: ACCESS_TOKEN_TTL_SECONDS * 1000,
  });
  res.cookie(REFRESH_COOKIE_NAME, tokens.refreshToken, {
    ...baseOptions('/auth'),
    maxAge: REFRESH_TOKEN_TTL_DAYS * SECONDS_PER_DAY * 1000,
  });
}

/** Clears with Max-Age=0, using the same name, path and flags. */
export function clearAuthCookies(res: Response): void {
  res.cookie(ACCESS_COOKIE_NAME, '', { ...baseOptions('/'), maxAge: 0 });
  res.cookie(REFRESH_COOKIE_NAME, '', { ...baseOptions('/auth'), maxAge: 0 });
}
