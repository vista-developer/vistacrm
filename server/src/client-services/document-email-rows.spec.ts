import type { DocumentEventHistory } from '../reminders/reminder-history.service';
import {
  documentEmailRows,
  firstEmailRow,
  nextPlannedAt,
  skipNote,
} from './document-email-rows';

const ZONE = 'Asia/Dubai';
const request = {
  id: 'q1',
  requestedAt: new Date('2027-02-03T06:00:00Z'),
  emailStartedAt: new Date('2027-02-03T06:00:01Z') as Date | null,
  emailedAt: new Date('2027-02-03T06:00:02Z') as Date | null,
  emailError: null as string | null,
  contactCount: 2,
};

type Fact = DocumentEventHistory['events'][number];
const fact = (extra: Partial<Fact>): Fact => ({
  documentRequestId: 'q1',
  fireAt: new Date('2027-02-06T05:00:00Z'),
  sentAt: null,
  status: 'PENDING',
  skipReason: null,
  started: false,
  lastError: null,
  ...extra,
});

describe('firstEmailRow', () => {
  it('is sent with the time it went out and the contact count only', () => {
    const row = firstEmailRow(request);
    expect(row).toEqual({
      kind: 'DOCUMENT_REQUEST',
      state: 'SENT',
      at: '2027-02-03T06:00:02.000Z',
      contacts: 2,
      note: null,
    });
  });

  it.each([
    [
      { emailedAt: null, emailStartedAt: null, emailError: 'MAIL_OFF' },
      'SKIPPED',
      'Email is not set up',
    ],
    [
      { emailedAt: null, emailStartedAt: null, emailError: 'NOT_SENT' },
      'NOT_DELIVERED',
      'Not sent. It can be sent again',
    ],
    [
      { emailedAt: null, emailStartedAt: null, emailError: 'NO_CONTACTS' },
      'NOT_DELIVERED',
      'Nobody at this client can be asked. Add a contact, then send it again',
    ],
    [
      { emailedAt: null, emailError: 'REFUSED' },
      'NOT_DELIVERED',
      'Could not be delivered',
    ],
    [
      { emailedAt: null, emailError: 'MAIL_UNKNOWN' },
      'NOT_DELIVERED',
      'May not have arrived',
    ],
  ])('words %j', (change, state, note) => {
    expect(firstEmailRow({ ...request, ...change })).toMatchObject({
      state,
      note,
    });
  });
});

describe('documentEmailRows', () => {
  it('groups a day, keeps the best state, counts contacts and sorts newest first', () => {
    const rows = documentEmailRows({
      requests: [request],
      timeZone: ZONE,
      history: {
        daily: false,
        events: [
          fact({ status: 'SENT', sentAt: new Date('2027-02-06T05:00:05Z') }),
          fact({ status: 'SENT', sentAt: new Date('2027-02-06T05:00:06Z') }),
          fact({
            fireAt: new Date('2027-02-10T05:00:00Z'),
            status: 'SKIPPED',
            skipReason: 'SUBJECT_CLOSED',
          }),
        ],
      },
    });
    expect(rows.map((row) => [row.kind, row.state, row.contacts])).toEqual([
      ['DOCUMENT_REMINDER', 'SKIPPED', 1],
      ['DOCUMENT_REMINDER', 'SENT', 2],
      ['DOCUMENT_REQUEST', 'SENT', 2],
    ]);
    expect(rows[0]?.note).toBe('Work moved on before the reminder');
    expect(JSON.stringify(rows)).not.toMatch(/@|name/i);
  });

  it('lists only the next planned email in every-day mode', () => {
    const rows = documentEmailRows({
      requests: [],
      timeZone: ZONE,
      history: {
        daily: true,
        events: [
          fact({ fireAt: new Date('2027-02-07T05:00:00Z') }),
          fact({ fireAt: new Date('2027-02-08T05:00:00Z') }),
          fact({ fireAt: new Date('2027-02-09T05:00:00Z') }),
        ],
      },
    });
    expect(rows).toHaveLength(1);
    expect(rows[0]?.at).toBe('2027-02-07T05:00:00.000Z');
  });

  it('shows a started but unrecorded email as possibly not arrived', () => {
    const rows = documentEmailRows({
      requests: [],
      timeZone: ZONE,
      history: { daily: false, events: [fact({ started: true })] },
    });
    expect(rows[0]).toMatchObject({
      state: 'NOT_DELIVERED',
      note: 'May not have arrived',
    });
  });
});

describe('nextPlannedAt and skipNote', () => {
  it('finds the earliest planned, untouched email after now for one request', () => {
    const history: DocumentEventHistory = {
      daily: false,
      events: [
        fact({ fireAt: new Date('2027-02-10T05:00:00Z') }),
        fact({ fireAt: new Date('2027-02-06T05:00:00Z') }),
        fact({ fireAt: new Date('2027-02-04T05:00:00Z'), started: true }),
        fact({
          fireAt: new Date('2027-02-05T05:00:00Z'),
          documentRequestId: 'q2',
        }),
      ],
    };
    expect(
      nextPlannedAt(history, 'q1', new Date('2027-02-04T00:00:00Z')),
    ).toEqual(new Date('2027-02-06T05:00:00Z'));
    expect(
      nextPlannedAt(history, 'q1', new Date('2027-03-01T00:00:00Z')),
    ).toBeNull();
  });

  it('has words for the document skips', () => {
    expect(skipNote('NO_DOCUMENT')).toBe('The first request did not go out');
    expect(skipNote('ALREADY_TODAY')).toBe('Already emailed today');
    expect(skipNote(null)).toBeNull();
  });
});
