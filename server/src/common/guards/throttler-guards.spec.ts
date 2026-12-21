import type { ThrottlerModuleOptions } from '@nestjs/throttler';
import { AuthThrottlerGuard } from './auth-throttler.guard';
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
    { name: 'publicRead', limit: 60, ttl: 60_000 },
    { name: 'publicAccept', limit: 10, ttl: 600_000 },
    { name: 'publicCheckout', limit: 10, ttl: 600_000 },
  ],
};

type Kept = { throttlers: { name?: string; limit: number }[] };

async function kept(
  guard: AuthThrottlerGuard | PublicThrottlerGuard,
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

  it('does not change the shared options', async () => {
    await kept(new AuthThrottlerGuard(OPTIONS, storage, reflector));
    await kept(new PublicThrottlerGuard(OPTIONS, storage, reflector));
    expect((OPTIONS as { throttlers: unknown[] }).throttlers).toHaveLength(10);
  });
});
