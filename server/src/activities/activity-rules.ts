/**
 * The rules of what each activity type may carry (plan 14, section 4), and the
 * turn of a company-local date and time into the instant stored. Pure; every
 * failure is a message on one field, which the service throws as a 400.
 */
import {
  ACTIVITY_FUTURE_TOLERANCE_MS,
  ACTIVITY_MIN_YEAR,
} from '../common/constants';
import { parseLocalDate, zonedToInstant } from '../common/company-time';
import type { ActivityType } from '../generated/prisma/client';

export const MSG_BAD_DATE = 'Enter a valid date';
export const MSG_FUTURE = 'Choose a time that has already passed';
export const MSG_NEEDS_DATE = 'Enter the date';
export const MSG_NEEDS_TIME = 'Enter the time';
export const MSG_NOTE_NO_SUBJECT = 'A note has no subject';
export const MSG_CALL_NO_SUBJECT = 'A call has no subject';
export const MSG_WHATSAPP_NO_SUBJECT = 'A WhatsApp message has no subject';
export const MSG_NOTE_NO_DATE = 'A note has no date';
export const MSG_NOTE_NO_TIME = 'A note has no time';

export type RuleField = 'subject' | 'date' | 'time';
export type RuleFailure = { field: RuleField; message: string };

/** Types that take a subject. */
export function hasSubject(type: ActivityType): boolean {
  switch (type) {
    case 'MEETING':
    case 'EMAIL':
      return true;
    case 'NOTE':
    case 'CALL':
    case 'WHATSAPP':
      return false;
    default: {
      const unreachable: never = type;
      return unreachable;
    }
  }
}

/** A note happened when it was saved; every other type carries its own time. */
export function hasOwnTime(type: ActivityType): boolean {
  return type !== 'NOTE';
}

function noSubjectMessage(type: ActivityType): string {
  switch (type) {
    case 'NOTE':
      return MSG_NOTE_NO_SUBJECT;
    case 'WHATSAPP':
      return MSG_WHATSAPP_NO_SUBJECT;
    case 'CALL':
    case 'MEETING':
    case 'EMAIL':
      return MSG_CALL_NO_SUBJECT;
    default: {
      const unreachable: never = type;
      return unreachable;
    }
  }
}

/** A subject on a type without one; null (no subject) is always fine. */
function subjectFailure(
  type: ActivityType,
  subject: string | null | undefined,
): RuleFailure | null {
  if (subject === undefined || subject === null || hasSubject(type)) {
    return null;
  }
  return { field: 'subject', message: noSubjectMessage(type) };
}

/**
 * `date` and `time` to an instant: an impossible date or one before 2000 is
 * refused on `date`, more than a minute ahead of `now` on `time`.
 */
export function resolveInstant(
  date: string,
  time: string,
  timeZone: string,
  now: Date,
): { at: Date } | { failure: RuleFailure } {
  const day = parseLocalDate(date);
  if (day === null || day.year < ACTIVITY_MIN_YEAR) {
    return { failure: { field: 'date', message: MSG_BAD_DATE } };
  }
  const at = zonedToInstant(date, time, timeZone);
  if (at === null) {
    return { failure: { field: 'time', message: MSG_BAD_DATE } };
  }
  if (at.getTime() > now.getTime() + ACTIVITY_FUTURE_TOLERANCE_MS) {
    return { failure: { field: 'time', message: MSG_FUTURE } };
  }
  return { at };
}

export type NewActivityInput = {
  type: ActivityType;
  subject: string | null | undefined;
  date: string | undefined;
  time: string | undefined;
};

/** Checks a new activity; `at` is when it happened. */
export function checkNewActivity(
  input: NewActivityInput,
  timeZone: string,
  now: Date,
): { at: Date } | { failure: RuleFailure } {
  const bad = subjectFailure(input.type, input.subject);
  if (bad !== null) return { failure: bad };
  if (!hasOwnTime(input.type)) {
    if (input.date !== undefined) {
      return { failure: { field: 'date', message: MSG_NOTE_NO_DATE } };
    }
    if (input.time !== undefined) {
      return { failure: { field: 'time', message: MSG_NOTE_NO_TIME } };
    }
    return { at: now };
  }
  if (input.date === undefined) {
    return { failure: { field: 'date', message: MSG_NEEDS_DATE } };
  }
  if (input.time === undefined) {
    return { failure: { field: 'time', message: MSG_NEEDS_TIME } };
  }
  return resolveInstant(input.date, input.time, timeZone, now);
}

export type ActivityEdit = {
  subject: string | null | undefined;
  date: string | undefined;
  time: string | undefined;
};

/**
 * Checks an edit of an activity of `type`. `at` is the new time, or null when
 * `date` and `time` were not sent. They come together or not at all.
 */
export function checkActivityEdit(
  type: ActivityType,
  edit: ActivityEdit,
  timeZone: string,
  now: Date,
): { at: Date | null } | { failure: RuleFailure } {
  const bad = subjectFailure(type, edit.subject);
  if (bad !== null) return { failure: bad };
  if (!hasOwnTime(type)) {
    if (edit.date !== undefined) {
      return { failure: { field: 'date', message: MSG_NOTE_NO_DATE } };
    }
    if (edit.time !== undefined) {
      return { failure: { field: 'time', message: MSG_NOTE_NO_TIME } };
    }
    return { at: null };
  }
  if (edit.date === undefined && edit.time === undefined) return { at: null };
  if (edit.date === undefined) {
    return { failure: { field: 'date', message: MSG_NEEDS_DATE } };
  }
  if (edit.time === undefined) {
    return { failure: { field: 'time', message: MSG_NEEDS_TIME } };
  }
  return resolveInstant(edit.date, edit.time, timeZone, now);
}
