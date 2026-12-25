import type { AutoProformaReason } from '../generated/prisma/client';
import {
  autoView,
  chooseRecipients,
  chooseSender,
  endStatusOf,
  mailOutcome,
  nameFor,
  nextRunAfter,
  reasonInfo,
} from './auto-proforma-rules';

const NOW = new Date('2026-12-21T10:00:00.000Z');
const MIN = 60_000;

const REASONS: AutoProformaReason[] = [
  'STAFF',
  'ALREADY_PAID',
  'ALREADY_SENT',
  'ZERO_TOTAL',
  'DEAL_CLOSED',
  'PAID_BEFORE_EMAIL',
  'ALREADY_DRAFT',
  'NO_WAY_TO_PAY',
  'NUMBERING',
  'MAKE_FAILED',
  'NO_RECIPIENT',
  'MAIL_OFF',
  'MAIL_FAILED',
  'MAIL_UNKNOWN',
];

describe('nextRunAfter', () => {
  it('waits 1, 5, 15 and 60 minutes, then gives up on the fifth failure', () => {
    const wait = (attempts: number): number | null => {
      const at = nextRunAfter(attempts, NOW);
      return at === null ? null : (at.getTime() - NOW.getTime()) / MIN;
    };
    expect([1, 2, 3, 4, 5].map(wait)).toEqual([1, 5, 15, 60, null]);
    expect(wait(6)).toBeNull();
  });
});

describe('reasons', () => {
  it('every reason has a status that the table CHECK allows', () => {
    const done = REASONS.filter((reason) => endStatusOf(reason) === 'DONE');
    expect(done).toEqual([
      'STAFF',
      'ALREADY_PAID',
      'ALREADY_SENT',
      'ZERO_TOTAL',
      'DEAL_CLOSED',
      'PAID_BEFORE_EMAIL',
    ]);
  });

  it('rings the bell, with words, exactly when a person has to act', () => {
    for (const reason of REASONS) {
      const info = reasonInfo(reason, { hasDraft: true });
      if (info.bell) expect(info.words).not.toBeNull();
    }
    const quiet = REASONS.filter(
      (reason) => !reasonInfo(reason, { hasDraft: false }).bell,
    );
    expect(quiet).toEqual([
      'STAFF',
      'ALREADY_PAID',
      'ZERO_TOTAL',
      'DEAL_CLOSED',
      'PAID_BEFORE_EMAIL',
    ]);
  });

  it('a failed make reads differently with and without a draft', () => {
    expect(reasonInfo('MAKE_FAILED', { hasDraft: true }).words).not.toBe(
      reasonInfo('MAKE_FAILED', { hasDraft: false }).words,
    );
  });

  it('shows the words only for a finished job', () => {
    const pending = autoView(
      { status: 'PENDING', reason: null, emailedAt: null },
      { hasDraft: false },
    );
    expect(pending).toEqual({
      status: 'PENDING',
      message: null,
      emailedAt: null,
    });
    const stuck = autoView(
      { status: 'NEEDS_ATTENTION', reason: 'MAIL_OFF', emailedAt: null },
      { hasDraft: true },
    );
    expect(stuck.message).toBe(
      reasonInfo('MAIL_OFF', { hasDraft: true }).words,
    );
  });
});

describe('mailOutcome', () => {
  const err = (fields: Record<string, unknown>): Error =>
    Object.assign(new Error('x'), fields);

  it.each([
    ['a 550 reply', err({ responseCode: 550 }), 'REFUSED'],
    ['a permanent flag', err({ permanent: true }), 'REFUSED'],
    ['a 451 reply', err({ responseCode: 451 }), 'NOT_SENT'],
    ['a refused connection', err({ code: 'ECONNREFUSED' }), 'NOT_SENT'],
    ['a DNS failure', err({ code: 'ENOTFOUND' }), 'NOT_SENT'],
    ['a sign-in failure', err({ code: 'EAUTH' }), 'NOT_SENT'],
    [
      'a 535 sign-in refusal, as nodemailer reports it',
      err({
        code: 'EAUTH',
        responseCode: 535,
        response: '535 5.7.8 Authentication failed',
        command: 'AUTH PLAIN',
        permanent: true,
      }),
      'NOT_SENT',
    ],
    [
      'a TLS failure carrying a 5xx reply',
      err({ code: 'ETLS', responseCode: 554, permanent: true }),
      'NOT_SENT',
    ],
    [
      'a refused connection with the original code only',
      err({ code: 'ESOCKET', originalCode: 'ECONNREFUSED' }),
      'NOT_SENT',
    ],
    [
      'every recipient rejected',
      err({ code: 'EENVELOPE', responseCode: 550, command: 'RCPT TO' }),
      'REFUSED',
    ],
    [
      'a connect timeout',
      err({ code: 'ETIMEDOUT', timeoutType: 'CONNECT_TIMEOUT' }),
      'NOT_SENT',
    ],
    [
      'a connection closed in the middle',
      err({ code: 'ECONNECTION', command: 'CONN' }),
      'UNKNOWN',
    ],
    [
      'a socket timeout',
      err({ code: 'ETIMEDOUT', timeoutType: 'SOCKET_TIMEOUT' }),
      'UNKNOWN',
    ],
    ['a plain error', new Error('boom'), 'UNKNOWN'],
    ['something that is not an error', 'boom', 'UNKNOWN'],
  ])('%s is %s', (_name, error, expected) => {
    expect(mailOutcome(error)).toBe(expected);
  });
});

describe('recipients and sender', () => {
  const a = { id: 'a', name: 'Ann', email: 'a@x.test' };
  const b = { id: 'b', name: 'Bo', email: 'b@x.test' };

  it('uses the contacts the quotation went to, in order, else the primary, else nobody', () => {
    expect(chooseRecipients([b, a], a)).toEqual([b, a]);
    expect(chooseRecipients([], a)).toEqual([a]);
    expect(chooseRecipients([], null)).toEqual([]);
  });

  it('greets the primary contact when among the recipients, else the first', () => {
    expect(nameFor([b, a], 'a')).toBe('Ann');
    expect(nameFor([b, a], 'zzz')).toBe('Bo');
    expect(nameFor([], null)).toBe('');
  });

  it('signs as the quotation sender, then the deal owner, then the company', () => {
    const sender = { name: 'S', email: 's@x.test', isActive: true };
    const owner = { name: 'O', email: 'o@x.test', isActive: true };
    const company = { name: 'Firm', email: 'f@x.test' };
    expect(chooseSender(sender, owner, company).name).toBe('S');
    expect(
      chooseSender({ ...sender, isActive: false }, owner, company).name,
    ).toBe('O');
    expect(chooseSender(null, { ...owner, isActive: false }, company)).toEqual({
      name: 'Firm',
      email: 'f@x.test',
      signature: null,
    });
    expect(
      chooseSender({ ...sender, emailSignature: 'Direct: 050' }, owner, company)
        .signature,
    ).toBe('Direct: 050');
  });
});
