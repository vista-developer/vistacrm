import { Prisma } from '../generated/prisma/client';
import type { PaymentRow } from './online-payments.types';
import { badgeOf, counts, publicPayment } from './payment-views';

function row(extra: Partial<PaymentRow> = {}): PaymentRow {
  return {
    id: 'p1',
    companyId: 'c1',
    quotationId: 'q1',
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

  const base = {
    mode: 'TEST' as const,
    rows: [] as PaymentRow[],
    allowPayment: true,
    dealOpen: true,
    amountOk: true,
    accepted: true,
  };

  it('is READY once accepted and AFTER_ACCEPT before', () => {
    expect(publicPayment(base).state).toBe('READY');
    expect(publicPayment({ ...base, accepted: false }).state).toBe(
      'AFTER_ACCEPT',
    );
    expect(publicPayment(base).testMode).toBe(true);
  });

  it('is OFF without keys, with the switch off, a closed deal or an unpayable amount', () => {
    expect(publicPayment({ ...base, mode: 'OFF' }).state).toBe('OFF');
    expect(publicPayment({ ...base, allowPayment: false }).state).toBe('OFF');
    expect(publicPayment({ ...base, dealOpen: false }).state).toBe('OFF');
    expect(publicPayment({ ...base, amountOk: false }).state).toBe('OFF');
  });

  it('keeps showing a payment already made after the switch is turned off', () => {
    const paidAt = new Date('2026-12-21T10:00:00Z');
    expect(
      publicPayment({
        ...base,
        allowPayment: false,
        rows: [row({ status: 'PAID', livemode: false, paidAt })],
      }),
    ).toEqual({ state: 'PAID', testMode: true, paidAt });
  });
});
