/**
 * The rules of service work (plan 24, 5.3 and 5.6). Pure: the services load the
 * facts, this decides. Dates are `YYYY-MM-DD` company dates; there is no clock
 * and no time zone in here.
 */
import { addLocalDays, parseLocalDate } from '../common/company-time';
import type { ServiceOutcome } from '../common/constants';
import type {
  BillingInterval,
  ClientServiceStatus,
  Prisma,
  ServiceCycleStatus,
} from '../generated/prisma/client';
import { toDate } from '../sales-documents/dates';
import { dayAfter, periodEndOf } from '../sales-documents/period';

/** The statuses of work that is still to be done. */
export const OPEN_CYCLE_STATUSES = [
  'NOT_STARTED',
  'WAITING_DOCUMENTS',
  'IN_PROGRESS',
  'IN_REVIEW',
] as const satisfies readonly ServiceCycleStatus[];

/** The statuses that close a piece of work. */
export const CLOSED_CYCLE_STATUSES = [
  'DONE',
  'SKIPPED',
] as const satisfies readonly ServiceCycleStatus[];

/** The columns of the board, in order (Skipped is only in the list). */
export const BOARD_STATUSES = [
  'NOT_STARTED',
  'WAITING_DOCUMENTS',
  'IN_PROGRESS',
  'IN_REVIEW',
  'DONE',
] as const satisfies readonly ServiceCycleStatus[];

export function isOpenStatus(status: ServiceCycleStatus): boolean {
  switch (status) {
    case 'NOT_STARTED':
    case 'WAITING_DOCUMENTS':
    case 'IN_PROGRESS':
    case 'IN_REVIEW':
      return true;
    case 'DONE':
    case 'SKIPPED':
      return false;
    default: {
      const unreachable: never = status;
      return unreachable;
    }
  }
}

/** Words for a status in a message. */
export function statusLabel(status: ServiceCycleStatus): string {
  switch (status) {
    case 'NOT_STARTED':
      return 'Not started';
    case 'WAITING_DOCUMENTS':
      return 'Waiting for documents';
    case 'IN_PROGRESS':
      return 'In progress';
    case 'IN_REVIEW':
      return 'In review';
    case 'DONE':
      return 'Done';
    case 'SKIPPED':
      return 'Skipped';
    default: {
      const unreachable: never = status;
      return unreachable;
    }
  }
}

/** Open work past its due day (company calendar). Never stored. */
export function isOverdue(
  status: ServiceCycleStatus,
  dueDate: string,
  today: string,
): boolean {
  return isOpenStatus(status) && dueDate < today;
}

// --- periods and due dates -------------------------------------------------------

/**
 * The first period of a new service (Q4): the first day of the month that holds
 * the setup's start date for recurring work, the start date itself for one-time.
 */
export function defaultFirstPeriodStart(
  engagementStart: string,
  frequency: BillingInterval,
): string {
  return frequency === 'ONE_TIME'
    ? engagementStart
    : monthStart(engagementStart);
}

function monthStart(day: string): string {
  const parsed = parseLocalDate(day);
  if (parsed === null) throw new RangeError('Invalid calendar date');
  return `${String(parsed.year).padStart(4, '0')}-${String(parsed.month).padStart(2, '0')}-01`;
}

/** A date moved by calendar months, clamped to the last day of a short month. */
export function addMonthsClamped(day: string, months: number): string {
  const parsed = parseLocalDate(day);
  if (parsed === null) throw new RangeError('Invalid calendar date');
  const total = parsed.year * 12 + (parsed.month - 1) + months;
  const year = Math.floor(total / 12);
  const month = total % 12;
  const lastOfMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const date = new Date(
    Date.UTC(year, month, Math.min(parsed.day, lastOfMonth)),
  );
  return date.toISOString().slice(0, 10);
}

/**
 * When work is due: `months` calendar months after the anchor (the period's last
 * day, or its first day for one-time work), clamped to a short month, then
 * `days` more. 31 Dec plus 9 months is 30 Sep.
 */
export function dueDateOf(
  anchor: string,
  months: number,
  days: number,
): string {
  return addLocalDays(addMonthsClamped(anchor, months), days);
}

export type WorkPeriod = { periodStart: string; periodEnd: string | null };

/** The period that starts on `start`. Null end for one-time work. */
export function periodOf(
  start: string,
  frequency: BillingInterval,
): WorkPeriod {
  return { periodStart: start, periodEnd: periodEndOf(start, frequency) };
}

/** The date a rule counts from: the period's end, or its start for one-time work. */
export function dueAnchor(period: WorkPeriod): string {
  return period.periodEnd ?? period.periodStart;
}

export type PlannedWork = {
  sequence: number;
  periodStart: string;
  periodEnd: string | null;
  dueDate: string;
};

export type WorkPlan = {
  planned: PlannedWork[];
  /** What `ClientService.nextPeriodStart` becomes. */
  nextPeriodStart: string | null;
  /** True when the end date has passed and nothing more can be made. */
  ended: boolean;
};

export type WorkPlanInput = {
  status: ClientServiceStatus;
  assigned: boolean;
  frequency: BillingInterval;
  nextPeriodStart: string | null;
  latestSequence: number;
  endDate: string | null;
  today: string;
  leadDays: number;
  cap: number;
  dueMonthsAfter: number;
  dueDaysAfter: number;
};

/**
 * The work a client service is missing (Q5, Q7): none unless it is ACTIVE with
 * someone assigned. Each period starts where the last one ended, while its start
 * is no later than today plus the lead days and no later than the end date, at
 * most `cap` per run. Missed periods since the start are made too. One-time work
 * is one piece, after which nothing is next.
 */
export function planWork(input: WorkPlanInput): WorkPlan {
  const none: WorkPlan = {
    planned: [],
    nextPeriodStart: input.nextPeriodStart,
    ended: false,
  };
  if (
    input.status !== 'ACTIVE' ||
    !input.assigned ||
    input.nextPeriodStart === null
  ) {
    return none;
  }
  const horizon = addLocalDays(input.today, input.leadDays);
  const planned: PlannedWork[] = [];
  let start: string | null = input.nextPeriodStart;
  let sequence = input.latestSequence;
  while (start !== null && planned.length < input.cap) {
    if (start > horizon) break;
    if (input.endDate !== null && start > input.endDate) break;
    const period = periodOf(start, input.frequency);
    sequence += 1;
    planned.push({
      sequence,
      periodStart: period.periodStart,
      periodEnd: period.periodEnd,
      dueDate: dueDateOf(
        dueAnchor(period),
        input.dueMonthsAfter,
        input.dueDaysAfter,
      ),
    });
    start = period.periodEnd === null ? null : dayAfter(period.periodEnd);
  }
  const ended =
    input.endDate !== null &&
    input.endDate < input.today &&
    (start === null || start > input.endDate);
  return { planned, nextPeriodStart: start, ended };
}

/**
 * The start of the period that holds `date`, stepping from `anchor` (the first
 * day of a period). A date before the anchor gives the anchor. Used by resume,
 * so periods in the gap are never made.
 */
export function periodContaining(
  anchor: string,
  frequency: BillingInterval,
  date: string,
): string {
  if (date <= anchor) return anchor;
  let start = anchor;
  // A century of monthly periods; far more than a client service ever spans.
  for (let step = 0; step < 1200; step += 1) {
    const end = periodEndOf(start, frequency);
    if (end === null || date <= end) return start;
    start = dayAfter(end);
  }
  return start;
}

// --- touched work ----------------------------------------------------------------

export type TouchFacts = {
  status: ServiceCycleStatus;
  note: string | null;
  referenceNumber: string | null;
  dueSetByHand: boolean;
  /** At least one file is attached (plan 24, Part B). */
  hasFiles: boolean;
  /** At least one document request was made (plan 25, 5.12). */
  hasDocumentRequests: boolean;
};

/**
 * Work someone has started or written on, or attached a file to. A rule may
 * remove untouched work and never touched work.
 */
export function isTouched(work: TouchFacts): boolean {
  return (
    work.status !== 'NOT_STARTED' ||
    work.note !== null ||
    work.referenceNumber !== null ||
    work.dueSetByHand ||
    work.hasFiles ||
    work.hasDocumentRequests
  );
}

/** The words for a period in a message: "Jan 2027", "Jan–Mar 2027", "2027". */
export function periodLabel(start: string, end: string | null): string {
  const first = parseLocalDate(start);
  if (first === null) return start;
  if (end === null) return 'One-time';
  const last = parseLocalDate(end);
  if (last === null) return start;
  const names = [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'May',
    'Jun',
    'Jul',
    'Aug',
    'Sep',
    'Oct',
    'Nov',
    'Dec',
  ];
  const from = names[first.month - 1] ?? '';
  const to = names[last.month - 1] ?? '';
  if (first.year === last.year) {
    if (first.month === 1 && last.month === 12) return `${first.year}`;
    if (first.month === last.month) return `${from} ${first.year}`;
    return `${from}\u2013${to} ${first.year}`;
  }
  return `${from} ${first.year}\u2013${to} ${last.year}`;
}

// --- the status workflow -----------------------------------------------------------

export type MoveInput = {
  status: ServiceCycleStatus;
  completedOn?: string | null;
  referenceNumber?: string | null;
  skipReason?: string | null;
};

export type MoveProblem =
  | { kind: 'CONFLICT'; message: string }
  | { kind: 'FIELD'; field: string; message: string };

export type MovePatch = {
  status: ServiceCycleStatus;
  completedOn: string | null;
  /** True when the mover completes it: `completedById` is the actor. */
  completedByActor: boolean;
  skipReason: string | null;
  referenceNumber: string | null;
};

export type MoveCurrent = {
  status: ServiceCycleStatus;
  referenceNumber: string | null;
};

/**
 * Why a move cannot be made, or null (5.6). Any open status may move to any
 * other, in any order. Done takes a date up to today and an optional reference;
 * Skipped needs a reason; those fields are refused for other targets.
 */
export function moveProblem(
  current: MoveCurrent,
  input: MoveInput,
  today: string,
): MoveProblem | null {
  if (current.status === input.status) {
    return {
      kind: 'CONFLICT',
      message: `Already ${statusLabel(input.status)}`,
    };
  }
  const hasDate = input.completedOn !== undefined && input.completedOn !== null;
  const hasReference =
    input.referenceNumber !== undefined && input.referenceNumber !== null;
  const hasReason = input.skipReason !== undefined && input.skipReason !== null;
  switch (input.status) {
    case 'DONE': {
      if (hasReason) {
        return {
          kind: 'FIELD',
          field: 'skipReason',
          message: 'Only for Skipped',
        };
      }
      if (hasDate) {
        const day = input.completedOn ?? '';
        if (parseLocalDate(day) === null || day > today) {
          return {
            kind: 'FIELD',
            field: 'completedOn',
            message: 'Enter a date up to today',
          };
        }
      }
      return null;
    }
    case 'SKIPPED': {
      if (hasDate) {
        return {
          kind: 'FIELD',
          field: 'completedOn',
          message: 'Only for Done',
        };
      }
      if (hasReference) {
        return {
          kind: 'FIELD',
          field: 'referenceNumber',
          message: 'Only for Done',
        };
      }
      if (!hasReason || (input.skipReason ?? '').trim() === '') {
        return {
          kind: 'FIELD',
          field: 'skipReason',
          message: 'Say why it is not needed',
        };
      }
      return null;
    }
    case 'NOT_STARTED':
    case 'WAITING_DOCUMENTS':
    case 'IN_PROGRESS':
    case 'IN_REVIEW': {
      if (hasDate) {
        return {
          kind: 'FIELD',
          field: 'completedOn',
          message: 'Only for Done',
        };
      }
      if (hasReference) {
        return {
          kind: 'FIELD',
          field: 'referenceNumber',
          message: 'Only for Done',
        };
      }
      if (hasReason) {
        return {
          kind: 'FIELD',
          field: 'skipReason',
          message: 'Only for Skipped',
        };
      }
      return null;
    }
    default: {
      const unreachable: never = input.status;
      return unreachable;
    }
  }
}

/**
 * What a valid move writes. Reopening (from Done or Skipped to an open status)
 * clears the date, the person and the reason and keeps the reference number.
 */
export function movePatch(
  current: MoveCurrent,
  input: MoveInput,
  today: string,
): MovePatch {
  switch (input.status) {
    case 'DONE':
      return {
        status: 'DONE',
        completedOn: input.completedOn ?? today,
        completedByActor: true,
        skipReason: null,
        referenceNumber: input.referenceNumber ?? current.referenceNumber,
      };
    case 'SKIPPED':
      return {
        status: 'SKIPPED',
        completedOn: null,
        completedByActor: false,
        skipReason: (input.skipReason ?? '').trim(),
        referenceNumber: current.referenceNumber,
      };
    case 'NOT_STARTED':
    case 'WAITING_DOCUMENTS':
    case 'IN_PROGRESS':
    case 'IN_REVIEW':
      return {
        status: input.status,
        completedOn: null,
        completedByActor: false,
        skipReason: null,
        referenceNumber: current.referenceNumber,
      };
    default: {
      const unreachable: never = input.status;
      return unreachable;
    }
  }
}

// --- filters ---------------------------------------------------------------------

export const DUE_FILTERS = [
  'OVERDUE',
  'NEXT_7_DAYS',
  'NEXT_30_DAYS',
  'LATER',
] as const;
export type DueFilter = (typeof DUE_FILTERS)[number];

export type DueRange = { gte?: string; gt?: string; lte?: string; lt?: string };

/** The due dates a filter chooses, against the company's today. */
export function dueRange(filter: DueFilter, today: string): DueRange {
  switch (filter) {
    case 'OVERDUE':
      return { lt: today };
    case 'NEXT_7_DAYS':
      return { gte: today, lte: addLocalDays(today, 7) };
    case 'NEXT_30_DAYS':
      return { gte: today, lte: addLocalDays(today, 30) };
    case 'LATER':
      return { gt: addLocalDays(today, 30) };
    default: {
      const unreachable: never = filter;
      return unreachable;
    }
  }
}

// --- the dashboard ring (plan 26 A2) ----------------------------------------------

/** Open work counted by status. */
export type StatusCounts = Partial<Record<ServiceCycleStatus, number>>;

/** Open work split four ways; the four numbers add up to the open total. */
export type RingStates = {
  /** Any open status, due before today. */
  late: number;
  /** WAITING_DOCUMENTS, not late. */
  waitingDocuments: number;
  /** IN_PROGRESS or IN_REVIEW, not late. */
  inProgress: number;
  /** NOT_STARTED, not late. */
  notStarted: number;
};

/**
 * The ring's four states from two counts of open work by status: the work due
 * before today, and the work due today or later. `late` is every open status
 * in the first count (the Services list's `due=OVERDUE`); the other three are
 * the second count by status (the list's status filter with `due=NEXT_30_DAYS,LATER`).
 * `waitingDocumentsAll` is the list's status filter alone. Closed statuses
 * (Done, Skipped) are never counted.
 */
export function ringStates(
  lateByStatus: StatusCounts,
  notLateByStatus: StatusCounts,
): { states: RingStates; waitingDocumentsAll: number } {
  const of = (counts: StatusCounts, status: ServiceCycleStatus): number =>
    isOpenStatus(status) ? (counts[status] ?? 0) : 0;
  const late = OPEN_CYCLE_STATUSES.reduce(
    (sum, status) => sum + of(lateByStatus, status),
    0,
  );
  return {
    states: {
      late,
      waitingDocuments: of(notLateByStatus, 'WAITING_DOCUMENTS'),
      inProgress:
        of(notLateByStatus, 'IN_PROGRESS') + of(notLateByStatus, 'IN_REVIEW'),
      notStarted: of(notLateByStatus, 'NOT_STARTED'),
    },
    waitingDocumentsAll:
      of(lateByStatus, 'WAITING_DOCUMENTS') +
      of(notLateByStatus, 'WAITING_DOCUMENTS'),
  };
}

// --- end and resume --------------------------------------------------------------

/** 400 text when an end date is out of range, else null (5.8, 4.4). */
export function endDateProblem(
  endDate: string,
  serviceStart: string,
  today: string,
  maxDaysAhead: number,
): string | null {
  if (parseLocalDate(endDate) === null) return 'Enter a valid date';
  if (endDate < serviceStart || endDate > addLocalDays(today, maxDaysAhead)) {
    return 'Choose a date between the start and a year from today';
  }
  return null;
}

/** The first day of the work a resumed service has still to make. */
export function resumeAnchor(input: {
  nextPeriodStart: string | null;
  latestPeriodEnd: string | null;
  startDate: string;
}): string {
  if (input.nextPeriodStart !== null) return input.nextPeriodStart;
  if (input.latestPeriodEnd !== null) return dayAfter(input.latestPeriodEnd);
  return input.startDate;
}

/**
 * Of started (touched) work, the period that ends last: its last day, or its
 * first day for one-time work. A frequency change must start after `until`.
 */
export function latestStartedPeriod(
  periods: readonly { periodStart: string; periodEnd: string | null }[],
): { periodStart: string; periodEnd: string | null; until: string } | null {
  let best: {
    periodStart: string;
    periodEnd: string | null;
    until: string;
  } | null = null;
  for (const period of periods) {
    const until = period.periodEnd ?? period.periodStart;
    if (best === null || until > best.until) best = { ...period, until };
  }
  return best;
}

/**
 * The old frequency's periods a frequency change must still make (Q12): from
 * `nextPeriodStart`, every period that ends before `applyFrom` (one-time work
 * counts by its first day), whatever the lead window. A period that contains
 * `applyFrom` is not made. Insert-only, at most `cap`, never past the end date.
 */
export function periodsBefore(input: {
  frequency: BillingInterval;
  nextPeriodStart: string | null;
  latestSequence: number;
  applyFrom: string;
  endDate: string | null;
  dueMonthsAfter: number;
  dueDaysAfter: number;
  cap: number;
}): PlannedWork[] {
  const out: PlannedWork[] = [];
  let start = input.nextPeriodStart;
  let sequence = input.latestSequence;
  while (start !== null && out.length < input.cap) {
    if (input.endDate !== null && start > input.endDate) break;
    const period = periodOf(start, input.frequency);
    if (dueAnchor(period) >= input.applyFrom) break;
    sequence += 1;
    out.push({
      sequence,
      periodStart: period.periodStart,
      periodEnd: period.periodEnd,
      dueDate: dueDateOf(
        dueAnchor(period),
        input.dueMonthsAfter,
        input.dueDaysAfter,
      ),
    });
    start = period.periodEnd === null ? null : dayAfter(period.periodEnd);
  }
  return out;
}

/** A live service (not waiting, not ended) whose end date has passed: the job ends it. */
export function endedByDate(
  status: ClientServiceStatus,
  endDate: string | null,
  today: string,
): boolean {
  return (
    (status === 'ACTIVE' || status === 'PAUSED') &&
    endDate !== null &&
    endDate < today
  );
}

// --- outcomes (plan 26 B.5.2) ------------------------------------------------------

/** The facts an outcome is worked out from. Dates are company dates. */
export type OutcomeFacts = {
  status: ServiceCycleStatus;
  dueDate: string;
  completedOn: string | null;
};

/**
 * Where one piece of work stands against its due day: finished on or before it
 * (ON_TIME), finished after it (DONE_LATE), skipped, still open and not yet
 * past due (OPEN), or still open and past due (LATE_NOW). The same rules
 * `outcomeWhere` gives the lists, so a report cell equals its list's total.
 */
export function serviceOutcome(
  facts: OutcomeFacts,
  today: string,
): ServiceOutcome {
  switch (facts.status) {
    case 'DONE':
      return facts.completedOn !== null && facts.completedOn > facts.dueDate
        ? 'DONE_LATE'
        : 'ON_TIME';
    case 'SKIPPED':
      return 'SKIPPED';
    case 'NOT_STARTED':
    case 'WAITING_DOCUMENTS':
    case 'IN_PROGRESS':
    case 'IN_REVIEW':
      return facts.dueDate < today ? 'LATE_NOW' : 'OPEN';
    default: {
      const unreachable: never = facts.status;
      return unreachable;
    }
  }
}

/** Mirrored in client/src/types/index.ts. */
export type ServiceOutcomeCounts = {
  /** Work with a due date in the period, any status. */
  due: number;
  onTime: number;
  doneLate: number;
  skipped: number;
  open: number;
  lateNow: number;
  /** Whole percent onTime / (onTime + doneLate + lateNow), half up; null when that is 0. */
  onTimeRate: number | null;
};

export const NO_OUTCOMES: ServiceOutcomeCounts = {
  due: 0,
  onTime: 0,
  doneLate: 0,
  skipped: 0,
  open: 0,
  lateNow: 0,
  onTimeRate: null,
};

/** The on-time rate in whole percent, half up (integer maths, no float). */
export function onTimeRateOf(
  onTime: number,
  doneLate: number,
  lateNow: number,
): number | null {
  const judged = onTime + doneLate + lateNow;
  if (judged === 0) return null;
  return Math.floor((onTime * 200 + judged) / (judged * 2));
}

/** Counts of work by outcome; `due` is every piece given. */
export function outcomeCounts(
  rows: readonly OutcomeFacts[],
  today: string,
): ServiceOutcomeCounts {
  const counts = { ...NO_OUTCOMES };
  for (const row of rows) {
    counts.due += 1;
    const outcome = serviceOutcome(row, today);
    switch (outcome) {
      case 'ON_TIME':
        counts.onTime += 1;
        break;
      case 'DONE_LATE':
        counts.doneLate += 1;
        break;
      case 'SKIPPED':
        counts.skipped += 1;
        break;
      case 'OPEN':
        counts.open += 1;
        break;
      case 'LATE_NOW':
        counts.lateNow += 1;
        break;
      default: {
        const unreachable: never = outcome;
        return unreachable;
      }
    }
  }
  counts.onTimeRate = onTimeRateOf(
    counts.onTime,
    counts.doneLate,
    counts.lateNow,
  );
  return counts;
}

/**
 * The where-fragment of an outcome, for the lists' `outcomes` filter. Done on
 * time and done late compare two columns of the same row through a Prisma
 * field reference (`prisma.serviceCycle.fields.dueDate`); no raw SQL.
 */
export function outcomeWhere(
  outcome: ServiceOutcome,
  today: string,
  fields: { dueDate: Prisma.FieldRef<'ServiceCycle', 'DateTime'> },
): Prisma.ServiceCycleWhereInput {
  switch (outcome) {
    case 'ON_TIME':
      return { status: 'DONE', completedOn: { lte: fields.dueDate } };
    case 'DONE_LATE':
      return { status: 'DONE', completedOn: { gt: fields.dueDate } };
    case 'SKIPPED':
      return { status: 'SKIPPED' };
    case 'OPEN':
      return {
        status: { in: [...OPEN_CYCLE_STATUSES] },
        dueDate: { gte: toDate(today) },
      };
    case 'LATE_NOW':
      return {
        status: { in: [...OPEN_CYCLE_STATUSES] },
        dueDate: { lt: toDate(today) },
      };
    default: {
      const unreachable: never = outcome;
      return unreachable;
    }
  }
}
