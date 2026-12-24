import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { ListFollowUpsDto } from './dto/follow-up-fields.dto';
import { DUE_LATE, DUE_TODAY, dueWhere } from './follow-up-due-filter';

const now = new Date('2026-12-24T10:00:00Z');
const tomorrow = new Date('2026-12-25T00:00:00Z');

describe('dueWhere', () => {
  it('LATE is open and due before now, the shared fragment', () => {
    expect(dueWhere('LATE', now, tomorrow)).toEqual([
      { status: 'OPEN' },
      DUE_LATE(now),
    ]);
    expect(DUE_LATE(now)).toEqual({ dueAt: { lt: now } });
  });

  it('TODAY is open and due from now to the end of the day', () => {
    expect(dueWhere('TODAY', now, tomorrow)).toEqual([
      { status: 'OPEN' },
      DUE_TODAY(now, tomorrow),
    ]);
    expect(DUE_TODAY(now, tomorrow)).toEqual({
      dueAt: { gte: now, lt: tomorrow },
    });
  });

  it('OPEN is every open follow-up, due or not', () => {
    expect(dueWhere('OPEN', now, tomorrow)).toEqual([{ status: 'OPEN' }]);
  });
});

describe('ListFollowUpsDto due', () => {
  const check = async (due?: string): Promise<number> =>
    (
      await validate(
        plainToInstance(ListFollowUpsDto, due === undefined ? {} : { due }),
      )
    ).length;

  it('accepts none and the three values', async () => {
    expect(await check()).toBe(0);
    for (const v of ['LATE', 'TODAY', 'OPEN']) expect(await check(v)).toBe(0);
  });

  it('rejects anything else', async () => {
    expect(await check('SOON')).toBeGreaterThan(0);
    expect(await check('late')).toBeGreaterThan(0);
  });
});
