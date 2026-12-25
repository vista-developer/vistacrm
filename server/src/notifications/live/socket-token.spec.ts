import { pickSocketToken } from './socket-token';

describe('pickSocketToken', () => {
  it('takes the cookie before auth.token', () => {
    expect(pickSocketToken({ vista_at: 'cookie' }, { token: 'auth' })).toBe(
      'cookie',
    );
  });

  it('falls back to auth.token when the cookie is empty or missing', () => {
    expect(pickSocketToken({ vista_at: '' }, { token: 'auth' })).toBe('auth');
    expect(pickSocketToken(undefined, { token: 'auth' })).toBe('auth');
    expect(pickSocketToken({}, { token: 'auth' })).toBe('auth');
  });

  it('ignores a token that is not a non-empty string', () => {
    expect(pickSocketToken({}, { token: 42 })).toBeNull();
    expect(pickSocketToken({}, { token: '' })).toBeNull();
    expect(pickSocketToken({}, { token: { a: 1 } })).toBeNull();
    expect(pickSocketToken({ vista_at: 7 }, undefined)).toBeNull();
    expect(pickSocketToken(null, null)).toBeNull();
  });
});
