import { Prisma, type PrismaClient } from '../../src/generated/prisma/client';
import { companyDay } from '../../src/common/company-time';
import { periodEndOf } from '../../src/proformas/proforma-period';

export type DevEngagementsSummary = {
  skipped: boolean;
  engagementsCreated: number;
};

const SKIPPED: DevEngagementsSummary = {
  skipped: true,
  engagementsCreated: 0,
};

/**
 * Dev-only sample data: one deal with an ACCEPTED quotation and no engagement is set up as a client
 * (plan 21, 3.3). Start date is the company's today. Writes the engagement, its first period (due
 * on the first day, paid in full by one MANUAL payment of the admin, plan 22), the services of the quotation's lines (a package's included services
 * too), ticks the account's primary contact as a billing contact and joins a live first-payment
 * proforma with the same currency and total to the period. The figures follow the same rule as the
 * service: amount = the quotation total, net = total - VAT, all Decimal.
 *
 * Skipped in production and when no deal has an accepted quotation (the dev seed makes only a
 * draft, so a fresh database skips this). Idempotent: skipped once the company has any engagement, so only one sample is ever made.
 */
export async function seedDevEngagements(
  prisma: Pick<PrismaClient, '$transaction'>,
  adminEmail: string,
  nodeEnv: string | undefined = process.env.NODE_ENV,
): Promise<DevEngagementsSummary> {
  if (nodeEnv === 'production') return SKIPPED;

  return prisma.$transaction(
    async (tx) => {
      const admin = await tx.user.findUnique({
        where: { email: adminEmail.trim().toLowerCase() },
        select: { id: true, companyId: true },
      });
      if (!admin) return SKIPPED;
      const { id: adminId, companyId } = admin;

      // One sample only: any existing setup means an earlier run (or a person) already did it.
      if ((await tx.engagement.count({ where: { companyId } })) > 0)
        return SKIPPED;

      const quotation = await tx.quotation.findFirst({
        where: {
          companyId,
          status: 'ACCEPTED',
          deal: {
            archivedAt: null,
            account: { archivedAt: null },
            engagement: null,
          },
        },
        orderBy: { createdAt: 'asc' },
        select: {
          id: true,
          dealId: true,
          currency: true,
          billingInterval: true,
          vatRate: true,
          vatAmount: true,
          total: true,
          deal: {
            select: { accountId: true, stage: { select: { type: true } } },
          },
          items: { select: { serviceId: true, packageId: true } },
        },
      });
      if (!quotation || quotation.deal.stage.type === 'LOST') return SKIPPED;

      const company = await tx.company.findUniqueOrThrow({
        where: { id: companyId },
        select: { timezone: true },
      });
      const startDay = companyDay(new Date(), company.timezone);
      const start = new Date(`${startDay}T00:00:00.000Z`);
      const interval = quotation.billingInterval;
      const endDay =
        interval === 'ONE_TIME' ? null : periodEndOf(startDay, interval);
      const net = quotation.total.minus(quotation.vatAmount);

      const engagement = await tx.engagement.create({
        data: {
          companyId,
          accountId: quotation.deal.accountId,
          dealId: quotation.dealId,
          quotationId: quotation.id,
          billingInterval: interval,
          startDate: start,
          currency: quotation.currency,
          vatRate: quotation.vatRate,
          netAmount: net,
          vatAmount: quotation.vatAmount,
          amount: quotation.total,
          createdById: adminId,
          cycles: {
            create: {
              companyId,
              sequence: 1,
              periodStart: start,
              periodEnd:
                endDay === null ? null : new Date(`${endDay}T00:00:00.000Z`),
              dueDate: start,
              currency: quotation.currency,
              netAmount: net,
              vatAmount: quotation.vatAmount,
              amount: quotation.total,
            },
          },
        },
        select: { id: true, cycles: { select: { id: true } } },
      });
      const cycleId = engagement.cycles[0]?.id;

      // Services: lines linked to a service, and the included services of linked packages.
      const serviceIds = new Set<string>();
      for (const item of quotation.items) {
        if (item.serviceId) serviceIds.add(item.serviceId);
      }
      const packageIds = quotation.items.flatMap((i) =>
        i.packageId ? [i.packageId] : [],
      );
      if (packageIds.length > 0) {
        const members = await tx.packageService.findMany({
          where: { companyId, packageId: { in: packageIds }, included: true },
          select: { serviceId: true },
        });
        for (const m of members) serviceIds.add(m.serviceId);
      }
      if (serviceIds.size > 0) {
        const services = await tx.service.findMany({
          where: { companyId, id: { in: [...serviceIds] }, archivedAt: null },
          select: { id: true, defaultFrequency: true },
        });
        await tx.clientService.createMany({
          data: services.map((s) => ({
            companyId,
            engagementId: engagement.id,
            accountId: quotation.deal.accountId,
            serviceId: s.id,
            frequency: s.defaultFrequency,
            startDate: start,
          })),
        });
      }

      // The primary contact gets the bills.
      await tx.contact.updateMany({
        where: {
          companyId,
          accountId: quotation.deal.accountId,
          isPrimary: true,
          archivedAt: null,
          email: { not: null },
        },
        data: { isBillingContact: true },
      });

      // Join a live first-payment proforma that asks for the same money.
      if (cycleId !== undefined) {
        await tx.proformaInvoice.updateMany({
          where: {
            companyId,
            dealId: quotation.dealId,
            purpose: 'FIRST_PAYMENT',
            status: { in: ['DRAFT', 'SENT'] },
            currency: quotation.currency,
            total: new Prisma.Decimal(quotation.total),
            billingCycleId: null,
          },
          data: { billingCycleId: cycleId },
        });
      }

      // A paid first period (plan 22, 3.4): one MANUAL payment by the admin for the whole amount,
      // so the Billing page has an Active client in dev. The same results as the service: the
      // period is Paid, the engagement Active, a prospect becomes an active client and an open
      // deal is won with one stage-history row.
      if (cycleId !== undefined) {
        await tx.payment.create({
          data: {
            companyId,
            dealId: quotation.dealId,
            billingCycleId: cycleId,
            source: 'MANUAL',
            amount: quotation.total,
            currency: quotation.currency,
            paidOn: start,
            method: 'BANK_TRANSFER',
            reference: 'Seed',
            recordedById: adminId,
          },
          select: { id: true },
        });
        await tx.billingCycle.update({
          where: { id: cycleId },
          data: { paidAmount: quotation.total, status: 'PAID' },
        });
        await tx.engagement.update({
          where: { id: engagement.id },
          data: { status: 'ACTIVE', activatedAt: new Date() },
        });
        await tx.account.updateMany({
          where: {
            id: quotation.deal.accountId,
            companyId,
            status: 'PROSPECT',
          },
          data: { status: 'ACTIVE' },
        });
        const deal = await tx.deal.findUniqueOrThrow({
          where: { id: quotation.dealId },
          select: { pipelineId: true, stageId: true },
        });
        const won = await tx.pipelineStage.findFirst({
          where: {
            companyId,
            pipelineId: deal.pipelineId,
            type: 'WON',
            archivedAt: null,
          },
          orderBy: { position: 'asc' },
          select: { id: true },
        });
        if (won && quotation.deal.stage.type === 'OPEN') {
          const at = new Date();
          await tx.deal.update({
            where: { id: quotation.dealId },
            data: { stageId: won.id, closedAt: at },
          });
          await tx.dealStageHistory.create({
            data: {
              companyId,
              dealId: quotation.dealId,
              fromStageId: deal.stageId,
              toStageId: won.id,
              changedById: adminId,
              changedAt: at,
            },
          });
        }
      }
      return { skipped: false, engagementsCreated: 1 };
    },
    { timeout: 60_000, maxWait: 30_000 },
  );
}
