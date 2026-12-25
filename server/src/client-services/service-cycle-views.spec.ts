import {
  canSendAgain,
  clientServiceActions,
  toCard,
  toDetail,
  type WorkRow,
  type WorkViewContext,
} from './service-cycle-views';

function row(change: Partial<WorkRow> = {}): WorkRow {
  return {
    id: 'w1',
    clientServiceId: 'cs1',
    accountId: 'a1',
    status: 'IN_PROGRESS',
    periodStart: new Date('2027-01-01T00:00:00.000Z'),
    periodEnd: new Date('2027-01-31T00:00:00.000Z'),
    dueDate: new Date('2027-02-15T00:00:00.000Z'),
    dueSetByHand: false,
    referenceNumber: null,
    note: null,
    skipReason: null,
    completedOn: null,
    statusChangedAt: new Date('2027-01-02T00:00:00.000Z'),
    createdAt: new Date('2027-01-01T00:00:00.000Z'),
    updatedAt: new Date('2027-01-03T00:00:00.000Z'),
    service: { id: 's1', name: 'Bookkeeping' },
    assignee: { id: 'u1', name: 'Asha', isActive: true, avatar: null },
    completedBy: null,
    clientService: { frequency: 'MONTHLY', status: 'ACTIVE' },
    account: { status: 'ACTIVE', archivedAt: null },
    documentRequests: [],
    _count: { attachments: 0 },
    ...change,
  };
}

const ctx = (change: Partial<WorkViewContext> = {}): WorkViewContext => ({
  today: '2027-02-10',
  clientNames: new Map([['a1', 'Acme Trading']]),
  canMove: true,
  canAssign: true,
  canSend: true,
  timeZone: 'Asia/Dubai',
  ...change,
});

describe('toCard', () => {
  it('shows the client name only when the reader may see the company', () => {
    expect(toCard(row(), ctx()).client).toEqual({
      id: 'a1',
      name: 'Acme Trading',
    });
    expect(toCard(row(), ctx({ clientNames: new Map() })).client).toEqual({
      id: 'a1',
      name: null,
    });
  });

  it('flags open work past its due day from the company today', () => {
    expect(toCard(row(), ctx()).overdue).toBe(false);
    expect(toCard(row(), ctx({ today: '2027-02-16' })).overdue).toBe(true);
    expect(
      toCard(row({ status: 'DONE' }), ctx({ today: '2027-02-16' })).overdue,
    ).toBe(false);
  });

  it("follows the reader's capabilities and never offers a due change on finished work", () => {
    expect(toCard(row(), ctx()).actions).toEqual({
      move: true,
      assign: true,
      changeDue: true,
      ask: true,
    });
    expect(
      toCard(row(), ctx({ canMove: true, canAssign: false })).actions,
    ).toEqual({ move: true, assign: false, changeDue: false, ask: true });
    expect(toCard(row({ status: 'SKIPPED' }), ctx()).actions.changeDue).toBe(
      false,
    );
  });

  it('only says whether there is a note on the card, the text on the detail', () => {
    const noted = row({ note: 'ask for the trade licence' });
    expect(toCard(noted, ctx()).hasNote).toBe(true);
    expect(JSON.stringify(toCard(noted, ctx()))).not.toContain('trade licence');
    expect(toDetail(noted, ctx()).note).toBe('ask for the trade licence');
  });
});

describe('files on work', () => {
  it('counts the files on the card and the detail, never their names', () => {
    const filed = row({ _count: { attachments: 3 } });
    expect(toCard(filed, ctx()).fileCount).toBe(3);
    expect(toDetail(filed, ctx()).fileCount).toBe(3);
    expect(toCard(row(), ctx()).fileCount).toBe(0);
  });
});

describe('clientServiceActions', () => {
  const all = { canCreate: true, canDelete: true, canAssign: true };
  it('offers pause only for active recurring services', () => {
    expect(
      clientServiceActions({ status: 'ACTIVE', frequency: 'MONTHLY' }, all)
        .pause,
    ).toBe(true);
    expect(
      clientServiceActions({ status: 'ACTIVE', frequency: 'ONE_TIME' }, all)
        .pause,
    ).toBe(false);
    expect(
      clientServiceActions({ status: 'PAUSED', frequency: 'MONTHLY' }, all)
        .pause,
    ).toBe(false);
  });

  it('offers resume for paused or ended recurring services', () => {
    for (const status of ['PAUSED', 'ENDED'] as const) {
      expect(
        clientServiceActions({ status, frequency: 'MONTHLY' }, all).resume,
      ).toBe(true);
    }
    expect(
      clientServiceActions({ status: 'ENDED', frequency: 'ONE_TIME' }, all)
        .resume,
    ).toBe(false);
  });

  it('offers nothing without the capability, nothing but assign and change while waiting', () => {
    expect(
      clientServiceActions(
        { status: 'ACTIVE', frequency: 'MONTHLY' },
        { canCreate: false, canDelete: false, canAssign: false },
      ),
    ).toEqual({
      change: false,
      assign: false,
      pause: false,
      resume: false,
      end: false,
    });
    expect(
      clientServiceActions({ status: 'ENDED', frequency: 'MONTHLY' }, all)
        .assign,
    ).toBe(false);
  });
});

describe('canSendAgain (B2)', () => {
  const waiting = (change: Partial<WorkRow> = {}): WorkRow =>
    row({ status: 'WAITING_DOCUMENTS', ...change });

  it('is offered only for waiting work of an active service and client', () => {
    expect(canSendAgain(waiting(), ctx())).toBe(true);
    expect(canSendAgain(row(), ctx())).toBe(false);
    expect(
      canSendAgain(
        waiting({ clientService: { frequency: 'MONTHLY', status: 'PAUSED' } }),
        ctx(),
      ),
    ).toBe(false);
    expect(
      canSendAgain(
        waiting({ account: { status: 'CHURNED', archivedAt: null } }),
        ctx(),
      ),
    ).toBe(false);
    expect(
      canSendAgain(
        waiting({ account: { status: 'ACTIVE', archivedAt: new Date() } }),
        ctx(),
      ),
    ).toBe(false);
    expect(canSendAgain(waiting(), ctx({ canSend: false }))).toBe(false);
  });
});
