/**
 * Engagement rows to what a reader may see (plan 21, 4.4). Pure: the service
 * loads the rows and the reader's rights; nothing here reads the database.
 */
import type { Prisma } from '../generated/prisma/client';
import { currencyDecimals } from '../settings/currencies';
import { dateOnly } from '../sales-documents/dates';
import type { BillingContactOption } from '../contacts/contacts.types';
import type { ClientServiceRow } from '../client-services/client-services.service';
import type { CycleProforma } from '../proformas/proformas.types';
import { engagementActions } from './engagement-rules';
import type { BillingCycleRow } from './billing.types';
import type { EngagementDetail, EngagementSummary } from './engagements.types';

export const ENGAGEMENT_SELECT = {
  id: true,
  status: true,
  billingInterval: true,
  startDate: true,
  endDate: true,
  currency: true,
  vatRate: true,
  netAmount: true,
  vatAmount: true,
  amount: true,
  activatedAt: true,
  createdAt: true,
  updatedAt: true,
  quotation: { select: { id: true, number: true, version: true } },
  createdBy: { select: { id: true, name: true } },
  deal: {
    select: {
      id: true,
      title: true,
      ownerId: true,
      owner: { select: { id: true, name: true } },
      account: { select: { id: true, name: true } },
    },
  },
  cycles: {
    where: { sequence: 1 },
    take: 1,
    select: {
      id: true,
      sequence: true,
      periodStart: true,
      periodEnd: true,
      dueDate: true,
      amount: true,
      paidAmount: true,
      status: true,
    },
  },
} satisfies Prisma.EngagementSelect;

export type EngagementRow = Prisma.EngagementGetPayload<{
  select: typeof ENGAGEMENT_SELECT;
}>;

/** Money in the currency's own decimals (JPY 952, not 952.00). */
export function fixed(value: Prisma.Decimal, currency: string): string {
  return value.toFixed(currencyDecimals(currency) ?? 2);
}

export function toSummary(
  row: Pick<
    EngagementRow,
    | 'id'
    | 'status'
    | 'billingInterval'
    | 'startDate'
    | 'endDate'
    | 'currency'
    | 'amount'
    | 'activatedAt'
  > & { deal: { id: string; title: string } },
): EngagementSummary {
  return {
    id: row.id,
    status: row.status,
    billingInterval: row.billingInterval,
    startDate: dateOnly(row.startDate),
    endDate: row.endDate === null ? null : dateOnly(row.endDate),
    currency: row.currency,
    amount: fixed(row.amount, row.currency),
    activatedAt: row.activatedAt?.toISOString() ?? null,
    deal: { id: row.deal.id, title: row.deal.title },
  };
}

/** What the reader is allowed, worked out by the service from the matrix and scope. */
export type EngagementReader = {
  /** QUOTATIONS view and the deal's owner in QUOTATIONS scope. */
  canViewQuotation: boolean;
  canEdit: boolean;
  canDelete: boolean;
};

export type EngagementViewInput = {
  row: EngagementRow;
  services: readonly ClientServiceRow[];
  contacts: {
    contacts: readonly BillingContactOption[];
    hiddenBilling: number;
  };
  /** The proforma that bills the first period, id already hidden when the reader may not open it. */
  proforma: CycleProforma | null;
  /** Money for the first payment is in or being confirmed. */
  received: { arrived: boolean; on: string | null };
  /** A live first proforma with other figures, not joined. */
  differs: { number: string } | null;
  /** The newest periods, newest first (plan 22, 4.3). */
  cycles?: readonly BillingCycleRow[];
  reader: EngagementReader;
};

export function toEngagementDetail(
  input: EngagementViewInput,
): EngagementDetail {
  const { row, reader } = input;
  const cycle = row.cycles[0];
  if (cycle === undefined) throw new Error('Engagement without a first period');
  return {
    ...toSummary(row),
    vatRate: row.vatRate.toFixed(2),
    netAmount: fixed(row.netAmount, row.currency),
    vatAmount: fixed(row.vatAmount, row.currency),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    createdBy: { id: row.createdBy.id, name: row.createdBy.name },
    account: { id: row.deal.account.id, name: row.deal.account.name },
    dealOwner: { id: row.deal.owner.id, name: row.deal.owner.name },
    quotation: reader.canViewQuotation
      ? {
          id: row.quotation.id,
          number: row.quotation.number,
          version: row.quotation.version,
        }
      : null,
    firstCycle: {
      id: cycle.id,
      sequence: cycle.sequence,
      periodStart: dateOnly(cycle.periodStart),
      periodEnd: cycle.periodEnd === null ? null : dateOnly(cycle.periodEnd),
      dueDate: dateOnly(cycle.dueDate),
      amount: fixed(cycle.amount, row.currency),
      paidAmount: fixed(cycle.paidAmount, row.currency),
      status: cycle.status,
      proforma: input.proforma,
    },
    firstPaymentReceived: input.received.arrived
      ? { on: input.received.on }
      : null,
    firstProformaDiffers: input.differs,
    cycles: [...(input.cycles ?? [])],
    services: input.services.map((service) => ({
      id: service.id,
      serviceId: service.serviceId,
      name: service.service.name,
      frequency: service.frequency,
      status: service.status,
      assignee: service.assignee,
    })),
    billingContacts: input.contacts.contacts
      .filter((contact) => contact.isBillingContact)
      .map((contact) => ({
        id: contact.id,
        name: contact.name,
        email: contact.email,
      })),
    hiddenBillingContacts: input.contacts.hiddenBilling,
    actions: engagementActions(
      { edit: reader.canEdit, delete: reader.canDelete },
      row.status,
      input.received.arrived,
    ),
  };
}
