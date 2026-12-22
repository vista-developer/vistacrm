/**
 * Which card payments and paid marks become a `Payment`, and with which
 * fields (plan 22, 5.3 and 5.8). Pure. Used by the job's catch-up pass; the
 * settle path builds the same fields from the row it has just written.
 */
import { companyDay } from '../common/company-time';
import type {
  PaymentMethod,
  Prisma,
  OnlinePaymentIssue,
  OnlinePaymentStatus,
} from '../generated/prisma/client';
import type { GatewayMode } from '../online-payments/online-payments.types';
import { dateOnly } from '../sales-documents/dates';
import type { RecordMoneyInput } from '../online-payments/billing-money.registry';

export type OnlineMoneyRow = {
  id: string;
  status: OnlinePaymentStatus;
  issue: OnlinePaymentIssue | null;
  livemode: boolean;
  receivedAmount: Prisma.Decimal | null;
  receivedCurrency: string | null;
  currency: string;
  paidAt: Date | null;
  providerPaymentId: string | null;
  proformaId: string | null;
  quotationId: string | null;
};

/**
 * A card payment is money only when it is PAID, has no issue (a wrong amount,
 * a repeat or a closed deal waits for a person) and counts under the current
 * gateway: a test payment never counts once the gateway is live.
 */
export function onlineCountsAsMoney(
  row: Pick<OnlineMoneyRow, 'status' | 'issue' | 'livemode'>,
  mode: GatewayMode,
): boolean {
  if (row.status !== 'PAID' || row.issue !== null) return false;
  return mode !== 'LIVE' || row.livemode;
}

/** The record of a counting card payment, or null when it has no amount to record. */
export function moneyFromOnline(
  row: OnlineMoneyRow,
  input: { companyId: string; dealId: string },
): RecordMoneyInput | null {
  if (row.receivedAmount === null || row.paidAt === null) return null;
  if (row.receivedAmount.lte(0)) return null;
  return {
    companyId: input.companyId,
    dealId: input.dealId,
    actorId: null,
    source: 'ONLINE',
    proformaId: row.proformaId,
    quotationId: row.quotationId,
    onlinePaymentId: row.id,
    amount: row.receivedAmount,
    currency: row.receivedCurrency ?? row.currency,
    paidOn: null,
    paidAt: row.paidAt,
    method: 'CARD',
    reference: row.providerPaymentId,
    testMode: !row.livemode,
  };
}

export type MarkRow = {
  id: string;
  dealId: string;
  total: Prisma.Decimal;
  currency: string;
  paidOn: Date | null;
  paidMethod: PaymentMethod | null;
  paidReference: string | null;
  paidMarkedById: string | null;
};

/**
 * A paid-by-hand mark as a payment: the proforma's total on the day and by the
 * method it was marked, by the person who marked it. Null when the mark is
 * incomplete (no day, no method, or no person to credit).
 */
export function moneyFromMark(
  row: MarkRow,
  companyId: string,
): RecordMoneyInput | null {
  if (
    row.paidOn === null ||
    row.paidMethod === null ||
    row.paidMarkedById === null
  ) {
    return null;
  }
  return {
    companyId,
    dealId: row.dealId,
    actorId: row.paidMarkedById,
    source: 'PROFORMA_MARK',
    proformaId: row.id,
    quotationId: null,
    onlinePaymentId: null,
    amount: row.total,
    currency: row.currency,
    paidOn: dateOnly(row.paidOn),
    paidAt: null,
    method: row.paidMethod,
    reference: row.paidReference,
    testMode: false,
  };
}

/** The company day money arrived: the given day, else the company day of the instant. */
export function paidDayOf(
  input: Pick<RecordMoneyInput, 'paidOn' | 'paidAt'>,
  timezone: string,
): string | null {
  if (input.paidOn !== null) return input.paidOn;
  return input.paidAt === null ? null : companyDay(input.paidAt, timezone);
}
