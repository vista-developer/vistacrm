/**
 * How payment attempts read for people (plan 19b, 4.5 and 5.7). Pure. A test
 * payment never counts as money once the gateway is LIVE; with the gateway
 * off or in test mode every attempt is shown as it is.
 */
import { currencyDecimals } from '../settings/currencies';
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

/** One attempt as staff read it (`DocumentPayment`). Test attempts stay listed with `testMode`. */
export function documentPayment(row: PaymentRow): {
  id: string;
  status: PaymentRow['status'];
  testMode: boolean;
  amount: string;
  currency: string;
  receivedAmount: string | null;
  receivedCurrency: string | null;
  issue: PaymentRow['issue'];
  reference: string | null;
  createdAt: string;
  paidAt: string | null;
} {
  const places = currencyDecimals(row.currency) ?? 2;
  const receivedPlaces =
    row.receivedCurrency === null
      ? places
      : (currencyDecimals(row.receivedCurrency) ?? 2);
  return {
    id: row.id,
    status: row.status,
    testMode: !row.livemode,
    amount: row.amount.toFixed(places),
    currency: row.currency,
    receivedAmount: row.receivedAmount?.toFixed(receivedPlaces) ?? null,
    receivedCurrency: row.receivedCurrency,
    issue: row.issue,
    reference: row.providerPaymentId,
    createdAt: row.createdAt.toISOString(),
    paidAt: row.paidAt?.toISOString() ?? null,
  };
}
