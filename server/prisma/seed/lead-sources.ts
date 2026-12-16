import { PrismaClient } from '../../src/generated/prisma/client';

export type SeedLeadSource = {
  name: string;
  systemKey: 'META_LEAD_ADS' | null;
};

export const LEAD_SOURCE_SEEDS: readonly SeedLeadSource[] = [
  { name: 'Website', systemKey: null },
  { name: 'WhatsApp', systemKey: null },
  { name: 'Phone call', systemKey: null },
  { name: 'Walk-in', systemKey: null },
  { name: 'Client referral', systemKey: null },
  { name: 'Partner referral', systemKey: null },
  { name: 'Google Ads', systemKey: null },
  { name: 'Meta Ads', systemKey: 'META_LEAD_ADS' },
  { name: 'LinkedIn', systemKey: null },
  { name: 'Email campaign', systemKey: null },
  { name: 'Event or exhibition', systemKey: null },
  { name: 'Other', systemKey: null },
];

export type ExistingLeadSource = {
  id: string;
  normalizedName: string;
  position: number;
  systemKey: string | null;
};

export type NewLeadSource = {
  name: string;
  normalizedName: string;
  systemKey: 'META_LEAD_ADS' | null;
  position: number;
};

export type LeadSourcePlan = {
  create: NewLeadSource[];
  /** Existing row that should receive a missing systemKey. */
  attachKey: { id: string; systemKey: 'META_LEAD_ADS' }[];
};

function normalize(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLowerCase();
}

/**
 * Pure decision. Empty list: insert all. Otherwise insert nothing, except a
 * missing systemKey is restored: attached to the row with the same normalized
 * name, else added last.
 */
export function planLeadSources(
  existing: readonly ExistingLeadSource[],
  seeds: readonly SeedLeadSource[] = LEAD_SOURCE_SEEDS,
): LeadSourcePlan {
  if (existing.length === 0) {
    return {
      create: seeds.map((s, i) => ({
        name: s.name,
        normalizedName: normalize(s.name),
        systemKey: s.systemKey,
        position: i,
      })),
      attachKey: [],
    };
  }
  const plan: LeadSourcePlan = { create: [], attachKey: [] };
  let nextPosition = Math.max(...existing.map((e) => e.position)) + 1;
  for (const seed of seeds) {
    if (!seed.systemKey) continue;
    if (existing.some((e) => e.systemKey === seed.systemKey)) continue;
    const norm = normalize(seed.name);
    const match = existing.find((e) => e.normalizedName === norm);
    if (match) {
      plan.attachKey.push({ id: match.id, systemKey: seed.systemKey });
    } else {
      plan.create.push({
        name: seed.name,
        normalizedName: norm,
        systemKey: seed.systemKey,
        position: nextPosition++,
      });
    }
  }
  return plan;
}

/** Runs inside the caller transaction: one read, one createMany. */
export async function seedLeadSources(
  tx: Pick<PrismaClient, 'leadSource'>,
  companyId: string,
): Promise<{ created: number }> {
  const existing = await tx.leadSource.findMany({
    where: { companyId },
    select: { id: true, normalizedName: true, position: true, systemKey: true },
  });
  const plan = planLeadSources(existing);
  if (plan.create.length > 0) {
    await tx.leadSource.createMany({
      data: plan.create.map((c) => ({ ...c, companyId })),
      skipDuplicates: true,
    });
  }
  for (const a of plan.attachKey) {
    await tx.leadSource.update({
      where: { id: a.id },
      data: { systemKey: a.systemKey },
    });
  }
  return { created: plan.create.length };
}
