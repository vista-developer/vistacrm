/**
 * The pure rules of the automatic follow-up plan (plan 15, 5.4 and 5.5): one
 * date rule, and the decision of what a status change does to the plan.
 * Dates are company calendar days (`YYYY-MM-DD`); nothing here reads the
 * database or the clock.
 */
import { FOLLOW_UP_ALL_DAY_TIME } from '../common/constants';
import {
  addLocalDays,
  companyDay,
  isoWeekday,
  zonedToInstant,
} from '../common/company-time';
import type { LeadStatus } from '../generated/prisma/client';
import type { PlanStartStatus } from '../settings/follow-up-plan';

const MAX_SKIP = 7;

/** Moves a date forward past the weekdays that are off. */
function skipDaysOff(date: string, daysOff: readonly number[]): string {
  let day = date;
  // All seven days off is refused by the setting; the cap keeps it finite anyway.
  for (let i = 0; i < MAX_SKIP && daysOff.includes(isoWeekday(day)); i += 1) {
    day = addLocalDays(day, 1);
  }
  return day;
}

/**
 * The single date rule. For each step in order: take the later of its own date
 * and the day after `after`; while that is a day off, move on one day; that
 * date is the new `after` for the next step. Two steps never share a day, none
 * lands on a day off, and a date never moves earlier.
 */
export function spaceDates(
  dates: readonly string[],
  after: string,
  daysOff: readonly number[],
): string[] {
  const result: string[] = [];
  let previous = after;
  for (const own of dates) {
    const floor = addLocalDays(previous, 1);
    const wanted = own > floor ? own : floor;
    const placed = skipDaysOff(wanted, daysOff);
    result.push(placed);
    previous = placed;
  }
  return result;
}

/** The dates of a plan that starts on `start`: day number added, then spaced. */
export function startDates(
  start: string,
  stepDays: readonly number[],
  daysOff: readonly number[],
): string[] {
  return spaceDates(
    stepDays.map((day) => addLocalDays(start, day)),
    start,
    daysOff,
  );
}

/**
 * What the waiting steps show while the current step is overdue, and what
 * finishing it today would save: the same rule, after today or after the
 * current step's date if that is later.
 */
export function shownDates(
  waiting: readonly string[],
  currentDay: string,
  today: string,
  daysOff: readonly number[],
): string[] {
  return spaceDates(waiting, currentDay > today ? currentDay : today, daysOff);
}

/** The instant an all-day date is due: the end of the day, company time. */
export function allDayInstant(day: string, timeZone: string): Date {
  const instant = zonedToInstant(day, FOLLOW_UP_ALL_DAY_TIME, timeZone);
  if (instant === null) throw new RangeError('Invalid calendar date');
  return instant;
}

/** The company day a stored due instant falls on. */
export function dayOf(due: Date, timeZone: string): string {
  return companyDay(due, timeZone);
}

// --- start and stop (5.5) ----------------------------------------------------

export type PlanStopMode = 'DELETE' | 'CANCEL';
export type PlanStopWhy = 'STATUS' | 'BACK_TO_NEW';

export type PlanDecision =
  | { action: 'NONE' }
  | { action: 'START' }
  | { action: 'STOP'; mode: PlanStopMode; reason: PlanStopWhy };

export type PlanDecisionInput = {
  from: LeadStatus;
  to: LeadStatus;
  /** A plan has an open or waiting step. */
  running: boolean;
  enabled: boolean;
  startStatuses: readonly PlanStartStatus[];
};

function isStartStatus(
  status: LeadStatus,
  allowed: readonly PlanStartStatus[],
): boolean {
  switch (status) {
    case 'ATC':
    case 'CONTACTED':
      return allowed.includes(status);
    case 'NEW':
    case 'QUALIFIED':
    case 'UNQUALIFIED':
    case 'JUNK':
    case 'CONVERTED':
      return false;
    default: {
      const unreachable: never = status;
      return unreachable;
    }
  }
}

/**
 * What a change of a lead's status does to its plan. Only a New lead starts
 * one; moving between the ticked statuses changes nothing; New stops it and
 * deletes the unfinished steps; a closing status cancels them. Reopening from
 * a closed status starts nothing: only the button does.
 */
export function decidePlanChange(input: PlanDecisionInput): PlanDecision {
  const { from, to, running } = input;
  if (from === to) return { action: 'NONE' };
  switch (to) {
    case 'NEW':
      return running
        ? { action: 'STOP', mode: 'DELETE', reason: 'BACK_TO_NEW' }
        : { action: 'NONE' };
    case 'QUALIFIED':
    case 'UNQUALIFIED':
    case 'JUNK':
    case 'CONVERTED':
      return running
        ? { action: 'STOP', mode: 'CANCEL', reason: 'STATUS' }
        : { action: 'NONE' };
    case 'ATC':
    case 'CONTACTED':
      return from === 'NEW' &&
        !running &&
        input.enabled &&
        isStartStatus(to, input.startStatuses)
        ? { action: 'START' }
        : { action: 'NONE' };
    default: {
      const unreachable: never = to;
      return unreachable;
    }
  }
}

/** Statuses a plan can be started on by hand. */
export function canStartOn(status: LeadStatus): boolean {
  return status === 'NEW' || status === 'ATC' || status === 'CONTACTED';
}
