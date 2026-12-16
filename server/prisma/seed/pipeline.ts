import { PrismaClient } from '../../src/generated/prisma/client';

export type SeedPipelineStage = {
  name: string;
  type: 'OPEN' | 'WON' | 'LOST';
  systemKey: 'AWAITING_PAYMENT' | null;
  probability: number;
};

export const DEFAULT_PIPELINE_NAME = 'Sales pipeline';

/** Array index is the position. Open stages first, then Won, then Lost. */
export const PIPELINE_STAGE_SEEDS: readonly SeedPipelineStage[] = [
  { name: 'Proposal', type: 'OPEN', systemKey: null, probability: 30 },
  { name: 'Negotiation', type: 'OPEN', systemKey: null, probability: 60 },
  {
    name: 'Awaiting Payment',
    type: 'OPEN',
    systemKey: 'AWAITING_PAYMENT',
    probability: 90,
  },
  { name: 'Won', type: 'WON', systemKey: null, probability: 100 },
  { name: 'Lost', type: 'LOST', systemKey: null, probability: 0 },
];

/**
 * Runs inside the caller transaction. Creates the default pipeline only when
 * the company has none, so later edits are never overwritten.
 */
export async function seedPipeline(
  tx: Pick<PrismaClient, 'pipeline'>,
  companyId: string,
): Promise<{ created: boolean }> {
  const existing = await tx.pipeline.count({ where: { companyId } });
  if (existing > 0) return { created: false };
  await tx.pipeline.create({
    data: {
      companyId,
      name: DEFAULT_PIPELINE_NAME,
      isDefault: true,
      stages: {
        create: PIPELINE_STAGE_SEEDS.map((s, position) => ({
          companyId,
          name: s.name,
          normalizedName: s.name.toLowerCase(),
          type: s.type,
          systemKey: s.systemKey,
          position,
          probability: s.probability,
        })),
      },
    },
  });
  return { created: true };
}
