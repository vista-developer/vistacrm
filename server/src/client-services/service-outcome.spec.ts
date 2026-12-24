import type { ServiceCycleStatus } from '../generated/prisma/client';
import type { Prisma } from '../generated/prisma/client';
import {
  NO_OUTCOMES,
  onTimeRateOf,
  outcomeCounts,
  outcomeWhere,
  serviceOutcome,
  type OutcomeFacts,
} from './service-cycle-rules';

const TODAY = '2026-12-24';

function facts(
  status: ServiceCycleStatus,
  dueDate: string,
  completedOn: string | null = null,
): OutcomeFacts {
  return { status, dueDate, completedOn };
}

describe('serviceOutcome', () => {
  it('is on time when finished on the due day', () => {
    expect(
      serviceOutcome(facts('DONE', '2026-12-10', '2026-12-10'), TODAY),
    ).toBe('ON_TIME');
    expect(
      serviceOutcome(facts('DONE', '2026-12-10', '2026-12-01'), TODAY),
    ).toBe('ON_TIME');
  });

  it('is done late when finished a day after', () => {
    expect(
      serviceOutcome(facts('DONE', '2026-12-10', '2026-12-11'), TODAY),
    ).toBe('DONE_LATE');
  });

  it('is skipped', () => {
    expect(serviceOutcome(facts('SKIPPED', '2026-01-01'), TODAY)).toBe(
      'SKIPPED',
    );
  });

  it('is open when due today or later, late now when due before today', () => {
    expect(serviceOutcome(facts('IN_PROGRESS', TODAY), TODAY)).toBe('OPEN');
    expect(serviceOutcome(facts('NOT_STARTED', '2027-01-01'), TODAY)).toBe(
      'OPEN',
    );
    expect(serviceOutcome(facts('IN_REVIEW', '2026-12-23'), TODAY)).toBe(
      'LATE_NOW',
    );
    expect(
      serviceOutcome(facts('WAITING_DOCUMENTS', '2026-12-23'), TODAY),
    ).toBe('LATE_NOW');
  });
});

describe('onTimeRateOf', () => {
  it('is a whole percent, half up, and null with nothing judged', () => {
    expect(onTimeRateOf(1, 1, 1)).toBe(33);
    expect(onTimeRateOf(2, 1, 0)).toBe(67);
    expect(onTimeRateOf(1, 1, 0)).toBe(50);
    expect(onTimeRateOf(1, 7, 0)).toBe(13);
    expect(onTimeRateOf(0, 3, 0)).toBe(0);
    expect(onTimeRateOf(0, 0, 0)).toBeNull();
  });
});

describe('outcomeCounts', () => {
  it('counts every outcome and the rate, skipped and open left out of the rate', () => {
    const counts = outcomeCounts(
      [
        facts('DONE', '2026-12-10', '2026-12-10'),
        facts('DONE', '2026-12-10', '2026-12-12'),
        facts('DONE', '2026-12-10', '2026-12-09'),
        facts('SKIPPED', '2026-12-10'),
        facts('IN_PROGRESS', '2026-12-30'),
        facts('NOT_STARTED', '2026-12-01'),
      ],
      TODAY,
    );
    expect(counts).toEqual({
      due: 6,
      onTime: 2,
      doneLate: 1,
      skipped: 1,
      open: 1,
      lateNow: 1,
      onTimeRate: 50,
    });
  });

  it('has a null rate when only skipped or open work is due', () => {
    expect(
      outcomeCounts([facts('SKIPPED', '2026-12-10')], TODAY).onTimeRate,
    ).toBeNull();
    expect(outcomeCounts([], TODAY)).toEqual(NO_OUTCOMES);
  });

  it('keys months by the due date, not the finish date', () => {
    const rows = [
      facts('DONE', '2026-11-30', '2026-12-02'),
      facts('DONE', '2026-12-01', '2026-12-01'),
    ];
    const byMonth = new Map<string, OutcomeFacts[]>();
    for (const row of rows) {
      const key = row.dueDate.slice(0, 7);
      byMonth.set(key, [...(byMonth.get(key) ?? []), row]);
    }
    expect(outcomeCounts(byMonth.get('2026-11') ?? [], TODAY).doneLate).toBe(1);
    expect(outcomeCounts(byMonth.get('2026-12') ?? [], TODAY).onTime).toBe(1);
  });
});

describe('outcomeWhere', () => {
  const fields = {
    dueDate: { name: 'dueDate' } as unknown as Prisma.FieldRef<
      'ServiceCycle',
      'DateTime'
    >,
  };

  it('compares completedOn with the due date through the field reference', () => {
    expect(outcomeWhere('ON_TIME', TODAY, fields)).toEqual({
      status: 'DONE',
      completedOn: { lte: fields.dueDate },
    });
    expect(outcomeWhere('DONE_LATE', TODAY, fields)).toEqual({
      status: 'DONE',
      completedOn: { gt: fields.dueDate },
    });
  });

  it('splits open work at today, the same day the classifier does', () => {
    const open = outcomeWhere('OPEN', TODAY, fields);
    const lateNow = outcomeWhere('LATE_NOW', TODAY, fields);
    expect(open).toMatchObject({
      dueDate: { gte: new Date('2026-12-24T00:00:00.000Z') },
    });
    expect(lateNow).toMatchObject({
      dueDate: { lt: new Date('2026-12-24T00:00:00.000Z') },
    });
    expect(outcomeWhere('SKIPPED', TODAY, fields)).toEqual({
      status: 'SKIPPED',
    });
  });
});
