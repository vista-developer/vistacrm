import { zonedToInstant } from '../common/company-time';
import { inProformaWindow } from './period-proforma-window';

const ZONE = 'Asia/Dubai';
const at = (d: string, t: string): Date => {
  const i = zonedToInstant(d, t, ZONE);
  if (i === null) throw new Error('bad date');
  return i;
};
const input = (now: Date) => ({
  now,
  dueDate: '2027-01-12',
  daysBefore: 7,
  sendTime: '09:00',
  timeZone: ZONE,
});

describe('inProformaWindow', () => {
  it('is closed before the send time on the first day', () => {
    expect(inProformaWindow(input(at('2027-01-05', '08:59')))).toBe(false);
  });
  it('opens at the send time, days before the due date', () => {
    expect(inProformaWindow(input(at('2027-01-05', '09:00')))).toBe(true);
    expect(inProformaWindow(input(at('2027-01-12', '23:00')))).toBe(true);
  });
  it('is closed once the period is overdue', () => {
    expect(inProformaWindow(input(at('2027-01-13', '09:00')))).toBe(false);
  });
});
