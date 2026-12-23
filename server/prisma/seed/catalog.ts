import {
  PrismaClient,
  type BillingInterval,
} from '../../src/generated/prisma/client';

export type StarterService = {
  name: string;
  defaultFrequency: BillingInterval;
  /** Starter due rule: work is due this long after the period ends. */
  dueMonthsAfter: number;
  dueDaysAfter: number;
};

/** Ten usual UAE services, in list order. No prices: the firm sets those. */
export const STARTER_SERVICES: readonly StarterService[] = [
  {
    name: 'Accounting and bookkeeping',
    defaultFrequency: 'MONTHLY',
    dueMonthsAfter: 0,
    dueDaysAfter: 15,
  },
  {
    name: 'VAT registration',
    defaultFrequency: 'ONE_TIME',
    dueMonthsAfter: 0,
    dueDaysAfter: 14,
  },
  {
    name: 'VAT return filing',
    defaultFrequency: 'QUARTERLY',
    dueMonthsAfter: 0,
    dueDaysAfter: 28,
  },
  {
    name: 'Corporate tax registration',
    defaultFrequency: 'ONE_TIME',
    dueMonthsAfter: 0,
    dueDaysAfter: 14,
  },
  {
    name: 'Corporate tax return',
    defaultFrequency: 'YEARLY',
    dueMonthsAfter: 9,
    dueDaysAfter: 0,
  },
  {
    name: 'Financial statements',
    defaultFrequency: 'YEARLY',
    dueMonthsAfter: 3,
    dueDaysAfter: 0,
  },
  {
    name: 'Audit support',
    defaultFrequency: 'YEARLY',
    dueMonthsAfter: 6,
    dueDaysAfter: 0,
  },
  {
    name: 'Payroll and WPS',
    defaultFrequency: 'MONTHLY',
    dueMonthsAfter: 0,
    dueDaysAfter: 0,
  },
  {
    name: 'AML registration (goAML)',
    defaultFrequency: 'ONE_TIME',
    dueMonthsAfter: 0,
    dueDaysAfter: 14,
  },
  {
    name: 'Transfer pricing documentation',
    defaultFrequency: 'YEARLY',
    dueMonthsAfter: 9,
    dueDaysAfter: 0,
  },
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
      dueMonthsAfter: s.dueMonthsAfter,
      dueDaysAfter: s.dueDaysAfter,
      position,
      createdById: null,
    })),
  });
  return { created: result.count };
}

/**
 * Runs inside the caller transaction. Writes the starter due rule onto starter services (never
 * edited by a person: createdById null) that still hold 0 and 0, so an edited service is never
 * overwritten. Idempotent.
 */
export async function seedServiceDueRules(
  tx: Pick<PrismaClient, 'service'>,
  companyId: string,
): Promise<{ updated: number }> {
  let updated = 0;
  for (const s of STARTER_SERVICES) {
    if (s.dueMonthsAfter === 0 && s.dueDaysAfter === 0) continue;
    const res = await tx.service.updateMany({
      where: {
        companyId,
        normalizedName: s.name.toLowerCase(),
        createdById: null,
        dueMonthsAfter: 0,
        dueDaysAfter: 0,
      },
      data: {
        dueMonthsAfter: s.dueMonthsAfter,
        dueDaysAfter: s.dueDaysAfter,
      },
    });
    updated += res.count;
  }
  return { updated };
}
