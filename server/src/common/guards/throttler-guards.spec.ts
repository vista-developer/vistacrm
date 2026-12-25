import type { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { ThrottlerModuleOptions } from '@nestjs/throttler';
import { AdminPasswordThrottlerGuard } from './admin-password-throttler.guard';
import { AuthThrottlerGuard } from './auth-throttler.guard';
import { PushTestThrottlerGuard } from './push-test-throttler.guard';
import { PublicThrottlerGuard } from './public-throttler.guard';

const OPTIONS: ThrottlerModuleOptions = {
  throttlers: [
    { name: 'loginAccount', limit: 5, ttl: 60_000 },
    { name: 'loginIp', limit: 30, ttl: 60_000 },
    { name: 'refresh', limit: 30, ttl: 60_000 },
    { name: 'passwordChange', limit: 5, ttl: 900_000 },
    { name: 'forgotAccount', limit: 3, ttl: 900_000 },
    { name: 'forgotIp', limit: 10, ttl: 900_000 },
    { name: 'resetIp', limit: 10, ttl: 900_000 },
    { name: 'adminPassword', limit: 10, ttl: 900_000 },
    { name: 'pushTest', limit: 3, ttl: 60_000 },
    { name: 'publicRead', limit: 60, ttl: 60_000 },
    { name: 'publicAccept', limit: 10, ttl: 600_000 },
    { name: 'publicCheckout', limit: 10, ttl: 600_000 },
  ],
};

type Kept = { throttlers: { name?: string; limit: number }[] };

async function kept(
  guard:
    | AuthThrottlerGuard
    | PublicThrottlerGuard
    | AdminPasswordThrottlerGuard
    | PushTestThrottlerGuard,
): Promise<{ name?: string; limit: number }[]> {
  await guard.onModuleInit();
  return (guard as unknown as Kept).throttlers;
}

const storage = {} as never;
const reflector = {} as never;

describe('throttler guards', () => {
  it('the auth guard keeps every auth limit, unchanged, and no public one', async () => {
    const throttlers = await kept(
      new AuthThrottlerGuard(OPTIONS, storage, reflector),
    );
    expect(throttlers.map((t) => t.name).sort()).toEqual(
      [
        'forgotAccount',
        'forgotIp',
        'loginAccount',
        'loginIp',
        'passwordChange',
        'refresh',
        'resetIp',
      ].sort(),
    );
    expect(throttlers.find((t) => t.name === 'loginAccount')?.limit).toBe(5);
    expect(throttlers.find((t) => t.name === 'forgotAccount')?.limit).toBe(3);
  });

  it('the public guard keeps only the public limits', async () => {
    const throttlers = await kept(
      new PublicThrottlerGuard(OPTIONS, storage, reflector),
    );
    expect(throttlers.map((t) => t.name).sort()).toEqual([
      'publicAccept',
      'publicCheckout',
      'publicRead',
    ]);
    expect(throttlers.find((t) => t.name === 'publicRead')?.limit).toBe(60);
    expect(throttlers.find((t) => t.name === 'publicAccept')?.limit).toBe(10);
  });

  it('the admin password guard keeps only its own limit', async () => {
    const throttlers = await kept(
      new AdminPasswordThrottlerGuard(OPTIONS, storage, reflector),
    );
    expect(throttlers.map((t) => t.name)).toEqual(['adminPassword']);
    expect(throttlers[0]?.limit).toBe(10);
  });

  it('the push test guard keeps only its own limit', async () => {
    const throttlers = await kept(
      new PushTestThrottlerGuard(OPTIONS, storage, reflector),
    );
    expect(throttlers.map((t) => t.name)).toEqual(['pushTest']);
    expect(throttlers[0]?.limit).toBe(3);
  });

  it('both admin password routes share one bucket per admin', async () => {
    const keys: string[] = [];
    const fakeStorage = {
      increment: (key: string): Promise<unknown> => {
        keys.push(key);
        return Promise.resolve({
          totalHits: 1,
          timeToExpire: 900,
          isBlocked: false,
          timeToBlockExpire: 0,
        });
      },
    } as never;
    const options: ThrottlerModuleOptions = {
      throttlers: [
        {
          name: 'adminPassword',
          limit: 10,
          ttl: 900_000,
          getTracker: (): string => 'user-1',
        },
      ],
    };
    const guard = new AdminPasswordThrottlerGuard(
      options,
      fakeStorage,
      new Reflector(),
    );
    await guard.onModuleInit();
    class UsersController {}
    const sendResetLink = (): void => undefined;
    const setPassword = (): void => undefined;
    const contextFor = (handler: () => void): ExecutionContext =>
      ({
        getClass: () => UsersController,
        getHandler: () => handler,
        switchToHttp: () => ({
          getRequest: () => ({ headers: {} }),
          getResponse: () => ({ header: () => undefined }),
        }),
      }) as unknown as ExecutionContext;
    await guard.canActivate(contextFor(sendResetLink));
    await guard.canActivate(contextFor(setPassword));
    expect(keys).toHaveLength(2);
    expect(keys[0]).toBe(keys[1]);
  });

  it('does not change the shared options', async () => {
    await kept(new AuthThrottlerGuard(OPTIONS, storage, reflector));
    await kept(new PublicThrottlerGuard(OPTIONS, storage, reflector));
    expect((OPTIONS as { throttlers: unknown[] }).throttlers).toHaveLength(12);
  });
});
