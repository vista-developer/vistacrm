import type {
  OnlinePaymentIssue,
  OnlinePaymentStatus,
  Prisma,
} from '../generated/prisma/client';

/** The gateway as the app sees it: off without keys, else test or live by the key. */
export type GatewayMode = 'OFF' | 'TEST' | 'LIVE';

/**
 * What can be paid for. A quotation can only settle payments made before
 * feature 20; only a proforma can start one (plan 20, 5.10).
 */
export type SubjectKind = 'QUOTATION' | 'PROFORMA';

export type Subject = { kind: SubjectKind; id: string };

/** What the subject says under its own locks (plan 19b, 5.2). */
export type LockedSubject = {
  /** The subject's own rules allow a payment now (status, window, deal, link switch). */
  payable: boolean;
  /** The deal is open and not archived: the money would arrive in a live deal. */
  dealOpen: boolean;
  /** The deal this subject belongs to; the first-payment group is read through it. */
  dealId: string;
  /**
   * The subject is the first payment of its deal: every member of the group
   * (plan 20, 5.10) is looked at together. False for a later period.
   */
  firstPayment: boolean;
  /** This subject itself was marked paid by hand. */
  settledByHand: boolean;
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

/** Something that can hold the first payment of a deal, as the group reads it. */
export type FirstPaymentMember = {
  id: string;
  number: string;
  /** YYYY-MM-DD when marked paid by hand, else null. */
  paidByHandOn: string | null;
};

/** The reads a subject makes outside a lock take any of these clients. */
export type PaymentDb = Pick<
  Prisma.TransactionClient,
  'quotation' | 'proformaInvoice' | 'onlinePayment' | 'payment'
>;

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
  /**
   * What of this kind can hold the first payment of a deal, cancelled ones
   * included. Read under the deal lock, or for display.
   */
  firstPayment(
    db: PaymentDb,
    companyId: string,
    dealId: string,
  ): Promise<FirstPaymentMember[]>;
};

/** One payment attempt as the service and the staff views read it. */
export type PaymentRow = {
  id: string;
  companyId: string;
  /** Exactly one of quotationId and proformaId is set. */
  quotationId: string | null;
  proformaId: string | null;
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

/** What the first payment of a deal is, from every place it can arrive (plan 20, 5.10). */
export type FirstPaymentState = {
  state: 'NONE' | 'PROCESSING' | 'PAID';
  /** The document it came through. */
  number: string | null;
  /** When a card payment arrived; null for a mark by hand or while confirming. */
  paidAt: Date | null;
  /** YYYY-MM-DD of a paid-by-hand mark. */
  paidByHandOn: string | null;
  testMode: boolean;
};
