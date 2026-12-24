/** The company days a dashboard is worked out from (plan 26). Pure; company time only. */
import { addLocalDays, companyDay } from '../common/company-time';
import {
  DASHBOARD_MONEY_MONTHS,
  type DashboardFunnelPeriod,
  type DashboardRankPeriod,
} from '../common/constants';
import { MSG_BAD_DATE } from '../common/created-range';
import { fieldError } from '../common/errors/field-error';
import { reportPeriod } from '../reports/report-period';

export type DashboardDays = {
  today: string;
  monthStart: string;
  lastMonthStart: string;
  lastMonthEnd: string;
  /** The same day of last month, or its last day when that month is shorter. */
  lastMonthSameDay: string;
};

function firstOfMonth(day: string): string {
  return `${day.slice(0, 8)}01`;
}

/** The first day of the month `back` months before the month of `day`. */
function firstOfMonthBack(day: string, back: number): string {
  let first = firstOfMonth(day);
  for (let step = 0; step < back; step += 1) {
    first = firstOfMonth(addLocalDays(first, -1));
  }
  return first;
}

/** Today in the company's zone, this month's first day and last month's first, last and same day. */
export function dashboardDays(now: Date, timeZone: string): DashboardDays {
  const today = companyDay(now, timeZone);
  const monthStart = firstOfMonth(today);
  const lastMonthEnd = addLocalDays(monthStart, -1);
  const lastMonthStart = firstOfMonth(lastMonthEnd);
  const dayOfMonth = Number(today.slice(8, 10));
  const lastMonthLength = Number(lastMonthEnd.slice(8, 10));
  return {
    today,
    monthStart,
    lastMonthStart,
    lastMonthEnd,
    lastMonthSameDay: addLocalDays(
      lastMonthStart,
      Math.min(dayOfMonth, lastMonthLength) - 1,
    ),
  };
}

/** The money chart's window: the first day of the month 11 months back, to company today. */
export function moneyWindow(today: string): { from: string; to: string } {
  return {
    from: firstOfMonthBack(today, DASHBOARD_MONEY_MONTHS - 1),
    to: today,
  };
}

/** The company dates of one of the funnel's fixed periods, both days included. */
export function funnelWindow(
  period: DashboardFunnelPeriod,
  days: DashboardDays,
): { from: string; to: string } {
  switch (period) {
    case 'THIS_MONTH':
      return { from: days.monthStart, to: days.today };
    case 'LAST_MONTH':
      return { from: days.lastMonthStart, to: days.lastMonthEnd };
    case 'LAST_3_MONTHS':
      return { from: firstOfMonthBack(days.today, 2), to: days.today };
    default: {
      const unreachable: never = period;
      return unreachable;
    }
  }
}

/**
 * The range of a desk table (plan 26 A2.12): both dates, or neither (company
 * today). Checked with the reports' rule: real dates, `to` not before `from`,
 * at most a year. Throws 400 on the field that is wrong.
 */
export function deskRange(
  range: { from?: string | undefined; to?: string | undefined },
  today: string,
): { from: string; to: string } {
  if (range.from === undefined && range.to === undefined) {
    return { from: today, to: today };
  }
  if (range.from === undefined) throw fieldError('from', MSG_BAD_DATE);
  if (range.to === undefined) throw fieldError('to', MSG_BAD_DATE);
  return reportPeriod({ from: range.from, to: range.to });
}

/** `day` moved by whole months; a day the target month does not have becomes its last day. */
export function addMonthsClamped(day: string, months: number): string {
  const index =
    Number(day.slice(0, 4)) * 12 + (Number(day.slice(5, 7)) - 1) + months;
  const year = Math.floor(index / 12);
  const month = (index % 12) + 1;
  const first = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-01`;
  const last = Number(addLocalDays(addLocalMonthStart(first), -1).slice(8, 10));
  const dayOfMonth = Math.min(Number(day.slice(8, 10)), last);
  return `${first.slice(0, 8)}${String(dayOfMonth).padStart(2, '0')}`;
}

/** The first day of the month after the month of `first`. */
function addLocalMonthStart(first: string): string {
  const index = Number(first.slice(0, 4)) * 12 + Number(first.slice(5, 7));
  const year = Math.floor(index / 12);
  const month = (index % 12) + 1;
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-01`;
}

export type RankWindow = {
  from: string;
  to: string;
  /** The same stretch of the period before, up to the same day. */
  previousFrom: string;
  previousTo: string;
};

/**
 * This quarter or this year so far, and the previous quarter or year to the
 * same day (31 May is compared with 28 Feb for a quarter). Company dates only.
 */
export function rankWindow(
  period: DashboardRankPeriod,
  today: string,
): RankWindow {
  switch (period) {
    case 'THIS_QUARTER': {
      const month = Number(today.slice(5, 7));
      const quarterFirstMonth = Math.floor((month - 1) / 3) * 3 + 1;
      const from = `${today.slice(0, 5)}${String(quarterFirstMonth).padStart(2, '0')}-01`;
      return {
        from,
        to: today,
        previousFrom: addMonthsClamped(from, -3),
        previousTo: addMonthsClamped(today, -3),
      };
    }
    case 'THIS_YEAR': {
      const from = `${today.slice(0, 4)}-01-01`;
      return {
        from,
        to: today,
        previousFrom: addMonthsClamped(from, -12),
        previousTo: addMonthsClamped(today, -12),
      };
    }
    default: {
      const unreachable: never = period;
      return unreachable;
    }
  }
}
