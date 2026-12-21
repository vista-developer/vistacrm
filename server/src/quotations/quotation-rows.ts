/**
 * What the quotation code loads and how it reads it back. Shared by the
 * quotations service and the online pieces (plan 19b) so the long selects live
 * in one place.
 */
import { ownerScope } from '../common/authorization/owner-scope';
import { PermissionModule, type Prisma } from '../generated/prisma/client';
import type { AuthUser } from '../common/types/auth-user';
import { leaseActive, type QuotationFacts } from './quotation-status';

export const DEAL_SELECT = {
  id: true,
  title: true,
  ownerId: true,
  archivedAt: true,
  primaryContactId: true,
  owner: { select: { name: true } },
  account: { select: { id: true, name: true, city: true, country: true } },
  stage: { select: { type: true } },
  quotations: { select: { version: true, status: true } },
} satisfies Prisma.DealSelect;

export const LIST = {
  id: true,
  number: true,
  version: true,
  status: true,
  currency: true,
  billingInterval: true,
  total: true,
  validUntil: true,
  sentAt: true,
  createdAt: true,
  revisedTo: { select: { id: true } },
  deal: { select: DEAL_SELECT },
} satisfies Prisma.QuotationSelect;

export const FULL = {
  ...LIST,
  dealId: true,
  attentionName: true,
  terms: true,
  templateId: true,
  content: true,
  htmlStorageKey: true,
  template: { select: { archivedAt: true } },
  images: { select: { slot: true, brandImageId: true } },
  vatRate: true,
  subtotal: true,
  discountTotal: true,
  vatAmount: true,
  revisedFromId: true,
  sendStartedAt: true,
  sentByEmail: true,
  pdfStorageKey: true,
  decidedAt: true,
  decidedVia: true,
  decisionNote: true,
  expiredAt: true,
  supersededAt: true,
  updatedAt: true,
  createdBy: { select: { id: true, name: true } },
  sentBy: { select: { id: true, name: true } },
  decidedBy: { select: { id: true, name: true } },
  links: {
    where: { revokedAt: null },
    select: {
      id: true,
      createdAt: true,
      firstOpenedAt: true,
      allowPayment: true,
    },
  },
  signature: {
    select: {
      signerName: true,
      signerJobTitle: true,
      signedAt: true,
      ipAddress: true,
    },
  },
  signedFile: {
    select: {
      fileName: true,
      createdAt: true,
      uploadedBy: { select: { id: true, name: true } },
    },
  },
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
} satisfies Prisma.QuotationSelect;

export type ListRow = Prisma.QuotationGetPayload<{ select: typeof LIST }>;
export type FullRow = Prisma.QuotationGetPayload<{ select: typeof FULL }>;
export type ItemRow = FullRow['items'][number];

export function dateOnly(value: Date): string {
  return value.toISOString().slice(0, 10);
}

export function toDate(day: string): Date {
  return new Date(`${day}T00:00:00.000Z`);
}

/** QUOTATIONS scope, applied to the deal's owner. */
export function quotationScope(user: AuthUser): Prisma.QuotationWhereInput {
  return {
    companyId: user.companyId,
    deal: ownerScope(user, PermissionModule.QUOTATIONS, 'ownerId'),
  };
}

export function factsOf(row: FullRow, now: Date): QuotationFacts {
  const series = row.deal.quotations;
  return {
    status: row.status,
    version: row.version,
    latestVersion: Math.max(...series.map((entry) => entry.version)),
    validUntil: dateOnly(row.validUntil),
    sending: leaseActive(row.sendStartedAt, now),
    itemCount: row.items.length,
    deal: {
      archived: row.deal.archivedAt !== null,
      stageType: row.deal.stage.type,
    },
    acceptedVersion:
      series.find((entry) => entry.status === 'ACCEPTED')?.version ?? null,
    draftVersion:
      series.find((entry) => entry.status === 'DRAFT')?.version ?? null,
    hasHtml: row.htmlStorageKey !== null,
    decidedVia: row.decidedVia,
  };
}
