/**
 * How payment attempts read for people (plan 19b, 4.5 and 5.7). Pure. A test
 * payment never counts as money once the gateway is LIVE; with the gateway
 * off or in test mode every attempt is shown as it is.
 */
import type { GatewayMode, PaymentRow } from './online-payments.types';

/** The row counts as a real payment under the current gateway. */
export function counts(
  row: Pick<PaymentRow, 'livemode'>,
  mode: GatewayMode,
): boolean {
  return mode !== 'LIVE' || row.livemode;
}

export type PaymentBadge = {
  status: 'PAID' | 'PROCESSING';
  testMode: boolean;
};

/** Paid beats processing; nothing when neither counts. */
export function badgeOf(
  rows: readonly PaymentRow[],
  mode: GatewayMode,
): PaymentBadge | null {
  const paid = rows.find((row) => row.status === 'PAID' && counts(row, mode));
  if (paid !== undefined) return { status: 'PAID', testMode: !paid.livemode };
  const running = rows.find(
    (row) => row.status === 'PROCESSING' && counts(row, mode),
  );
  return running === undefined
    ? null
    : { status: 'PROCESSING', testMode: !running.livemode };
}

export type PublicPaymentState = {
  state: 'OFF' | 'AFTER_ACCEPT' | 'READY' | 'PROCESSING' | 'PAID';
  testMode: boolean;
  paidAt: Date | null;
};

/**
 * What the client's page offers. Paid and confirming show whatever happened
 * since; otherwise payment is off unless the gateway, the staff switch, the
 * amount and the deal all allow it, and it is offered once accepted.
 */
export function publicPayment(input: {
  mode: GatewayMode;
  rows: readonly PaymentRow[];
  /** The staff switch of the active link. */
  allowPayment: boolean;
  /** The deal is open and not archived. */
  dealOpen: boolean;
  /** Currency and amount can be taken online. */
  amountOk: boolean;
  accepted: boolean;
}): PublicPaymentState {
  const badge = badgeOf(input.rows, input.mode);
  if (badge !== null) {
    const paidAt =
      badge.status === 'PAID'
        ? (input.rows.find(
            (row) => row.status === 'PAID' && counts(row, input.mode),
          )?.paidAt ?? null)
        : null;
    return { state: badge.status, testMode: badge.testMode, paidAt };
  }
  const testMode = input.mode === 'TEST';
  if (
    input.mode === 'OFF' ||
    !input.allowPayment ||
    !input.dealOpen ||
    !input.amountOk
  ) {
    return { state: 'OFF', testMode, paidAt: null };
  }
  return {
    state: input.accepted ? 'READY' : 'AFTER_ACCEPT',
    testMode,
    paidAt: null,
  };
}
