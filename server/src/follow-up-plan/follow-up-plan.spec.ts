import { addLocalDays, isoWeekday } from '../common/company-time';
import {
  allDayInstant,
  canStartOn,
  decidePlanChange,
  shownDates,
  spaceDates,
  startDates,
  type PlanDecisionInput,
} from './follow-up-plan';

const DAYS = [1, 2, 3, 4, 5];
const BOTH = [6, 7];

describe('spaceDates (plan 15, 5.4)', () => {
  it('starts on Wednesday 16 Dec 2026 with Saturday and Sunday off', () => {
    expect(isoWeekday('2026-12-16')).toBe(3);
    expect(startDates('2026-12-16', DAYS, BOTH)).toEqual([
      '2026-12-17',
      '2026-12-18',
      '2026-12-21',
      '2026-12-22',
      '2026-12-23',
    ]);
  });

  it('with only Sunday off the Saturday is used', () => {
    expect(startDates('2026-12-16', DAYS, [7])).toEqual([
      '2026-12-17',
      '2026-12-18',
      '2026-12-19',
      '2026-12-21',
      '2026-12-22',
    ]);
  });

  it('with only Saturday off the Sunday is used', () => {
    expect(startDates('2026-12-16', DAYS, [6])).toEqual([
      '2026-12-17',
      '2026-12-18',
      '2026-12-20',
      '2026-12-21',
      '2026-12-22',
    ]);
  });

  it('with no days off every day counts', () => {
    expect(startDates('2026-12-16', DAYS, [])).toEqual([
      '2026-12-17',
      '2026-12-18',
      '2026-12-19',
      '2026-12-20',
      '2026-12-21',
    ]);
  });

  it('finishing step 1 late on Tuesday 22 moves the waiting steps after today', () => {
    const stored = ['2026-12-18', '2026-12-21', '2026-12-22', '2026-12-23'];
    expect(spaceDates(stored, '2026-12-22', BOTH)).toEqual([
      '2026-12-23',
      '2026-12-24',
      '2026-12-25',
      '2026-12-28',
    ]);
  });

  it('never puts two steps on one day or any on a day off, from every start weekday', () => {
    const configurations = [BOTH, [6], [7], []];
    for (const daysOff of configurations) {
      for (let offset = 0; offset < 14; offset += 1) {
        const start = addLocalDays('2026-12-14', offset);
        const dates = startDates(start, [1, 2, 2, 3, 10], daysOff);
        expect(new Set(dates).size).toBe(dates.length);
        for (const date of dates) {
          expect(daysOff).not.toContain(isoWeekday(date));
          expect(date > start).toBe(true);
        }
        expect([...dates].sort()).toEqual(dates);
      }
    }
  });

  it('never moves a date earlier', () => {
    const own = ['2026-12-30', '2026-12-31', '2027-01-04'];
    const placed = spaceDates(own, '2026-12-16', BOTH);
    placed.forEach((date, index) => {
      expect(date >= (own[index] ?? '')).toBe(true);
    });
  });

  it('survives a list with all seven days off without looping for ever', () => {
    expect(
      spaceDates(['2026-12-17'], '2026-12-16', [1, 2, 3, 4, 5, 6, 7]),
    ).toHaveLength(1);
  });

  it('shows while overdue what finishing today would save', () => {
    const stored = ['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24'];
    const today = '2026-12-22';
    const shown = shownDates(stored, '2026-12-17', today, BOTH);
    // Finishing the overdue step today saves exactly these.
    expect(shown).toEqual(spaceDates(stored, today, BOTH));
    expect(shown).toEqual([
      '2026-12-23',
      '2026-12-24',
      '2026-12-25',
      '2026-12-28',
    ]);
  });

  it('shows the stored dates while the current step is not late', () => {
    const stored = ['2026-12-21', '2026-12-22'];
    expect(shownDates(stored, '2026-12-18', '2026-12-17', BOTH)).toEqual(
      stored,
    );
  });

  it('shows dates after a current step that was moved ahead of today', () => {
    expect(
      shownDates(['2026-12-18'], '2026-12-30', '2026-12-17', BOTH),
    ).toEqual(['2026-12-31']);
  });
});

describe('allDayInstant', () => {
  it('is the end of the day in company time', () => {
    expect(allDayInstant('2026-12-17', 'Asia/Dubai').toISOString()).toBe(
      '2026-12-17T19:59:00.000Z',
    );
  });
});

describe('decidePlanChange (plan 15, 5.5)', () => {
  const base: PlanDecisionInput = {
    from: 'NEW',
    to: 'ATC',
    running: false,
    enabled: true,
    startStatuses: ['ATC', 'CONTACTED'],
  };

  it('starts when a New lead becomes a ticked status and none runs', () => {
    expect(decidePlanChange(base)).toEqual({ action: 'START' });
    expect(decidePlanChange({ ...base, to: 'CONTACTED' })).toEqual({
      action: 'START',
    });
  });

  it('starts nothing when the plan is off, the status is not ticked or one runs', () => {
    expect(decidePlanChange({ ...base, enabled: false })).toEqual({
      action: 'NONE',
    });
    expect(decidePlanChange({ ...base, startStatuses: ['CONTACTED'] })).toEqual(
      {
        action: 'NONE',
      },
    );
    expect(decidePlanChange({ ...base, running: true })).toEqual({
      action: 'NONE',
    });
  });

  it('a second request for the same change starts nothing', () => {
    expect(decidePlanChange({ ...base, from: 'ATC', to: 'ATC' })).toEqual({
      action: 'NONE',
    });
  });

  it('keeps the plan between Attempted to contact and Contacted', () => {
    expect(
      decidePlanChange({
        ...base,
        from: 'ATC',
        to: 'CONTACTED',
        running: true,
      }),
    ).toEqual({ action: 'NONE' });
    expect(
      decidePlanChange({
        ...base,
        from: 'CONTACTED',
        to: 'ATC',
        running: true,
      }),
    ).toEqual({ action: 'NONE' });
  });

  it('deletes the unfinished steps when a lead goes back to New', () => {
    expect(
      decidePlanChange({ ...base, from: 'ATC', to: 'NEW', running: true }),
    ).toEqual({ action: 'STOP', mode: 'DELETE', reason: 'BACK_TO_NEW' });
    expect(
      decidePlanChange({ ...base, from: 'ATC', to: 'NEW', running: false }),
    ).toEqual({ action: 'NONE' });
  });

  it('cancels the steps on Qualified, Unqualified, Junk and a conversion', () => {
    for (const to of [
      'QUALIFIED',
      'UNQUALIFIED',
      'JUNK',
      'CONVERTED',
    ] as const) {
      expect(
        decidePlanChange({ ...base, from: 'CONTACTED', to, running: true }),
      ).toEqual({ action: 'STOP', mode: 'CANCEL', reason: 'STATUS' });
    }
  });

  it('restarts nothing when a closed lead is reopened', () => {
    for (const from of ['QUALIFIED', 'UNQUALIFIED', 'JUNK'] as const) {
      expect(decidePlanChange({ ...base, from, to: 'ATC' })).toEqual({
        action: 'NONE',
      });
      expect(decidePlanChange({ ...base, from, to: 'NEW' })).toEqual({
        action: 'NONE',
      });
    }
  });

  it('can be started by hand only on New, Attempted to contact and Contacted', () => {
    expect(canStartOn('NEW')).toBe(true);
    expect(canStartOn('ATC')).toBe(true);
    expect(canStartOn('CONTACTED')).toBe(true);
    expect(canStartOn('QUALIFIED')).toBe(false);
    expect(canStartOn('UNQUALIFIED')).toBe(false);
    expect(canStartOn('JUNK')).toBe(false);
    expect(canStartOn('CONVERTED')).toBe(false);
  });
});
