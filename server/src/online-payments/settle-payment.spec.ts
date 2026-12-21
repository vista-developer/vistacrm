import { Prisma } from '../generated/prisma/client';
import type { OnlinePaymentStatus } from '../generated/prisma/client';
import type { GatewaySession } from './payment-gateway';
import {
  claimedPaymentId,
  ownsSession,
  settlePayment,
  type SettleContext,
  type SettleRow,
} from './settle-payment';

const ID = '3f2b6c1e-8a4d-4c1b-9e0a-1b2c3d4e5f60';
const NOW = new Date('2026-12-21T10:00:00Z');

function row(extra: Partial<SettleRow> = {}): SettleRow {
  return {
    id: ID,
    status: 'OPEN',
    livemode: false,
    amount: new Prisma.Decimal('2100.00'),
    currency: 'AED',
    providerSessionId: 'cs_1',
    ...extra,
  };
}

function session(extra: Partial<GatewaySession> = {}): GatewaySession {
  return {
    id: 'cs_1',
    status: 'COMPLETE',
    payment: 'PAID',
    livemode: false,
    reference: ID,
    metadataPaymentId: ID,
    amountMinor: 210000,
    currency: 'AED',
    paymentReference: 'pi_1',
    url: null,
    expiresAt: null,
    ...extra,
  };
}

const CONTEXT: SettleContext = { dealOpen: true, otherPaid: false, now: NOW };

describe('settlePayment', () => {
  it('complete and paid: PAID with what was received and the reference', () => {
    expect(settlePayment(row(), session(), 'SESSION', CONTEXT)).toEqual({
      action: 'PAY',
      paidAt: NOW,
      receivedAmount: new Prisma.Decimal('2100.00'),
      receivedCurrency: 'AED',
      paymentReference: 'pi_1',
      issue: null,
    });
  });

  it('complete and unpaid: PROCESSING', () => {
    expect(
      settlePayment(row(), session({ payment: 'UNPAID' }), 'SESSION', CONTEXT),
    ).toEqual({ action: 'MOVE', status: 'PROCESSING' });
  });

  it('an async failure ends an open or processing attempt as FAILED', () => {
    for (const status of ['OPEN', 'PROCESSING'] as const) {
      expect(
        settlePayment(row({ status }), session(), 'ASYNC_FAILED', CONTEXT),
      ).toEqual({ action: 'MOVE', status: 'FAILED' });
    }
  });

  it('an expired session ends an open attempt as EXPIRED', () => {
    expect(
      settlePayment(
        row(),
        session({ status: 'EXPIRED', payment: 'UNPAID' }),
        'SESSION',
        CONTEXT,
      ),
    ).toEqual({ action: 'MOVE', status: 'EXPIRED' });
  });

  it('an open session changes nothing', () => {
    expect(
      settlePayment(
        row(),
        session({ status: 'OPEN', payment: 'UNPAID' }),
        'SESSION',
        CONTEXT,
      ),
    ).toEqual({ action: 'NONE', reason: 'NOT_FINISHED' });
  });

  it('late money wins: PAID after EXPIRED and after FAILED', () => {
    for (const status of ['EXPIRED', 'FAILED'] as const) {
      const result = settlePayment(
        row({ status }),
        session(),
        'SESSION',
        CONTEXT,
      );
      expect(result.action).toBe('PAY');
    }
  });

  it('nothing changes a PAID row, whatever arrives', () => {
    for (const trigger of ['SESSION', 'ASYNC_FAILED'] as const) {
      for (const s of [
        session(),
        session({ status: 'EXPIRED', payment: 'UNPAID' }),
        session({ payment: 'UNPAID' }),
      ]) {
        expect(
          settlePayment(row({ status: 'PAID' }), s, trigger, CONTEXT),
        ).toEqual({ action: 'NONE', reason: 'ALREADY_PAID' });
      }
    }
  });

  it('an older processing report never moves a failed or expired row back', () => {
    for (const status of ['FAILED', 'EXPIRED'] as OnlinePaymentStatus[]) {
      expect(
        settlePayment(
          row({ status }),
          session({ payment: 'UNPAID' }),
          'SESSION',
          CONTEXT,
        ),
      ).toEqual({ action: 'NONE', reason: 'OUT_OF_ORDER' });
    }
  });

  it('a failure report does not touch an expired or failed row', () => {
    expect(
      settlePayment(
        row({ status: 'EXPIRED' }),
        session(),
        'ASYNC_FAILED',
        CONTEXT,
      ),
    ).toEqual({ action: 'NONE', reason: 'OUT_OF_ORDER' });
  });

  it('only "paid" is money: no_payment_required and unknown values are not', () => {
    for (const payment of ['NOT_REQUIRED', 'UNKNOWN'] as const) {
      expect(
        settlePayment(row(), session({ payment }), 'SESSION', CONTEXT),
      ).toEqual({ action: 'NONE', reason: 'UNEXPECTED_PAYMENT_STATUS' });
    }
    expect(
      settlePayment(row(), session({ status: 'UNKNOWN' }), 'SESSION', CONTEXT),
    ).toEqual({ action: 'NONE', reason: 'UNKNOWN_STATE' });
  });

  it('a live session never settles a test row, and the other way round', () => {
    expect(
      settlePayment(row(), session({ livemode: true }), 'SESSION', CONTEXT),
    ).toEqual({ action: 'NONE', reason: 'MODE_DIFFERS' });
    expect(
      settlePayment(
        row({ livemode: true }),
        session({ livemode: false }),
        'SESSION',
        CONTEXT,
      ),
    ).toEqual({ action: 'NONE', reason: 'MODE_DIFFERS' });
  });

  describe('issues', () => {
    it('DUPLICATE when another payment of this quotation and mode is PAID', () => {
      const result = settlePayment(row(), session(), 'SESSION', {
        ...CONTEXT,
        otherPaid: true,
      });
      expect(result).toMatchObject({ action: 'PAY', issue: 'DUPLICATE' });
    });

    it('AMOUNT_MISMATCH for another amount, and for another currency', () => {
      expect(
        settlePayment(
          row(),
          session({ amountMinor: 200000 }),
          'SESSION',
          CONTEXT,
        ),
      ).toMatchObject({
        action: 'PAY',
        issue: 'AMOUNT_MISMATCH',
        receivedAmount: new Prisma.Decimal('2000.00'),
      });
      expect(
        settlePayment(row(), session({ currency: 'USD' }), 'SESSION', CONTEXT),
      ).toMatchObject({
        action: 'PAY',
        issue: 'AMOUNT_MISMATCH',
        receivedCurrency: 'USD',
      });
    });

    it('an amount the gateway did not report is recorded as nothing received and flagged', () => {
      expect(
        settlePayment(
          row(),
          session({ amountMinor: null }),
          'SESSION',
          CONTEXT,
        ),
      ).toMatchObject({
        action: 'PAY',
        issue: 'AMOUNT_MISMATCH',
        receivedAmount: new Prisma.Decimal(0),
      });
    });

    it('DEAL_CLOSED when the deal is not open', () => {
      expect(
        settlePayment(row(), session(), 'SESSION', {
          ...CONTEXT,
          dealOpen: false,
        }),
      ).toMatchObject({ action: 'PAY', issue: 'DEAL_CLOSED' });
    });

    it('a duplicate wins over a mismatch, a mismatch over a closed deal', () => {
      expect(
        settlePayment(row(), session({ amountMinor: 1 }), 'SESSION', {
          dealOpen: false,
          otherPaid: true,
          now: NOW,
        }),
      ).toMatchObject({ issue: 'DUPLICATE' });
      expect(
        settlePayment(row(), session({ amountMinor: 1 }), 'SESSION', {
          dealOpen: false,
          otherPaid: false,
          now: NOW,
        }),
      ).toMatchObject({ issue: 'AMOUNT_MISMATCH' });
    });
  });
});

// The Stripe account may be shared with other websites: events that are not ours change nothing.
describe('foreign sessions', () => {
  it('claims a payment only for a UUID reference', () => {
    expect(claimedPaymentId(session())).toBe(ID);
    expect(claimedPaymentId(session({ reference: ID.toUpperCase() }))).toBe(ID);
    for (const reference of [
      null,
      '',
      'order-1234',
      `${ID}x`,
      '3f2b6c1e8a4d4c1b9e0a1b2c3d4e5f60',
      "'; DROP TABLE x; --",
    ]) {
      expect(claimedPaymentId(session({ reference }))).toBeNull();
    }
  });

  it('owns a session when the reference and the stored session id match', () => {
    expect(ownsSession(row(), session())).toBe(true);
  });

  it('does not own a session with another reference or another stored session id', () => {
    expect(
      ownsSession(
        row(),
        session({ reference: '3f2b6c1e-8a4d-4c1b-9e0a-1b2c3d4e5f61' }),
      ),
    ).toBe(false);
    expect(ownsSession(row(), session({ id: 'cs_other' }))).toBe(false);
    expect(ownsSession(row(), session({ reference: null }))).toBe(false);
  });

  it('with no stored session, the metadata must name the same row', () => {
    const unstarted = row({ providerSessionId: null });
    expect(ownsSession(unstarted, session())).toBe(true);
    expect(ownsSession(unstarted, session({ metadataPaymentId: null }))).toBe(
      false,
    );
    expect(
      ownsSession(
        unstarted,
        session({ metadataPaymentId: '3f2b6c1e-8a4d-4c1b-9e0a-1b2c3d4e5f61' }),
      ),
    ).toBe(false);
  });
});
