// Stubbed (no DB) unit tests for AuthService.refresh branches and the controller's
// cookie-clearing rule. They live under test:db because auth.service imports
// @nestjs/jwt (ESM-only), which plain `jest` cannot load.
import './helpers/env';
import { Logger, UnauthorizedException } from '@nestjs/common';
import type { Request, Response } from 'express';
import { AuthController } from '../src/auth/auth.controller';
import { AuthService, RefreshRaceException } from '../src/auth/auth.service';
import type { PasswordResetService } from '../src/auth/password-reset.service';
import type { TokenService } from '../src/auth/token.service';
import type { PrismaService } from '../src/prisma/prisma.service';

type SessionRow = {
  id: string;
  userId: string;
  companyId: string;
  expiresAt: Date;
  revokedAt: Date | null;
  replacedById: string | null;
  user: { isActive: boolean };
};

function session(over: Partial<SessionRow> = {}): SessionRow {
  return {
    id: 's1',
    userId: 'u1',
    companyId: 'c1',
    expiresAt: new Date(Date.now() + 86_400_000),
    revokedAt: null,
    replacedById: null,
    user: { isActive: true },
    ...over,
  };
}

function build(row: SessionRow | null, updateManyCount = 1) {
  const updateMany = jest.fn().mockResolvedValue({ count: updateManyCount });
  const create = jest.fn().mockResolvedValue({ id: 'new-session' });
  const txStub = { refreshSession: { updateMany, create } };
  const prisma = {
    refreshSession: {
      findUnique: jest.fn().mockResolvedValue(row),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    $transaction: jest.fn((fn: (t: typeof txStub) => Promise<unknown>) =>
      fn(txStub),
    ),
  };
  const tokens = {
    hashRefreshToken: (t: string) => `hash-${t}`,
    generateRefreshToken: () => ({ token: 'new-raw', hash: 'new-hash' }),
    signAccessToken: () => ({
      accessToken: 'at',
      accessTokenExpiresAt: new Date().toISOString(),
    }),
  };
  const service = new AuthService(
    prisma as unknown as PrismaService,
    tokens as unknown as TokenService,
  );
  return { service, prisma, txStub };
}

describe('AuthService.refresh (stubbed)', () => {
  it('lost conditional update throws RefreshRaceException (tx callback rejects)', async () => {
    const { service, txStub } = build(session(), 0);
    await service.onModuleInit();
    const err: unknown = await service.refresh('raw').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(RefreshRaceException);
    expect(err).toBeInstanceOf(UnauthorizedException);
    expect(txStub.refreshSession.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 's1', revokedAt: null } }),
    );
  });

  it('rotated 5s ago (within grace) throws RefreshRaceException and revokes nothing', async () => {
    const { service, prisma } = build(
      session({ revokedAt: new Date(Date.now() - 5000), replacedById: 'x' }),
    );
    await service.onModuleInit();
    await expect(service.refresh('raw')).rejects.toBeInstanceOf(
      RefreshRaceException,
    );
    expect(prisma.refreshSession.updateMany).not.toHaveBeenCalled();
  });

  it('reuse after grace throws a plain UnauthorizedException and revokes all sessions', async () => {
    const warn = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
    const { service, prisma } = build(
      session({ revokedAt: new Date(Date.now() - 31_000), replacedById: 'x' }),
    );
    await service.onModuleInit();
    const err: unknown = await service
      .refresh('raw-secret-token')
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(UnauthorizedException);
    expect(err).not.toBeInstanceOf(RefreshRaceException);
    expect(prisma.refreshSession.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { userId: 'u1', revokedAt: null } }),
    );
    const msg = String(warn.mock.calls[0][0]);
    expect(msg).toContain('u1');
    expect(msg).not.toContain('raw-secret-token');
    warn.mockRestore();
  });

  it('logout-revoked (no replacedById) is a plain UnauthorizedException', async () => {
    const { service } = build(session({ revokedAt: new Date() }));
    await service.onModuleInit();
    const err: unknown = await service.refresh('raw').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(UnauthorizedException);
    expect(err).not.toBeInstanceOf(RefreshRaceException);
  });

  it('missing cookie and unknown token are plain UnauthorizedException', async () => {
    const { service } = build(null);
    await service.onModuleInit();
    for (const raw of [undefined, 'unknown']) {
      const err: unknown = await service.refresh(raw).catch((e: unknown) => e);
      expect(err).toBeInstanceOf(UnauthorizedException);
      expect(err).not.toBeInstanceOf(RefreshRaceException);
    }
  });
});

describe('AuthController.refresh cookie handling (fake res)', () => {
  function run(failWith: Error | null) {
    const cookie = jest.fn();
    const res = { cookie } as unknown as Response;
    const req = { cookies: { vista_rt: 'raw' } } as unknown as Request;
    const auth = {
      refresh: jest.fn(() =>
        failWith
          ? Promise.reject(failWith)
          : Promise.resolve({
              accessToken: 'at',
              accessTokenExpiresAt: 'x',
              refreshToken: 'rt',
            }),
      ),
    };
    const controller = new AuthController(
      auth as unknown as AuthService,
      {} as unknown as PasswordResetService,
    );
    return { cookie, call: () => controller.refresh({}, req, res) };
  }

  it('does not touch cookies for RefreshRaceException', async () => {
    const { cookie, call } = run(new RefreshRaceException('Session expired'));
    await expect(call()).rejects.toBeInstanceOf(RefreshRaceException);
    expect(cookie).not.toHaveBeenCalled();
  });

  it('clears both cookies (Max-Age 0) for a plain UnauthorizedException', async () => {
    const { cookie, call } = run(new UnauthorizedException('Session expired'));
    await expect(call()).rejects.toBeInstanceOf(UnauthorizedException);
    expect(cookie).toHaveBeenCalledTimes(2);
    for (const c of cookie.mock.calls as [
      string,
      string,
      { maxAge: number },
    ][]) {
      expect(c[2].maxAge).toBe(0);
    }
  });

  it('sets cookies on success', async () => {
    const { cookie, call } = run(null);
    await call();
    expect(cookie).toHaveBeenCalledTimes(2);
  });
});
