import {
  PrismaClient,
  type BillingInterval,
} from '../../src/generated/prisma/client';

export type StarterService = {
  name: string;
  defaultFrequency: BillingInterval;
};

/** Ten usual UAE services, in list order. No prices: the firm sets those. */
export const STARTER_SERVICES: readonly StarterService[] = [
  { name: 'Accounting and bookkeeping', defaultFrequency: 'MONTHLY' },
  { name: 'VAT registration', defaultFrequency: 'ONE_TIME' },
  { name: 'VAT return filing', defaultFrequency: 'QUARTERLY' },
  { name: 'Corporate tax registration', defaultFrequency: 'ONE_TIME' },
  { name: 'Corporate tax return', defaultFrequency: 'YEARLY' },
  { name: 'Financial statements', defaultFrequency: 'YEARLY' },
  { name: 'Audit support', defaultFrequency: 'YEARLY' },
  { name: 'Payroll and WPS', defaultFrequency: 'MONTHLY' },
  { name: 'AML registration (goAML)', defaultFrequency: 'ONE_TIME' },
  { name: 'Transfer pricing documentation', defaultFrequency: 'YEARLY' },
];

/**
 * Runs inside the caller transaction. Inserts the starter list only when the
 * company has no Service row at all (archived included), so a service the firm
 * deleted or renamed never comes back.
 */
export async function seedServices(
  tx: Pick<PrismaClient, 'service'>,
  companyId: string,
): Promise<{ created: number }> {
  const existing = await tx.service.count({ where: { companyId } });
  if (existing > 0) return { created: 0 };
  const result = await tx.service.createMany({
    data: STARTER_SERVICES.map((s, position) => ({
      companyId,
      name: s.name,
      normalizedName: s.name.toLowerCase(),
      defaultFrequency: s.defaultFrequency,
      position,
      createdById: null,
    })),
  });
  return { created: result.count };
}
