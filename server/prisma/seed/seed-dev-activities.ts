import { PrismaClient } from '../../src/generated/prisma/client';

export type DevActivitiesSummary = {
  skipped: boolean;
  activitiesCreated: number;
};

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;

// Same keys the dev accounts and deals use.
const ACCOUNT_DOMAIN = 'alnoor-trading.example';
const DEAL_ID = '5b1f7c52-3d1e-4c0a-9a41-6f0d2b7e8a01';

/**
 * Dev-only sample data: one note on a company, one email on one of its
 * contacts, one call and one meeting on one of its deals. Skipped when any
 * activity without a lead exists, so a second run adds nothing.
 */
export async function seedDevActivities(
  prisma: Pick<PrismaClient, '$transaction'>,
  adminEmail: string,
  nodeEnv: string | undefined = process.env.NODE_ENV,
): Promise<DevActivitiesSummary> {
  const summary: DevActivitiesSummary = {
    skipped: false,
    activitiesCreated: 0,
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
      const { id: authorId, companyId } = admin;

      const existing = await tx.activity.count({
        where: { companyId, leadId: null },
      });
      if (existing > 0) return { ...summary, skipped: true };

      const account = await tx.account.findUnique({
        where: {
          companyId_normalizedDomain: {
            companyId,
            normalizedDomain: ACCOUNT_DOMAIN,
          },
        },
        select: { id: true },
      });
      const deal = await tx.deal.findFirst({
        where: { id: DEAL_ID, companyId, accountId: account?.id },
        select: { id: true },
      });
      if (!account || !deal) return { ...summary, skipped: true };

      const contact = await tx.contact.findFirst({
        where: { companyId, accountId: account.id, archivedAt: null },
        orderBy: [{ isPrimary: 'desc' }, { createdAt: 'asc' }],
        select: { id: true },
      });

      const now = Date.now();
      const rows = [
        {
          type: 'NOTE' as const,
          accountId: account.id,
          body: 'Prefers invoices by email. Year end is 31 December.',
          occurredAt: new Date(now - 5 * DAY_MS),
        },
        ...(contact
          ? [
              {
                type: 'EMAIL' as const,
                contactId: contact.id,
                subject: 'Price list',
                body: 'Sent the monthly bookkeeping price list and asked for the last VAT return.',
                occurredAt: new Date(now - 3 * DAY_MS),
              },
            ]
          : []),
        {
          type: 'CALL' as const,
          dealId: deal.id,
          body: 'Walked through the scope. They want VAT returns included.',
          occurredAt: new Date(now - 2 * DAY_MS),
        },
        {
          type: 'MEETING' as const,
          dealId: deal.id,
          subject: 'VAT review',
          body: 'Reviewed the last four returns together. Agreed to a trial month.',
          occurredAt: new Date(now - DAY_MS - 2 * HOUR_MS),
        },
      ];

      for (const row of rows) {
        await tx.activity.create({
          data: { companyId, authorId, ...row },
        });
        summary.activitiesCreated++;
      }
      return summary;
    },
    { timeout: 60_000, maxWait: 30_000 },
  );
}
