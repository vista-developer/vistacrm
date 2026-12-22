import { ConflictException } from '@nestjs/common';
import {
  assertCanCancel,
  assertCanClearPaid,
  assertCanEdit,
  assertCanMarkPaid,
  assertCanSend,
  proformaActions,
  proformaState,
  type MoneyFacts,
  type ProformaFacts,
  type ProformaPermissions,
} from './proforma-status';

const NONE: MoneyFacts = {
  paidByHand: false,
  paidOnline: false,
  processingOnline: false,
  quotationPaid: false,
  quotationProcessing: false,
};
const ALL: ProformaPermissions = {
  edit: true,
  delete: true,
  send: true,
  markPaid: true,
};

function facts(over: Partial<ProformaFacts> = {}): ProformaFacts {
  return {
    status: 'SENT',
    state: 'DUE',
    sending: false,
    zeroTotal: false,
    paidByHand: false,
    deal: { archived: false, stageType: 'OPEN' },
    ...over,
  };
}

describe('proformaState, period paid', () => {
  it('is PAID when the period it bills is paid, even past due', () => {
    expect(
      proformaState(
        {
          status: 'SENT',
          dueOn: '2020-01-01',
          money: { ...NONE, paidOnPeriod: true },
        },
        '2027-01-01',
      ),
    ).toBe('PAID');
  });

  it('keeps a draft a draft whatever the period holds', () => {
    expect(
      proformaState(
        {
          status: 'DRAFT',
          dueOn: '2020-01-01',
          money: { ...NONE, paidOnPeriod: true },
        },
        '2027-01-01',
      ),
    ).toBe('DRAFT');
  });
});

describe('proformaState', () => {
  const sent = (money: Partial<MoneyFacts>, dueOn = '2027-01-10') => ({
    status: 'SENT' as const,
    dueOn,
    money: { ...NONE, ...money },
  });

  it('maps the stored status and the dates', () => {
    expect(
      proformaState(
        { status: 'DRAFT', dueOn: '2020-01-01', money: NONE },
        '2027-01-01',
      ),
    ).toBe('DRAFT');
    expect(
      proformaState(
        { status: 'CANCELLED', dueOn: '2020-01-01', money: NONE },
        '2027-01-01',
      ),
    ).toBe('CANCELLED');
    expect(proformaState(sent({}), '2027-01-10')).toBe('DUE');
    expect(proformaState(sent({}), '2027-01-11')).toBe('OVERDUE');
  });

  it('lets paid beat overdue, and confirming beat both', () => {
    expect(proformaState(sent({ paidByHand: true }), '2030-01-01')).toBe(
      'PAID',
    );
    expect(proformaState(sent({ quotationPaid: true }), '2030-01-01')).toBe(
      'PAID',
    );
    expect(proformaState(sent({ processingOnline: true }), '2030-01-01')).toBe(
      'PROCESSING',
    );
    expect(
      proformaState(sent({ quotationProcessing: true }), '2030-01-01'),
    ).toBe('PROCESSING');
  });
});

describe('proformaActions', () => {
  it('lets a draft be edited, deleted and sent', () => {
    const a = proformaActions(facts({ status: 'DRAFT', state: 'DRAFT' }), ALL);
    expect(a).toMatchObject({
      edit: true,
      delete: true,
      send: true,
      markSent: true,
      cancel: false,
      markPaid: false,
    });
  });

  it('freezes a sent proforma but lets it be sent again, cancelled and paid', () => {
    const a = proformaActions(facts(), ALL);
    expect(a).toMatchObject({
      edit: false,
      delete: false,
      send: true,
      markSent: false,
      cancel: true,
      markPaid: true,
      clearPaid: false,
    });
  });

  it('offers only the paid mark to clear once paid by hand', () => {
    const a = proformaActions(facts({ state: 'PAID', paidByHand: true }), ALL);
    expect(a).toMatchObject({
      send: false,
      cancel: false,
      markPaid: false,
      clearPaid: true,
    });
  });

  it('follows the reader permissions', () => {
    const a = proformaActions(facts(), {
      edit: false,
      delete: false,
      send: false,
      markPaid: false,
    });
    expect(a).toMatchObject({ send: false, cancel: false, markPaid: false });
    expect(a.download).toBe(true);
  });

  it('offers the link on a sent proforma, and the payment switch only with a link and a gateway', () => {
    expect(proformaActions(facts(), ALL).link).toBe(true);
    expect(proformaActions(facts(), ALL).togglePayment).toBe(false);
    expect(
      proformaActions(facts(), ALL, { hasLink: true, gateway: 'TEST' })
        .togglePayment,
    ).toBe(true);
    expect(
      proformaActions(facts(), ALL, { hasLink: true, gateway: 'OFF' })
        .togglePayment,
    ).toBe(false);
    expect(
      proformaActions(facts(), ALL, { hasLink: false, gateway: 'LIVE' })
        .togglePayment,
    ).toBe(false);
    expect(
      proformaActions(facts({ status: 'DRAFT', state: 'DRAFT' }), ALL).link,
    ).toBe(false);
    expect(proformaActions(facts(), { ...ALL, send: false }).link).toBe(false);
  });

  it('follows the deal: archived blocks edits, lost blocks sending', () => {
    const archived = proformaActions(
      facts({
        status: 'DRAFT',
        state: 'DRAFT',
        deal: { archived: true, stageType: 'OPEN' },
      }),
      ALL,
    );
    expect(archived.edit).toBe(false);
    expect(archived.send).toBe(false);
    const lost = proformaActions(
      facts({ deal: { archived: false, stageType: 'LOST' } }),
      ALL,
    );
    expect(lost.send).toBe(false);
    expect(lost.cancel).toBe(true);
    expect(lost.markPaid).toBe(true);
  });

  it('blocks everything while a send runs', () => {
    const a = proformaActions(
      facts({ status: 'DRAFT', state: 'DRAFT', sending: true }),
      ALL,
    );
    expect(a).toMatchObject({ edit: false, delete: false, send: false });
  });
});

describe('guards', () => {
  it('refuses to edit anything but an idle draft on an open deal', () => {
    const deal = { archived: false, stageType: 'OPEN' as const };
    expect(() =>
      assertCanEdit({ status: 'DRAFT', sending: false, deal }),
    ).not.toThrow();
    expect(() =>
      assertCanEdit({ status: 'SENT', sending: false, deal }),
    ).toThrow(ConflictException);
    expect(() =>
      assertCanEdit({ status: 'DRAFT', sending: true, deal }),
    ).toThrow(ConflictException);
    expect(() =>
      assertCanEdit({
        status: 'DRAFT',
        sending: false,
        deal: { ...deal, archived: true },
      }),
    ).toThrow(ConflictException);
  });

  it('checks the due date only on the first send', () => {
    const f = {
      ...facts({ status: 'DRAFT', state: 'DRAFT' }),
      dueOn: '2027-01-01',
    };
    expect(() => assertCanSend(f, '2027-01-02', true)).toThrow(
      ConflictException,
    );
    expect(() => assertCanSend(f, '2027-01-02', false)).not.toThrow();
    expect(() =>
      assertCanSend({ ...f, zeroTotal: true }, '2027-01-01', true),
    ).toThrow(ConflictException);
  });

  it('refuses to send, cancel or pay what is paid or confirming', () => {
    const paid = facts({ state: 'PAID' });
    const confirming = facts({ state: 'PROCESSING' });
    expect(() =>
      assertCanSend({ ...paid, dueOn: '2027-01-01' }, '2027-01-01', false),
    ).toThrow(ConflictException);
    expect(() => assertCanCancel(confirming)).toThrow(ConflictException);
    expect(() => assertCanMarkPaid(paid)).toThrow(ConflictException);
    expect(() =>
      assertCanCancel(facts({ paidByHand: true, state: 'PAID' })),
    ).toThrow(ConflictException);
  });

  it('allows paid marks on a lost deal and clearing only a hand mark', () => {
    expect(() =>
      assertCanMarkPaid(
        facts({ deal: { archived: false, stageType: 'LOST' } }),
      ),
    ).not.toThrow();
    expect(() => assertCanClearPaid(facts())).toThrow(ConflictException);
    expect(() => assertCanClearPaid(facts({ paidByHand: true }))).not.toThrow();
  });
});
