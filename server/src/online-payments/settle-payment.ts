/**
 * What a gateway report does to a payment row (plan 19b, 5.7). Pure: the
 * service loads the row and the facts under its locks, this says what changes.
 * A report about real money always wins: EXPIRED and FAILED may still become
 * PAID, PAID never goes back, and an older PROCESSING report never moves a
 * FAILED row back. Only `PAID` from the gateway counts as money received.
 */
import {
  Prisma,
  type OnlinePaymentIssue,
  type OnlinePaymentStatus,
} from '../generated/prisma/client';
import type { GatewaySession } from './payment-gateway';
import { fromMinorUnits } from './minor-units';

export type SettleRow = {
  id: string;
  status: OnlinePaymentStatus;
  livemode: boolean;
  amount: Prisma.Decimal;
  currency: string;
  providerSessionId: string | null;
};

/** `SESSION` carries a session as it stands; `ASYNC_FAILED` says a delayed method failed. */
export type SettleTrigger = 'SESSION' | 'ASYNC_FAILED';

export type SettleContext = {
  /** The deal is open and not archived. */
  dealOpen: boolean;
  /** Another payment of the same subject and mode is already PAID. */
  otherPaid: boolean;
  now: Date;
};

export type NoChangeReason =
  | 'ALREADY_PAID'
  | 'MODE_DIFFERS'
  | 'NOT_FINISHED'
  | 'OUT_OF_ORDER'
  | 'UNEXPECTED_PAYMENT_STATUS'
  | 'UNKNOWN_STATE';

export type Settlement =
  | { action: 'NONE'; reason: NoChangeReason }
  | { action: 'MOVE'; status: 'PROCESSING' | 'FAILED' | 'EXPIRED' }
  | {
      action: 'PAY';
      paidAt: Date;
      receivedAmount: Prisma.Decimal;
      receivedCurrency: string;
      paymentReference: string | null;
      issue: OnlinePaymentIssue | null;
    };

const none = (reason: NoChangeReason): Settlement => ({
  action: 'NONE',
  reason,
});
const move = (status: 'PROCESSING' | 'FAILED' | 'EXPIRED'): Settlement => ({
  action: 'MOVE',
  status,
});

export function settlePayment(
  row: SettleRow,
  session: GatewaySession,
  trigger: SettleTrigger,
  context: SettleContext,
): Settlement {
  if (row.status === 'PAID') return none('ALREADY_PAID');
  if (session.livemode !== row.livemode) return none('MODE_DIFFERS');
  if (trigger === 'ASYNC_FAILED') {
    return row.status === 'OPEN' || row.status === 'PROCESSING'
      ? move('FAILED')
      : none('OUT_OF_ORDER');
  }
  switch (session.status) {
    case 'COMPLETE':
      return completed(row, session, context);
    case 'EXPIRED':
      return row.status === 'OPEN' ? move('EXPIRED') : none('OUT_OF_ORDER');
    case 'OPEN':
      return none('NOT_FINISHED');
    case 'UNKNOWN':
      return none('UNKNOWN_STATE');
    default: {
      const unreachable: never = session.status;
      return unreachable;
    }
  }
}

function completed(
  row: SettleRow,
  session: GatewaySession,
  context: SettleContext,
): Settlement {
  switch (session.payment) {
    case 'PAID': {
      // Unknown amounts are recorded as nothing received and flagged.
      const receivedCurrency = session.currency ?? row.currency;
      const receivedAmount =
        session.amountMinor === null
          ? new Prisma.Decimal(0)
          : fromMinorUnits(session.amountMinor, receivedCurrency);
      const mismatch =
        session.amountMinor === null ||
        receivedCurrency !== row.currency ||
        !receivedAmount.eq(row.amount);
      let issue: OnlinePaymentIssue | null = null;
      if (context.otherPaid) issue = 'DUPLICATE';
      else if (mismatch) issue = 'AMOUNT_MISMATCH';
      else if (!context.dealOpen) issue = 'DEAL_CLOSED';
      return {
        action: 'PAY',
        paidAt: context.now,
        receivedAmount,
        receivedCurrency,
        paymentReference: session.paymentReference,
        issue,
      };
    }
    case 'UNPAID':
      return row.status === 'OPEN' ? move('PROCESSING') : none('OUT_OF_ORDER');
    case 'NOT_REQUIRED':
    case 'UNKNOWN':
      // A positive total never needs no payment; do not treat it as money.
      return none('UNEXPECTED_PAYMENT_STATUS');
    default: {
      const unreachable: never = session.payment;
      return unreachable;
    }
  }
}

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * The payment row a session claims to be for, or null. The Stripe account may
 * be shared with other websites, so anything that is not a UUID is foreign.
 */
export function claimedPaymentId(session: GatewaySession): string | null {
  const reference = session.reference;
  return reference !== null && UUID.test(reference)
    ? reference.toLowerCase()
    : null;
}

/**
 * A session belongs to a row only when the reference matches and the stored
 * session id equals the event's; with no session stored yet (a crash between
 * the two steps) the metadata must name the same row too.
 */
export function ownsSession(
  row: { id: string; providerSessionId: string | null },
  session: GatewaySession,
): boolean {
  if (claimedPaymentId(session) !== row.id) return false;
  if (row.providerSessionId !== null) {
    return row.providerSessionId === session.id;
  }
  return session.metadataPaymentId?.toLowerCase() === row.id;
}
