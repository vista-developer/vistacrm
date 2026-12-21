import type {
  OnlinePaymentIssue,
  OnlinePaymentStatus,
  Prisma,
} from '../generated/prisma/client';

/** The gateway as the app sees it: off without keys, else test or live by the key. */
export type GatewayMode = 'OFF' | 'TEST' | 'LIVE';

/** What can be paid for. One kind today; proformas join in feature 20. */
export type SubjectKind = 'QUOTATION';

export type Subject = { kind: SubjectKind; id: string };

/** What the subject says under its own locks (plan 19b, 5.2). */
export type LockedSubject = {
  /** The subject's own rules allow a payment now (status, window, deal, link switch). */
  payable: boolean;
  /** The deal is open and not archived: the money would arrive in a live deal. */
  dealOpen: boolean;
  amount: Prisma.Decimal;
  currency: string;
  /** The only name sent to the gateway. */
  label: string;
  /** Where the client comes back to, on our page: `${CLIENT_URL}${returnPath}?result=done`. */
  returnPath: string;
  /** What the client reads when this was already paid. */
  paidMessage: string;
};

/** A payment that has just become PAID, handed to the subject in the same transaction. */
export type PaidPayment = {
  id: string;
  companyId: string;
  subjectId: string;
  testMode: boolean;
  amount: Prisma.Decimal;
  currency: string;
  receivedAmount: Prisma.Decimal;
  receivedCurrency: string;
  issue: OnlinePaymentIssue | null;
  paidAt: Date;
};

export type PaymentSubject = {
  /**
   * Locks the deal, the quotation rows, then the active link, in that order.
   * Null when the subject is gone.
   */
  lock(
    tx: Prisma.TransactionClient,
    companyId: string,
    subjectId: string,
  ): Promise<LockedSubject | null>;
  /** In the settling transaction, once, when a payment becomes PAID. */
  paid(tx: Prisma.TransactionClient, payment: PaidPayment): Promise<void>;
};

/** One payment attempt as the service and the staff views read it. */
export type PaymentRow = {
  id: string;
  companyId: string;
  quotationId: string;
  status: OnlinePaymentStatus;
  livemode: boolean;
  amount: Prisma.Decimal;
  currency: string;
  expiresAt: Date;
  providerSessionId: string | null;
  providerPaymentId: string | null;
  receivedAmount: Prisma.Decimal | null;
  receivedCurrency: string | null;
  paidAt: Date | null;
  issue: OnlinePaymentIssue | null;
  createdAt: Date;
};
