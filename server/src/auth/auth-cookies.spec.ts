import type { Response } from 'express';
import { clearAuthCookies, setAuthCookies } from './auth-cookies';

type Call = { name: string; value: string; opts: Record<string, unknown> };

function fakeRes(): { res: Response; calls: Call[] } {
  const calls: Call[] = [];
  const res = {
    cookie: (name: string, value: string, opts: Record<string, unknown>) => {
      calls.push({ name, value, opts });
    },
  } as unknown as Response;
  return { res, calls };
}

describe('auth-cookies', () => {
  const original = process.env.NODE_ENV;
  afterEach(() => {
    process.env.NODE_ENV = original;
  });

  it('sets httpOnly lax cookies with the right paths and lifetimes', () => {
    process.env.NODE_ENV = 'test';
    const { res, calls } = fakeRes();
    setAuthCookies(res, { accessToken: 'at', refreshToken: 'rt' });
    const at = calls.find((c) => c.name === 'vista_at')!;
    const rt = calls.find((c) => c.name === 'vista_rt')!;
    expect(at).toMatchObject({ value: 'at' });
    expect(at.opts).toMatchObject({
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      secure: false,
      maxAge: 900_000,
    });
    expect(rt.opts).toMatchObject({
      httpOnly: true,
      sameSite: 'lax',
      path: '/auth',
      secure: false,
      maxAge: 7 * 86_400_000,
    });
    expect(at.opts).not.toHaveProperty('domain');
  });

  it('adds Secure only in production', () => {
    process.env.NODE_ENV = 'production';
    const { res, calls } = fakeRes();
    setAuthCookies(res, { accessToken: 'at', refreshToken: 'rt' });
    expect(calls.every((c) => c.opts.secure === true)).toBe(true);
  });

  it('clears with maxAge 0 on the same paths', () => {
    const { res, calls } = fakeRes();
    clearAuthCookies(res);
    expect(calls.map((c) => [c.name, c.opts.path, c.opts.maxAge])).toEqual([
      ['vista_at', '/', 0],
      ['vista_rt', '/auth', 0],
    ]);
  });
});
