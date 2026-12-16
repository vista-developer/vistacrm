// Needs @nestjs/jwt and @nestjs/passport (ESM-only), so it runs under test:db with --experimental-vm-modules.
import { JwtService } from '@nestjs/jwt';
import { TokenService } from '../src/auth/token.service';

describe('TokenService', () => {
  const service = new TokenService(
    new JwtService({
      secret: 'x'.repeat(40),
      signOptions: { algorithm: 'HS256' },
    }),
  );

  it('generates a 43-char base64url token and a 64-hex hash', () => {
    const { token, hash } = service.generateRefreshToken();
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hash).not.toBe(token);
  });

  it('hashes deterministically and generates unique tokens', () => {
    const a = service.generateRefreshToken();
    const b = service.generateRefreshToken();
    expect(a.token).not.toBe(b.token);
    expect(service.hashRefreshToken(a.token)).toBe(a.hash);
    expect(service.hashRefreshToken(a.token)).toBe(a.hash);
  });

  it('signs an access token with sub, sid, cid', () => {
    const { accessToken, accessTokenExpiresAt } = service.signAccessToken({
      sub: 'u',
      sid: 's',
      cid: 'c',
    });
    const payload = JSON.parse(
      Buffer.from(accessToken.split('.')[1], 'base64url').toString(),
    ) as Record<string, unknown>;
    expect(payload).toMatchObject({ sub: 'u', sid: 's', cid: 'c' });
    expect(new Date(accessTokenExpiresAt).getTime()).toBeGreaterThan(
      Date.now(),
    );
  });
});
