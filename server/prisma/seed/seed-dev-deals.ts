import {
  PrismaClient,
  type BillingInterval,
  type DealLostReason,
  type VatMode,
} from '../../src/generated/prisma/client';
import { splitVat } from '../../src/common/vat';
import { DEFAULT_VAT_RATE, parseVatSetting } from '../../src/settings/vat';

export type DevDealsSummary = {
  skipped: boolean;
  dealsCreated: number;
  dealsExisting: number;
  dealsSkippedNoCompany: number;
  historyRowsCreated: number;
};

type DevDeal = {
  // Fixed v4 id: a second run finds the deal and skips it.
  id: string;
  title: string;
  // Account lookup key: normalizedDomain (the same keys seed-dev-accounts uses).
  accountDomain: string;
  stage: 'Proposal' | 'Negotiation' | 'Awaiting Payment' | 'Lost';
  amount?: string;
  currency: 'AED' | 'USD';
  billingInterval: BillingInterval;
  // Default ADDED.
  vatMode?: VatMode;
  // Catalog link by normalized name (the starter services and dev packages). Left null when it is missing.
  service?: string;
  package?: string;
  // Days from now; negative is in the past.
  closeInDays?: number;
  lostReason?: DealLostReason;
  lostNote?: string;
  // Index into the list of people who can own deals.
  owner: number;
  daysAgo: number;
};

// No deal is Won: that stage is set only by the first recorded payment (feature 22).
const DEV_DEALS: DevDeal[] = [
  {
    id: '5b1f7c52-3d1e-4c0a-9a41-6f0d2b7e8a01',
    title: 'Monthly bookkeeping and VAT returns',
    accountDomain: 'alnoor-trading.example',
    stage: 'Proposal',
    amount: '1000.00',
    currency: 'AED',
    billingInterval: 'MONTHLY',
    service: 'accounting and bookkeeping',
    closeInDays: 21,
    owner: 0,
    daysAgo: 6,
  },
  {
    id: '8c2e4a67-91b3-4f5d-8e12-3a7c5d9f0b02',
    title: 'Corporate tax registration and filing',
    accountDomain: 'gulfhorizon.example',
    stage: 'Proposal',
    currency: 'AED',
    billingInterval: 'ONE_TIME',
    owner: 1,
    daysAgo: 3,
  },
  {
    id: '2d9a6b13-7e44-4b8c-a5f0-1c3e8d7a4b03',
    title: 'Quarterly VAT filing',
    accountDomain: 'desertrose.example',
    stage: 'Negotiation',
    amount: '2500.00',
    currency: 'AED',
    billingInterval: 'QUARTERLY',
    closeInDays: -4,
    owner: 0,
    daysAgo: 18,
  },
  {
    id: 'e4f08d29-5a6b-4c71-b3d8-9e2a7f1c6d04',
    title: 'Annual audit',
    accountDomain: 'falconlogistics.example',
    stage: 'Negotiation',
    amount: '12500.50',
    currency: 'USD',
    billingInterval: 'YEARLY',
    closeInDays: 14,
    owner: 1,
    daysAgo: 25,
  },
  {
    id: '71c3b5e8-2f90-4d16-8a47-b6d0e9a35c05',
    title: 'Payroll processing and WPS',
    accountDomain: 'pearltech.example',
    stage: 'Awaiting Payment',
    amount: '1800.00',
    currency: 'AED',
    billingInterval: 'MONTHLY',
    vatMode: 'INCLUDED',
    closeInDays: 5,
    owner: 0,
    daysAgo: 30,
  },
  {
    id: 'a96d1e40-c8b2-4e35-9f7a-2d5b8c0e1f06',
    title: 'Company set-up and licensing support',
    accountDomain: 'sandstone.example',
    stage: 'Awaiting Payment',
    amount: '7500.00',
    currency: 'USD',
    billingInterval: 'ONE_TIME',
    closeInDays: 9,
    owner: 1,
    daysAgo: 40,
  },
  {
    id: '3e7b9c24-d1a5-4f68-b02e-8a4c6d7e9b07',
    title: 'Bookkeeping package',
    accountDomain: 'oasisholdings.example',
    stage: 'Lost',
    amount: '950.00',
    currency: 'AED',
    billingInterval: 'MONTHLY',
    package: 'starter',
    lostReason: 'PRICE_TOO_HIGH',
    owner: 0,
    daysAgo: 55,
  },
  {
    id: 'c05a8f71-4b2d-4e93-a6c1-7f3d9e2b5a08',
    title: 'Transfer pricing study',
    accountDomain: 'oasisholdings.example',
    stage: 'Lost',
    amount: '4200.00',
    currency: 'USD',
    billingInterval: 'YEARLY',
    lostReason: 'OTHER',
    lostNote: 'They decided to handle it with their group finance team.',
    owner: 1,
    daysAgo: 70,
  },
];

const FIRST_STAGE = 'Proposal';
const DAY_MS = 86_400_000;

/** Dev-only sample data. Idempotent; never changes an existing deal. */
export async function seedDevDeals(
  prisma: Pick<PrismaClient, '$transaction'>,
  adminEmail: string,
  nodeEnv: string | undefined = process.env.NODE_ENV,
): Promise<DevDealsSummary> {
  const summary: DevDealsSummary = {
    skipped: false,
    dealsCreated: 0,
    dealsExisting: 0,
    dealsSkippedNoCompany: 0,
    historyRowsCreated: 0,
  };
  if (nodeEnv === 'production') return { ...summary, skipped: true };

  return prisma.$transaction(
    async (tx) => {
      const admin = await tx.user.findUnique({
        where: { email: adminEmail.trim().toLowerCase() },
        select: { id: true, companyId: true },
      });
      if (!admin) {
        throw new Error('Seed admin user not found; run the core seed first');
      }
      const { id: adminId, companyId } = admin;
      const vatSetting = await tx.setting.findUnique({
        where: { companyId_key: { companyId, key: 'VAT' } },
      });
      const vatRate =
        parseVatSetting(vatSetting?.value)?.rate ?? DEFAULT_VAT_RATE;

      const pipeline = await tx.pipeline.findFirst({
        where: { companyId, isDefault: true },
        select: { id: true },
      });
      if (!pipeline) return { ...summary, skipped: true };
      const stages = await tx.pipelineStage.findMany({
        where: { companyId, pipelineId: pipeline.id, archivedAt: null },
        select: { id: true, normalizedName: true },
      });
      const stageId = (name: string): string | undefined =>
        stages.find((s) => s.normalizedName === name.toLowerCase())?.id;
      const firstStageId = stageId(FIRST_STAGE);
      if (!firstStageId) return { ...summary, skipped: true };

      // Same owner rule as the dev leads: admin first, then the rest by email.
      const people = await tx.user.findMany({
        where: {
          companyId,
          isActive: true,
          NOT: { companyRole: { systemRole: 'SERVICE_STAFF' } },
        },
        orderBy: { email: 'asc' },
        select: { id: true },
      });
      const ownerIds = [
        adminId,
        ...people.map((p) => p.id).filter((id) => id !== adminId),
      ];
      const personAt = (i: number): string => ownerIds[i % ownerIds.length];

      for (const def of DEV_DEALS) {
        const existing = await tx.deal.findUnique({
          where: { id: def.id },
          select: { id: true },
        });
        if (existing) {
          summary.dealsExisting++;
          continue;
        }

        const account = await tx.account.findUnique({
          where: {
            companyId_normalizedDomain: {
              companyId,
              normalizedDomain: def.accountDomain,
            },
          },
          select: { id: true, archivedAt: true },
        });
        const targetStageId = stageId(def.stage);
        if (!account || account.archivedAt || !targetStageId) {
          summary.dealsSkippedNoCompany++;
          continue;
        }
        const contact = await tx.contact.findFirst({
          where: { companyId, accountId: account.id, archivedAt: null },
          orderBy: [{ isPrimary: 'desc' }, { createdAt: 'asc' }],
          select: { id: true },
        });

        const ownerId = personAt(def.owner);
        const created = new Date(Date.now() - def.daysAgo * DAY_MS);
        const moved = new Date(created.getTime() + 2 * DAY_MS);
        const isLost = def.stage === 'Lost';
        const closeDate =
          def.closeInDays === undefined
            ? null
            : new Date(Date.now() + def.closeInDays * DAY_MS);

        // The Deal_vat_split CHECK refuses an amount without its split.
        const vatMode = def.vatMode ?? 'ADDED';
        const split = def.amount
          ? splitVat(def.amount, vatMode, vatRate, def.currency)
          : null;
        const service = def.service
          ? await tx.service.findUnique({
              where: {
                companyId_normalizedName: {
                  companyId,
                  normalizedName: def.service,
                },
              },
              select: { id: true },
            })
          : null;
        const pack = def.package
          ? await tx.servicePackage.findUnique({
              where: {
                companyId_normalizedName: {
                  companyId,
                  normalizedName: def.package,
                },
              },
              select: { id: true },
            })
          : null;

        await tx.deal.create({
          data: {
            id: def.id,
            companyId,
            ownerId,
            createdById: ownerId,
            title: def.title,
            accountId: account.id,
            primaryContactId: contact?.id ?? null,
            pipelineId: pipeline.id,
            stageId: targetStageId,
            amount: def.amount ?? null,
            vatMode,
            vatRate: split ? vatRate : null,
            netAmount: split?.net ?? null,
            vatAmount: split?.vat ?? null,
            serviceId: service?.id ?? null,
            packageId: pack?.id ?? null,
            currency: def.currency,
            billingInterval: def.billingInterval,
            expectedCloseDate: closeDate
              ? new Date(closeDate.toISOString().slice(0, 10))
              : null,
            closedAt: isLost ? moved : null,
            lostReason: isLost ? (def.lostReason ?? null) : null,
            lostNote: isLost ? (def.lostNote ?? null) : null,
            createdAt: created,
            updatedAt:
              isLost || targetStageId !== firstStageId ? moved : created,
          },
        });
        summary.dealsCreated++;

        await tx.dealStageHistory.create({
          data: {
            companyId,
            dealId: def.id,
            fromStageId: null,
            toStageId: firstStageId,
            changedById: ownerId,
            changedAt: created,
          },
        });
        summary.historyRowsCreated++;
        if (targetStageId !== firstStageId) {
          await tx.dealStageHistory.create({
            data: {
              companyId,
              dealId: def.id,
              fromStageId: firstStageId,
              toStageId: targetStageId,
              changedById: ownerId,
              changedAt: moved,
            },
          });
          summary.historyRowsCreated++;
        }
      }
      return summary;
    },
    { timeout: 120_000, maxWait: 30_000 },
  );
}
