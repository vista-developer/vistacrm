import { Prisma } from '../generated/prisma/client';
import type { PaymentRow } from './online-payments.types';
import { badgeOf, counts } from './payment-views';

function row(extra: Partial<PaymentRow> = {}): PaymentRow {
  return {
    id: 'p1',
    companyId: 'c1',
    quotationId: null,
    proformaId: 'p1',
    status: 'OPEN',
    livemode: true,
    amount: new Prisma.Decimal('100.00'),
    currency: 'AED',
    expiresAt: new Date(),
    providerSessionId: null,
    providerPaymentId: null,
    receivedAmount: null,
    receivedCurrency: null,
    paidAt: null,
    issue: null,
    createdAt: new Date(),
    ...extra,
  };
}

describe('payment views', () => {
  it('a test payment does not count once the gateway is LIVE', () => {
    const test = row({ status: 'PAID', livemode: false });
    expect(counts(test, 'LIVE')).toBe(false);
    expect(counts(test, 'TEST')).toBe(true);
    expect(counts(test, 'OFF')).toBe(true);
    expect(badgeOf([test], 'LIVE')).toBeNull();
    expect(badgeOf([test], 'TEST')).toEqual({ status: 'PAID', testMode: true });
  });

  it('paid beats processing', () => {
    expect(
      badgeOf([row({ status: 'PROCESSING' }), row({ status: 'PAID' })], 'LIVE'),
    ).toEqual({ status: 'PAID', testMode: false });
    expect(badgeOf([row({ status: 'PROCESSING' })], 'LIVE')).toEqual({
      status: 'PROCESSING',
      testMode: false,
    });
    expect(badgeOf([row({ status: 'FAILED' })], 'LIVE')).toBeNull();
  });
});
