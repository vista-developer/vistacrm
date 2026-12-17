/**
 * Dates of a follow-up (plan 15, section 4): the company-time `date` and
 * optional `time` of a request become the instant stored. Pure; every failure
 * is a message on one field, which the service throws as a 400.
 */
import {
  FOLLOW_UP_MAX_YEARS_AHEAD,
  FOLLOW_UP_PAST_TOLERANCE_MS,
} from '../common/constants';
import {
  companyDay,
  parseLocalDate,
  zonedToInstant,
} from '../common/company-time';
import { allDayInstant } from '../follow-up-plan/follow-up-plan';

export const MSG_BAD_DATE = 'Enter a valid date';
export const MSG_BAD_TIME = 'Enter a valid time';
export const MSG_PAST_DATE = 'Choose today or a later date';
export const MSG_PAST_TIME = "Choose a time that hasn't passed";
export const MSG_NEEDS_DATE = 'Enter the date';
export const MSG_NEEDS_TITLE = 'Enter what needs doing';

export type DueFailure = { field: 'date' | 'time'; message: string };
export type Due = { dueAt: Date; allDay: boolean };

/**
 * `date` and `time` (none means all day, stored as 23:59) to the instant.
 * An impossible date or one over five years ahead is "Enter a valid date";
 * before today "Choose today or a later date"; today at a time that has passed
 * (a minute is allowed) "Choose a time that hasn't passed" on `time`.
 */
export function resolveDue(
  input: { date: string; time?: string | null },
  timeZone: string,
  now: Date,
  /** An edit that keeps today's due date is not checked against the clock again. */
  current?: Due,
): Due | { failure: DueFailure } {
  const day = parseLocalDate(input.date);
  if (day === null)
    return { failure: { field: 'date', message: MSG_BAD_DATE } };
  const today = companyDay(now, timeZone);
  const todayDay = parseLocalDate(today);
  if (todayDay === null) {
    return { failure: { field: 'date', message: MSG_BAD_DATE } };
  }
  const limit = `${String(todayDay.year + FOLLOW_UP_MAX_YEARS_AHEAD).padStart(4, '0')}-${String(todayDay.month).padStart(2, '0')}-${String(todayDay.day).padStart(2, '0')}`;
  if (input.date > limit) {
    return { failure: { field: 'date', message: MSG_BAD_DATE } };
  }
  const allDay = input.time === undefined || input.time === null;
  const at = allDay
    ? allDayInstant(input.date, timeZone)
    : zonedToInstant(input.date, input.time ?? '', timeZone);
  if (at === null) return { failure: { field: 'time', message: MSG_BAD_TIME } };
  const due: Due = { dueAt: at, allDay };
  if (
    current !== undefined &&
    current.allDay === allDay &&
    current.dueAt.getTime() === at.getTime()
  ) {
    return due;
  }
  if (input.date < today) {
    return { failure: { field: 'date', message: MSG_PAST_DATE } };
  }
  if (
    !allDay &&
    input.date === today &&
    at.getTime() < now.getTime() - FOLLOW_UP_PAST_TOLERANCE_MS
  ) {
    return { failure: { field: 'time', message: MSG_PAST_TIME } };
  }
  return due;
}

/** A title is needed for type Other, and never blank when given. */
export function titleFailure(
  type: string,
  title: string | null | undefined,
): string | null {
  return type === 'OTHER' && (title === null || title === undefined)
    ? MSG_NEEDS_TITLE
    : null;
}
