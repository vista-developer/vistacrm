import { ReminderDispatcherService } from './reminder-dispatcher.service';
import type { TakenEvent } from './reminder-dispatch';

jest.mock('../users/users.service', () => ({
  UsersService: class UsersService {},
}));
jest.mock('../contacts/contacts.service', () => ({
  ContactsService: class ContactsService {},
}));
jest.mock('../mail/mail.service', () => ({
  MailService: class MailService {},
}));

const EVENT: TakenEvent = {
  id: 'e1',
  companyId: 'co',
  ruleId: 'r1',
  ruleVersion: 1,
  subject: 'DOCUMENT_REQUEST',
  subjectId: 'q1',
  recipientId: null,
  contactId: 'ct1',
  channel: 'EMAIL',
  fireAt: new Date('2027-02-08T05:00:00.000Z'),
  groupKey: null,
  dedupeKey: 'k',
  attempts: 0,
  sendStartedAt: null,
};

function build(stillOpen: boolean | null) {
  const tx = {
    $executeRaw: jest.fn(() => Promise.resolve(1)),
    reminderEvent: {
      findFirst: jest.fn(() => Promise.resolve(null)),
      updateMany: jest.fn(() => Promise.resolve({ count: 1 })),
    },
  };
  const prisma = {
    company: {
      findUniqueOrThrow: jest.fn(() =>
        Promise.resolve({ timezone: 'Asia/Dubai' }),
      ),
    },
    $transaction: (fn: (t: typeof tx) => Promise<unknown>) => fn(tx),
  };
  const hook = jest.fn(() => Promise.resolve(stillOpen === true));
  const registry = {
    find: () => (stillOpen === null ? {} : { stillOpen: hook }),
  };
  const service = new ReminderDispatcherService(
    prisma as never,
    {} as never,
    registry as never,
    {} as never,
    {} as never,
    {} as never,
    [] as never,
    {} as never,
  );
  const start = (): Promise<string> =>
    (
      service as unknown as {
        markSendStarted(e: TakenEvent): Promise<string>;
      }
    ).markSendStarted(EVENT);
  return { start, tx, hook };
}

describe('markSendStarted and the subject hook (S1)', () => {
  it('starts the send while the request is still open', async () => {
    const b = build(true);
    expect(await b.start()).toBe('STARTED');
    expect(b.hook).toHaveBeenCalledWith(b.tx, 'q1', 'co');
    expect(b.tx.reminderEvent.updateMany).toHaveBeenCalledTimes(1);
  });

  it('is stale, and marks nothing, when the request closed meanwhile', async () => {
    const b = build(false);
    expect(await b.start()).toBe('STALE');
    expect(b.tx.reminderEvent.updateMany).not.toHaveBeenCalled();
  });

  it('does not need a hook (payments)', async () => {
    const b = build(null);
    expect(await b.start()).toBe('STARTED');
  });
});
