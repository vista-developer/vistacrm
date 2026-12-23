/**
 * What the proformas code loads and how it reads it back (plan 20, 5.1).
 * Shared by the proformas service, the send service and the document service
 * so the long selects live in one place.
 */
import { ownerScope } from '../common/authorization/owner-scope';
import { PermissionModule, type Prisma } from '../generated/prisma/client';
import type { AuthUser } from '../common/types/auth-user';
import { dateOnly } from '../sales-documents/dates';
import { leaseActive } from '../sales-documents/lease';
import {
  proformaState,
  type MoneyFacts,
  type ProformaFacts,
  type ProformaState,
} from './proforma-status';

export const DEAL_SELECT = {
  id: true,
  title: true,
  ownerId: true,
  archivedAt: true,
  primaryContactId: true,
  owner: { select: { name: true } },
  account: { select: { id: true, name: true } },
  stage: { select: { type: true } },
} satisfies Prisma.DealSelect;

export const DEAL_FULL = {
  ...DEAL_SELECT,
  account: {
    select: {
      id: true,
      name: true,
      trn: true,
      addressLine1: true,
      addressLine2: true,
      city: true,
      region: true,
      postalCode: true,
      country: true,
    },
  },
} satisfies Prisma.DealSelect;

export const LIST = {
  id: true,
  number: true,
  status: true,
  purpose: true,
  periodStart: true,
  periodEnd: true,
  billingInterval: true,
  currency: true,
  total: true,
  dueOn: true,
  sentAt: true,
  createdAt: true,
  quotationId: true,
  paidOn: true,
  paidMethod: true,
  deal: { select: DEAL_SELECT },
} satisfies Prisma.ProformaInvoiceSelect;

export const FULL = {
  ...LIST,
  deal: { select: DEAL_FULL },
  dealId: true,
  attentionName: true,
  note: true,
  content: true,
  vatRate: true,
  subtotal: true,
  discountTotal: true,
  vatAmount: true,
  pdfStorageKey: true,
  htmlStorageKey: true,
  sendStartedAt: true,
  sentByEmail: true,
  cancelledAt: true,
  paidReference: true,
  paidMarkedAt: true,
  updatedAt: true,
  quotation: {
    select: { id: true, number: true, version: true, total: true },
  },
  createdBy: { select: { id: true, name: true } },
  links: {
    where: { revokedAt: null },
    take: 1,
    select: {
      id: true,
      createdAt: true,
      firstOpenedAt: true,
      allowPayment: true,
    },
  },
  autoProforma: {
    select: {
      status: true,
      reason: true,
      emailedAt: true,
      leasedUntil: true,
    },
  },
  // The later-period job (plan 23, 5.8): same shape.
  autoPeriodProforma: {
    select: {
      status: true,
      reason: true,
      emailedAt: true,
      leasedUntil: true,
    },
  },
  sentBy: { select: { id: true, name: true } },
  cancelledBy: { select: { id: true, name: true } },
  paidMarkedBy: { select: { id: true, name: true } },
  images: { select: { slot: true, brandImageId: true } },
  items: {
    orderBy: { position: 'asc' },
    select: {
      id: true,
      serviceId: true,
      packageId: true,
      name: true,
      description: true,
      includes: true,
      quantity: true,
      unitPrice: true,
      vatMode: true,
      discount: true,
      vatRate: true,
      netAmount: true,
      vatAmount: true,
      totalAmount: true,
    },
  },
} satisfies Prisma.ProformaInvoiceSelect;

export type ListRow = Prisma.ProformaInvoiceGetPayload<{ select: typeof LIST }>;
export type FullRow = Prisma.ProformaInvoiceGetPayload<{ select: typeof FULL }>;
export type ItemRow = FullRow['items'][number];

/** PROFORMAS scope, applied to the deal's owner. */
export function proformaScope(
  user: AuthUser,
): Prisma.ProformaInvoiceWhereInput {
  return {
    companyId: user.companyId,
    deal: ownerScope(user, PermissionModule.PROFORMAS, 'ownerId'),
  };
}

export const NO_MONEY: MoneyFacts = {
  paidByHand: false,
  paidOnline: false,
  processingOnline: false,
  quotationPaid: false,
  quotationProcessing: false,
};

/** The stored paid-by-hand mark, as a fact. */
export function paidByHandOf(row: Pick<ListRow, 'paidOn'>): boolean {
  return row.paidOn !== null;
}

export function stateOf(
  row: Pick<ListRow, 'status' | 'dueOn' | 'paidOn'>,
  money: MoneyFacts,
  today: string,
): ProformaState {
  return proformaState(
    {
      status: row.status,
      dueOn: dateOnly(row.dueOn),
      money: { ...money, paidByHand: paidByHandOf(row) },
    },
    today,
  );
}

export function factsOf(
  row: FullRow,
  money: MoneyFacts,
  today: string,
  now: Date,
): ProformaFacts {
  return {
    status: row.status,
    state: stateOf(row, money, today),
    // The automatic job holding the row counts as a send in progress.
    sending:
      leaseActive(row.sendStartedAt, now) ||
      (row.autoProforma?.status === 'PENDING' &&
        leaseActive(row.autoProforma.leasedUntil, now)) ||
      (row.autoPeriodProforma?.status === 'PENDING' &&
        leaseActive(row.autoPeriodProforma.leasedUntil, now)),
    zeroTotal: row.total.lte(0),
    paidByHand: paidByHandOf(row),
    deal: {
      archived: row.deal.archivedAt !== null,
      stageType: row.deal.stage.type,
    },
  };
}
