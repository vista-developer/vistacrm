import { Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { createHash, randomBytes } from 'crypto';
import { ACCESS_TOKEN_TTL_SECONDS } from '../common/constants';

export type AccessTokenPayload = { sub: string; sid: string; cid: string };

@Injectable()
export class TokenService {
  constructor(private readonly jwt: JwtService) {}

  signAccessToken(payload: AccessTokenPayload): {
    accessToken: string;
    accessTokenExpiresAt: string;
  } {
    const accessToken = this.jwt.sign(payload, {
      expiresIn: ACCESS_TOKEN_TTL_SECONDS,
    });
    const accessTokenExpiresAt = new Date(
      Date.now() + ACCESS_TOKEN_TTL_SECONDS * 1000,
    ).toISOString();
    return { accessToken, accessTokenExpiresAt };
  }

  /**
   * The payload of a valid, unexpired access token (HS256 only), with its
   * `exp` in seconds; null for anything else. Never throws, never logs.
   */
  verifyAccessToken(
    token: string,
  ): (AccessTokenPayload & { exp: number }) | null {
    try {
      const payload = this.jwt.verify<
        Partial<AccessTokenPayload> & { exp?: number }
      >(token, { algorithms: ['HS256'] });
      if (
        typeof payload.sub !== 'string' ||
        typeof payload.sid !== 'string' ||
        typeof payload.cid !== 'string' ||
        typeof payload.exp !== 'number'
      ) {
        return null;
      }
      return {
        sub: payload.sub,
        sid: payload.sid,
        cid: payload.cid,
        exp: payload.exp,
      };
    } catch {
      return null;
    }
  }

  generateRefreshToken(): { token: string; hash: string } {
    const token = randomBytes(32).toString('base64url');
    return { token, hash: this.hashRefreshToken(token) };
  }

  hashRefreshToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }
}
