/**
 * When a later period's proforma is due to be made (plan 23, 5.8). Pure: no
 * clock and no database.
 */
import {
  addLocalDays,
  companyDay,
  zonedToInstant,
} from '../common/company-time';

/**
 * True when company time is at or after (due date minus `daysBefore`) at
 * `sendTime`, and the due date is not yet past: a period that is already
 * overdue is staff work and never gets an automatic proforma.
 */
export function inProformaWindow(input: {
  now: Date;
  /** YYYY-MM-DD, company calendar. */
  dueDate: string;
  daysBefore: number;
  /** HH:mm, company time. */
  sendTime: string;
  timeZone: string;
}): boolean {
  if (companyDay(input.now, input.timeZone) > input.dueDate) return false;
  const opens = zonedToInstant(
    addLocalDays(input.dueDate, -input.daysBefore),
    input.sendTime,
    input.timeZone,
  );
  return opens !== null && input.now.getTime() >= opens.getTime();
}
