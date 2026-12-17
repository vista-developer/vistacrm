import { startOfNextDay } from '../common/company-time';
import {
  MSG_BAD_DATE,
  MSG_PAST_DATE,
  MSG_PAST_TIME,
  resolveDue,
  titleFailure,
} from './follow-up-due';
import { companyDay, startOfDay } from '../common/company-time';

const todayBounds = (now: Date, zone: string) => ({
  start: startOfDay(companyDay(now, zone), zone),
  end: startOfNextDay(now, zone),
});

const DUBAI = 'Asia/Dubai';
// 10:00 in Dubai on Thursday 17 December 2026.
const NOW = new Date('2026-12-17T06:00:00.000Z');

describe('resolveDue', () => {
  it('stores an all-day date as 23:59 in company time', () => {
    expect(resolveDue({ date: '2026-12-18' }, DUBAI, NOW)).toEqual({
      dueAt: new Date('2026-12-18T19:59:00.000Z'),
      allDay: true,
    });
    expect(resolveDue({ date: '2026-12-18', time: null }, DUBAI, NOW)).toEqual({
      dueAt: new Date('2026-12-18T19:59:00.000Z'),
      allDay: true,
    });
  });

  it('reads a time in company time', () => {
    expect(
      resolveDue({ date: '2026-12-18', time: '14:30' }, DUBAI, NOW),
    ).toEqual({ dueAt: new Date('2026-12-18T10:30:00.000Z'), allDay: false });
  });

  it('allows today all day and a time still ahead', () => {
    expect(resolveDue({ date: '2026-12-17' }, DUBAI, NOW)).toEqual({
      dueAt: new Date('2026-12-17T19:59:00.000Z'),
      allDay: true,
    });
    expect(
      resolveDue({ date: '2026-12-17', time: '10:30' }, DUBAI, NOW),
    ).toEqual({ dueAt: new Date('2026-12-17T06:30:00.000Z'), allDay: false });
  });

  it('refuses a day before today', () => {
    expect(resolveDue({ date: '2026-12-16' }, DUBAI, NOW)).toEqual({
      failure: { field: 'date', message: MSG_PAST_DATE },
    });
  });

  it('refuses a time that has passed today, with a minute allowed', () => {
    expect(
      resolveDue({ date: '2026-12-17', time: '09:00' }, DUBAI, NOW),
    ).toEqual({ failure: { field: 'time', message: MSG_PAST_TIME } });
    expect(
      resolveDue({ date: '2026-12-17', time: '09:59' }, DUBAI, NOW),
    ).toMatchObject({ allDay: false });
    expect(
      resolveDue({ date: '2026-12-17', time: '09:58' }, DUBAI, NOW),
    ).toEqual({ failure: { field: 'time', message: MSG_PAST_TIME } });
  });

  it('refuses an impossible date and one over five years ahead', () => {
    expect(resolveDue({ date: '2026-02-30' }, DUBAI, NOW)).toEqual({
      failure: { field: 'date', message: MSG_BAD_DATE },
    });
    expect(resolveDue({ date: '2031-12-17' }, DUBAI, NOW)).toMatchObject({
      allDay: true,
    });
    expect(resolveDue({ date: '2031-12-18' }, DUBAI, NOW)).toEqual({
      failure: { field: 'date', message: MSG_BAD_DATE },
    });
  });

  it('does not check the clock again when an edit keeps the stored date', () => {
    const current = {
      dueAt: new Date('2026-12-16T19:59:00.000Z'),
      allDay: true,
    };
    expect(resolveDue({ date: '2026-12-16' }, DUBAI, NOW, current)).toEqual(
      current,
    );
    // Another time on the same day is a change and is checked.
    expect(
      resolveDue({ date: '2026-12-16', time: '08:00' }, DUBAI, NOW, current),
    ).toEqual({ failure: { field: 'date', message: MSG_PAST_DATE } });
  });

  it('uses the day of the zone just after midnight in Dubai', () => {
    // 00:30 on 18 December in Dubai is still 17 December in UTC.
    const lateNight = new Date('2026-12-17T20:30:00.000Z');
    expect(resolveDue({ date: '2026-12-17' }, DUBAI, lateNight)).toEqual({
      failure: { field: 'date', message: MSG_PAST_DATE },
    });
    expect(resolveDue({ date: '2026-12-18' }, DUBAI, lateNight)).toMatchObject({
      allDay: true,
    });
  });
});

describe('titleFailure', () => {
  it('needs a title only for type Other', () => {
    expect(titleFailure('OTHER', null)).toBe('Enter what needs doing');
    expect(titleFailure('OTHER', undefined)).toBe('Enter what needs doing');
    expect(titleFailure('OTHER', 'Send the form')).toBeNull();
    expect(titleFailure('CALL', null)).toBeNull();
  });
});

describe('the ranges around midnight', () => {
  it('in Dubai the day ends at 20:00 UTC', () => {
    expect(startOfNextDay(NOW, DUBAI).toISOString()).toBe(
      '2026-12-17T20:00:00.000Z',
    );
    const justBefore = new Date('2026-12-17T19:59:59.000Z');
    const justAfter = new Date('2026-12-17T20:00:00.000Z');
    expect(startOfNextDay(justBefore, DUBAI).toISOString()).toBe(
      '2026-12-17T20:00:00.000Z',
    );
    expect(startOfNextDay(justAfter, DUBAI).toISOString()).toBe(
      '2026-12-18T20:00:00.000Z',
    );
  });

  it('in New York a day can be 23 or 25 hours long', () => {
    const zone = 'America/New_York';
    // Spring forward on 8 March 2026: the day is 23 hours.
    const spring = todayBounds(new Date('2026-03-08T12:00:00.000Z'), zone);
    expect(spring.start.toISOString()).toBe('2026-03-08T05:00:00.000Z');
    expect(spring.end.toISOString()).toBe('2026-03-09T04:00:00.000Z');
    // Fall back on 1 November 2026: the day is 25 hours.
    const fall = todayBounds(new Date('2026-11-01T12:00:00.000Z'), zone);
    expect(fall.start.toISOString()).toBe('2026-11-01T04:00:00.000Z');
    expect(fall.end.toISOString()).toBe('2026-11-02T05:00:00.000Z');
  });

  it('a late evening in New York still belongs to that day', () => {
    const zone = 'America/New_York';
    // 23:30 on 7 March in New York is 04:30 UTC on 8 March.
    const bounds = todayBounds(new Date('2026-03-08T04:30:00.000Z'), zone);
    expect(bounds.start.toISOString()).toBe('2026-03-07T05:00:00.000Z');
    expect(bounds.end.toISOString()).toBe('2026-03-08T05:00:00.000Z');
  });
});
