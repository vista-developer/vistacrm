import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { ListFollowUpsDto } from './dto/follow-up-fields.dto';
import {
  DUE_LATE,
  DUE_TODAY,
  VIEW_DONE,
  dueRange,
  dueWhere,
  viewWhere,
} from './follow-up-due-filter';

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

describe('viewWhere and dueRange', () => {
  it('Done is the shared closed fragment', () => {
    expect(viewWhere('DONE', tomorrow)).toBe(VIEW_DONE);
    expect(VIEW_DONE).toEqual({
      OR: [{ status: 'DONE' }, { status: 'CANCELLED', planId: null }],
    });
  });

  it('Due and Upcoming split open at the end of today', () => {
    expect(viewWhere('DUE', tomorrow)).toEqual({
      status: 'OPEN',
      dueAt: { lt: tomorrow },
    });
    expect(viewWhere('UPCOMING', tomorrow)).toEqual({
      status: 'OPEN',
      dueAt: { gte: tomorrow },
    });
  });

  it('All is open, done and cancelled by hand', () => {
    expect(viewWhere('ALL', tomorrow)).toEqual({
      OR: [
        { status: { in: ['OPEN', 'DONE'] } },
        { status: 'CANCELLED', planId: null },
      ],
    });
  });

  it('turns company days into instants, last day included', () => {
    // Dubai is UTC+4: 24 December starts at 20:00 UTC on the 23rd.
    expect(
      dueRange({ dueFrom: '2026-12-24', dueTo: '2026-12-24' }, 'Asia/Dubai'),
    ).toEqual({
      dueAt: {
        gte: new Date('2026-12-23T20:00:00Z'),
        lt: new Date('2026-12-24T20:00:00Z'),
      },
    });
    expect(dueRange({}, 'UTC')).toBeNull();
    expect(dueRange({ dueFrom: '2026-12-24' }, 'UTC')).toEqual({
      dueAt: { gte: new Date('2026-12-24T00:00:00Z') },
    });
  });

  it('names the field that is wrong', () => {
    expect(() => dueRange({ dueFrom: '2026-02-30' }, 'UTC')).toThrow();
    expect(() =>
      dueRange({ dueFrom: '2026-12-25', dueTo: '2026-12-24' }, 'UTC'),
    ).toThrow();
  });
});

describe('ListFollowUpsDto dueFrom and dueTo', () => {
  it('accepts dates and refuses a malformed one', async () => {
    const ok = plainToInstance(ListFollowUpsDto, {
      dueFrom: '2026-12-01',
      dueTo: '2026-12-24',
    });
    expect(await validate(ok)).toHaveLength(0);
    const bad = plainToInstance(ListFollowUpsDto, { dueFrom: 'soon' });
    expect(await validate(bad)).toHaveLength(1);
  });
});
