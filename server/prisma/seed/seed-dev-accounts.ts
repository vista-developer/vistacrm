import { PrismaClient } from '../../src/generated/prisma/client';

export type DevAccountsSummary = {
  skipped: boolean;
  accountsCreated: number;
  accountsExisting: number;
  tagsCreated: number;
  tagsExisting: number;
};

type DevAccount = {
  name: string;
  normalizedName: string;
  website?: string;
  normalizedDomain?: string;
  industry: string;
  size: string;
  city: string;
  region: string;
  parentKey?: string;
  tags: string[];
};

// Normalized values are precomputed here so the seed has no dependency on src/.
// Key for lookup: normalizedDomain, or normalizedName when there is no domain.
const DEV_ACCOUNTS: DevAccount[] = [
  {
    name: 'Al Noor Trading LLC',
    normalizedName: 'al noor trading',
    website: 'alnoor-trading.example',
    normalizedDomain: 'alnoor-trading.example',
    industry: 'TRADING',
    size: '11-50',
    city: 'Dubai',
    region: 'Dubai',
    tags: ['VAT'],
  },
  {
    name: 'Gulf Horizon Real Estate',
    normalizedName: 'gulf horizon real estate',
    website: 'gulfhorizon.example',
    normalizedDomain: 'gulfhorizon.example',
    industry: 'REAL_ESTATE',
    size: '51-200',
    city: 'Abu Dhabi',
    region: 'Abu Dhabi',
    tags: ['Corporate Tax'],
  },
  {
    name: 'Desert Rose Hospitality FZE',
    normalizedName: 'desert rose hospitality',
    website: 'desertrose.example',
    normalizedDomain: 'desertrose.example',
    industry: 'HOSPITALITY',
    size: '51-200',
    city: 'Sharjah',
    region: 'Sharjah',
    tags: ['VAT', 'Corporate Tax'],
  },
  {
    name: 'Falcon Logistics DMCC',
    normalizedName: 'falcon logistics',
    website: 'falconlogistics.example',
    normalizedDomain: 'falconlogistics.example',
    industry: 'LOGISTICS',
    size: '201-500',
    city: 'Dubai',
    region: 'Dubai',
    tags: [],
  },
  {
    name: 'Pearl Tech Solutions',
    normalizedName: 'pearl tech solutions',
    website: 'pearltech.example',
    normalizedDomain: 'pearltech.example',
    industry: 'TECHNOLOGY',
    size: '1-10',
    city: 'Ajman',
    region: 'Ajman',
    tags: ['VAT'],
  },
  {
    name: 'Sandstone Construction LLC',
    normalizedName: 'sandstone construction',
    website: 'sandstone.example',
    normalizedDomain: 'sandstone.example',
    industry: 'CONSTRUCTION',
    size: '201-500',
    city: 'Ras Al Khaimah',
    region: 'Ras Al Khaimah',
    tags: [],
  },
  {
    name: 'Oasis Holdings',
    normalizedName: 'oasis holdings',
    website: 'oasisholdings.example',
    normalizedDomain: 'oasisholdings.example',
    industry: 'FINANCIAL_SERVICES',
    size: '51-200',
    city: 'Dubai',
    region: 'Dubai',
    tags: ['Corporate Tax'],
  },
  // Child of Oasis Holdings, no website: looked up by normalizedName.
  {
    name: 'Oasis Retail LLC',
    normalizedName: 'oasis retail',
    industry: 'RETAIL',
    size: '11-50',
    city: 'Fujairah',
    region: 'Fujairah',
    parentKey: 'oasisholdings.example',
    tags: [],
  },
];

const DEV_TAGS = ['VAT', 'Corporate Tax'];

/** Dev-only sample data. Idempotent; never overwrites existing rows. */
export async function seedDevAccounts(
  prisma: Pick<PrismaClient, '$transaction'>,
  adminEmail: string,
  nodeEnv: string | undefined = process.env.NODE_ENV,
): Promise<DevAccountsSummary> {
  if (nodeEnv === 'production') {
    return {
      skipped: true,
      accountsCreated: 0,
      accountsExisting: 0,
      tagsCreated: 0,
      tagsExisting: 0,
    };
  }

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
      const summary: DevAccountsSummary = {
        skipped: false,
        accountsCreated: 0,
        accountsExisting: 0,
        tagsCreated: 0,
        tagsExisting: 0,
      };

      const tagIds = new Map<string, string>();
      for (const name of DEV_TAGS) {
        const normalizedName = name.toLowerCase();
        const existing = await tx.tag.findUnique({
          where: { companyId_normalizedName: { companyId, normalizedName } },
          select: { id: true },
        });
        if (existing) {
          tagIds.set(name, existing.id);
          summary.tagsExisting++;
        } else {
          const tag = await tx.tag.create({
            data: { companyId, name, normalizedName, createdById: adminId },
          });
          tagIds.set(name, tag.id);
          summary.tagsCreated++;
        }
      }

      const accountIds = new Map<string, string>(); // normalizedDomain -> id
      for (const def of DEV_ACCOUNTS) {
        const existing = def.normalizedDomain
          ? await tx.account.findUnique({
              where: {
                companyId_normalizedDomain: {
                  companyId,
                  normalizedDomain: def.normalizedDomain,
                },
              },
              select: { id: true },
            })
          : await tx.account.findFirst({
              where: {
                companyId,
                normalizedDomain: null,
                normalizedName: def.normalizedName,
              },
              select: { id: true },
            });
        let id: string;
        if (existing) {
          id = existing.id;
          summary.accountsExisting++;
        } else {
          const created = await tx.account.create({
            data: {
              companyId,
              ownerId: adminId,
              createdById: adminId,
              parentAccountId: def.parentKey
                ? accountIds.get(def.parentKey)
                : undefined,
              name: def.name,
              normalizedName: def.normalizedName,
              website: def.website,
              normalizedDomain: def.normalizedDomain,
              status: 'PROSPECT',
              industry: def.industry,
              size: def.size,
              city: def.city,
              region: def.region,
              country: 'AE',
            },
          });
          id = created.id;
          summary.accountsCreated++;
          for (const tagName of def.tags) {
            await tx.entityTag.create({
              data: { companyId, tagId: tagIds.get(tagName)!, accountId: id },
            });
          }
        }
        if (def.normalizedDomain) accountIds.set(def.normalizedDomain, id);
      }
      return summary;
    },
    { timeout: 120_000, maxWait: 30_000 },
  );
}
