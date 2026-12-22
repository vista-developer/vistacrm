import { Prisma } from '../generated/prisma/client';
import {
  moneyFromMark,
  moneyFromOnline,
  onlineCountsAsMoney,
  paidDayOf,
  type MarkRow,
  type OnlineMoneyRow,
} from './money-mapping';

const D = (v: string): Prisma.Decimal => new Prisma.Decimal(v);

const online: OnlineMoneyRow = {
  id: 'o1',
  status: 'PAID',
  issue: null,
  livemode: true,
  receivedAmount: D('105.00'),
  receivedCurrency: 'AED',
  currency: 'AED',
  paidAt: new Date('2026-12-01T10:00:00.000Z'),
  providerPaymentId: 'pi_1',
  proformaId: 'p1',
  quotationId: null,
};

describe('money mapping', () => {
  it('counts only paid, issue-free payments', () => {
    expect(onlineCountsAsMoney(online, 'LIVE')).toBe(true);
    expect(onlineCountsAsMoney({ ...online, status: 'OPEN' }, 'LIVE')).toBe(
      false,
    );
    expect(
      onlineCountsAsMoney({ ...online, issue: 'AMOUNT_MISMATCH' }, 'LIVE'),
    ).toBe(false);
  });

  it('ignores a test payment once the gateway is live', () => {
    const test = { ...online, livemode: false };
    expect(onlineCountsAsMoney(test, 'LIVE')).toBe(false);
    expect(onlineCountsAsMoney(test, 'TEST')).toBe(true);
  });

  it('maps a card payment and flags test mode', () => {
    const m = moneyFromOnline(
      { ...online, livemode: false },
      { companyId: 'c', dealId: 'd' },
    );
    expect(m).toMatchObject({
      source: 'ONLINE',
      method: 'CARD',
      actorId: null,
      testMode: true,
      onlinePaymentId: 'o1',
    });
    expect(m?.amount.toString()).toBe('105');
  });

  it('records nothing without an amount', () => {
    expect(
      moneyFromOnline(
        { ...online, receivedAmount: null },
        { companyId: 'c', dealId: 'd' },
      ),
    ).toBeNull();
  });

  const mark: MarkRow = {
    id: 'p1',
    dealId: 'd',
    total: D('200.50'),
    currency: 'AED',
    paidOn: new Date('2026-12-02T00:00:00.000Z'),
    paidMethod: 'BANK_TRANSFER',
    paidReference: 'R1',
    paidMarkedById: 'u1',
  };

  it('maps a paid mark to its proforma total', () => {
    const m = moneyFromMark(mark, 'c');
    expect(m).toMatchObject({
      source: 'PROFORMA_MARK',
      actorId: 'u1',
      paidOn: '2026-12-02',
      paidAt: null,
    });
    expect(m?.amount.toString()).toBe('200.5');
  });

  it('skips an incomplete mark', () => {
    expect(moneyFromMark({ ...mark, paidMethod: null }, 'c')).toBeNull();
    expect(moneyFromMark({ ...mark, paidMarkedById: null }, 'c')).toBeNull();
  });

  it('takes the company day across midnight', () => {
    const paidAt = new Date('2026-12-01T21:00:00.000Z');
    expect(paidDayOf({ paidOn: null, paidAt }, 'Asia/Dubai')).toBe(
      '2026-12-02',
    );
    expect(paidDayOf({ paidOn: null, paidAt }, 'UTC')).toBe('2026-12-01');
    expect(paidDayOf({ paidOn: '2026-11-30', paidAt }, 'UTC')).toBe(
      '2026-11-30',
    );
  });
});
