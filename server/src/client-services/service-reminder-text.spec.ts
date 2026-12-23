import type { CheckedItem } from '../reminders/reminder.types';
import {
  HIDDEN_CLIENT,
  dayWords,
  listLink,
  manyTitle,
  phaseOf,
  renderStaffMessage,
  singleTitle,
  staffLine,
  workLink,
} from './service-reminder-text';

type Phase = NonNullable<CheckedItem['phase']>;

function item(
  id: string,
  phase: Phase,
  days: number,
  extra: Partial<CheckedItem> = {},
): CheckedItem {
  return {
    eventId: id,
    role: 'ASSIGNEE',
    timing: 'DAYS_AT_TIME',
    offsetDays: null,
    grouped: true,
    sortKey: days,
    label: 'Service work',
    time: null,
    line: `line ${id}`,
    assignee: { id: 'u', name: 'Sara' },
    link: workLink(id),
    phase,
    days,
    title: singleTitle({ service: 'VAT', client: 'Acme', phase, days }),
    ...extra,
  };
}

describe('service reminder words', () => {
  it('finds the phase of a due day', () => {
    expect(phaseOf('2027-01-15', '2027-01-12')).toBe('BEFORE');
    expect(phaseOf('2027-01-12', '2027-01-12')).toBe('TODAY');
    expect(phaseOf('2027-01-09', '2027-01-12')).toBe('OVERDUE');
  });

  it('words the day by phase', () => {
    expect(dayWords('BEFORE', 3)).toBe('due in 3 days');
    expect(dayWords('BEFORE', 1)).toBe('due in 1 day');
    expect(dayWords('TODAY', 0)).toBe('due today');
    expect(dayWords('OVERDUE', 3)).toBe('3 days late');
    expect(dayWords('OVERDUE', 1)).toBe('1 day late');
  });

  it('writes the line for the assignee without a name', () => {
    expect(
      staffLine({
        assigneeName: null,
        assigneeInactive: false,
        service: 'VAT return filing',
        client: 'Acme Trading',
        period: 'Jan\u2013Mar 2027',
        phase: 'OVERDUE',
        days: 3,
        waitingForDocuments: false,
      }),
    ).toBe(
      'VAT return filing \u00b7 Acme Trading \u00b7 Jan\u2013Mar 2027 \u00b7 3 days late',
    );
  });

  it('puts the assignee first for a manager, and marks an inactive one', () => {
    const base = {
      assigneeName: 'Sara',
      service: 'VAT return filing',
      client: 'Acme Trading',
      period: 'Jan 2027',
      phase: 'OVERDUE' as const,
      days: 3,
      waitingForDocuments: false,
    };
    expect(staffLine({ ...base, assigneeInactive: false })).toMatch(
      /^Sara: VAT return filing/,
    );
    expect(staffLine({ ...base, assigneeInactive: true })).toMatch(
      /^Sara \(inactive\): /,
    );
  });

  it('hides a client the reader may not see, and says when work waits for documents', () => {
    const line = staffLine({
      assigneeName: null,
      assigneeInactive: false,
      service: 'Bookkeeping',
      client: HIDDEN_CLIENT,
      period: 'Jan 2027',
      phase: 'TODAY',
      days: 0,
      waitingForDocuments: true,
    });
    expect(line).toContain('a client');
    expect(line.endsWith('due today \u00b7 waiting for documents')).toBe(true);
  });

  it('titles one item', () => {
    expect(
      singleTitle({
        service: 'VAT return filing',
        client: 'Acme Trading',
        phase: 'TODAY',
        days: 0,
      }),
    ).toBe('VAT return filing for Acme Trading is due today');
    expect(
      singleTitle({ service: 'VAT', client: 'Acme', phase: 'BEFORE', days: 3 }),
    ).toBe('VAT for Acme is due in 3 days');
    expect(
      singleTitle({
        service: 'VAT',
        client: 'a client',
        phase: 'OVERDUE',
        days: 4,
      }),
    ).toBe('VAT for a client is 4 days late');
  });

  it('titles several items', () => {
    expect(
      manyTitle([
        { phase: 'TODAY', days: 0 },
        { phase: 'TODAY', days: 0 },
        { phase: 'TODAY', days: 0 },
      ]),
    ).toBe('3 pieces of work due today');
    expect(
      manyTitle([
        { phase: 'BEFORE', days: 3 },
        { phase: 'BEFORE', days: 3 },
      ]),
    ).toBe('2 pieces of work due in 3 days');
    expect(
      manyTitle([
        { phase: 'BEFORE', days: 3 },
        { phase: 'BEFORE', days: 7 },
      ]),
    ).toBe('2 pieces of work due soon');
    expect(
      manyTitle([
        { phase: 'TODAY', days: 0 },
        { phase: 'OVERDUE', days: 2 },
        { phase: 'OVERDUE', days: 5 },
        { phase: 'OVERDUE', days: 1 },
      ]),
    ).toBe('4 pieces of work: 1 due today, 3 late');
  });

  it('links the work for one item and the filtered list for several', () => {
    const one = renderStaffMessage([item('w1', 'TODAY', 0)], 'IN_APP');
    expect(one.link).toBe('/services?work=w1');
    expect(one.title).toBe('VAT for Acme is due today');
    expect(
      listLink([
        { phase: 'OVERDUE', days: 2 },
        { phase: 'BEFORE', days: 3 },
      ]),
    ).toBe('/services?due=OVERDUE,NEXT_7_DAYS');
    expect(
      listLink([
        { phase: 'OVERDUE', days: 2 },
        { phase: 'BEFORE', days: 9 },
      ]),
    ).toBe('/services?due=OVERDUE,NEXT_30_DAYS');
    expect(
      listLink([
        { phase: 'OVERDUE', days: 2 },
        { phase: 'OVERDUE', days: 5 },
      ]),
    ).toBe('/services?due=OVERDUE');
    expect(
      listLink([
        { phase: 'BEFORE', days: 3 },
        { phase: 'TODAY', days: 0 },
      ]),
    ).toBe('/services?due=NEXT_7_DAYS');
    expect(listLink([{ phase: 'BEFORE', days: 8 }])).toBe(
      '/services?due=NEXT_30_DAYS',
    );
  });

  it('lists a piece of work once when two rules fire for the same person', () => {
    const own = item('w1', 'OVERDUE', 7, { role: 'ASSIGNEE' });
    const asAdmin = item('w1', 'OVERDUE', 7, {
      role: 'ADMINS',
      eventId: 'other',
      line: 'Sara: VAT',
    });
    const message = renderStaffMessage([asAdmin, own], 'IN_APP');
    expect(message.lines).toEqual([own.line]);
    expect(message.link).toBe('/services?work=w1');
    expect(message.title).toBe(own.title);
  });

  it('limits the lines per channel and counts the rest', () => {
    const many = Array.from({ length: 8 }, (_, i) =>
      item(`w${i}`, 'TODAY', 0, { sortKey: i }),
    );
    const app = renderStaffMessage(many, 'IN_APP');
    expect(app.lines).toHaveLength(5);
    expect(app.more).toBe(3);
    expect(app.title).toBe('8 pieces of work due today');
    expect(app.link).toBe('/services?due=NEXT_7_DAYS');
    const mail = renderStaffMessage(many, 'EMAIL');
    expect(mail.lines).toHaveLength(8);
    expect(mail.more).toBe(0);
  });
});
