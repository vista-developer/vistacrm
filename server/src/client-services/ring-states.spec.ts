import { addLocalDays } from '../common/company-time';
import {
  dueRange,
  OPEN_CYCLE_STATUSES,
  ringStates,
} from './service-cycle-rules';

describe('ringStates', () => {
  it('adds up to the open total', () => {
    const { states } = ringStates(
      { NOT_STARTED: 2, WAITING_DOCUMENTS: 1, IN_PROGRESS: 3, IN_REVIEW: 1 },
      { NOT_STARTED: 5, WAITING_DOCUMENTS: 4, IN_PROGRESS: 2, IN_REVIEW: 6 },
    );
    expect(states).toEqual({
      late: 7,
      waitingDocuments: 4,
      inProgress: 8,
      notStarted: 5,
    });
    expect(
      states.late +
        states.waitingDocuments +
        states.inProgress +
        states.notStarted,
    ).toBe(7 + 4 + 8 + 5);
  });

  it('counts late work in every open status as late, not in the other three', () => {
    const { states, waitingDocumentsAll } = ringStates(
      { NOT_STARTED: 1, WAITING_DOCUMENTS: 1, IN_PROGRESS: 1, IN_REVIEW: 1 },
      {},
    );
    expect(states).toEqual({
      late: 4,
      waitingDocuments: 0,
      inProgress: 0,
      notStarted: 0,
    });
    expect(waitingDocumentsAll).toBe(1);
  });

  it('gives waitingDocumentsAll as late waiting plus waiting not late', () => {
    expect(
      ringStates({ WAITING_DOCUMENTS: 2 }, { WAITING_DOCUMENTS: 3 })
        .waitingDocumentsAll,
    ).toBe(5);
  });

  it('never counts closed work', () => {
    const { states } = ringStates(
      { DONE: 9, SKIPPED: 9 },
      { DONE: 9, SKIPPED: 9 },
    );
    expect(states).toEqual({
      late: 0,
      waitingDocuments: 0,
      inProgress: 0,
      notStarted: 0,
    });
  });

  it('has late equal to the summary overdue count (every open status before today)', () => {
    const late = { NOT_STARTED: 3, WAITING_DOCUMENTS: 2, IN_REVIEW: 4 };
    const overdueOfSummary = OPEN_CYCLE_STATUSES.reduce(
      (sum, status) => sum + (late[status as keyof typeof late] ?? 0),
      0,
    );
    expect(ringStates(late, {}).states.late).toBe(overdueOfSummary);
  });
});

describe('the ring splits at today exactly as the list filters do', () => {
  it('has due before today as OVERDUE and the rest as NEXT_30_DAYS or LATER', () => {
    const today = '2026-12-23';
    const overdue = dueRange('OVERDUE', today);
    const next = dueRange('NEXT_30_DAYS', today);
    const later = dueRange('LATER', today);
    const inRange = (
      range: { gte?: string; gt?: string; lte?: string; lt?: string },
      day: string,
    ): boolean =>
      (range.gte === undefined || day >= range.gte) &&
      (range.gt === undefined || day > range.gt) &&
      (range.lte === undefined || day <= range.lte) &&
      (range.lt === undefined || day < range.lt);
    for (let offset = -40; offset <= 80; offset += 1) {
      const day = addLocalDays(today, offset);
      const notLate = inRange(next, day) || inRange(later, day);
      expect(notLate).toBe(day >= today);
      expect(inRange(overdue, day)).toBe(day < today);
    }
  });
});
