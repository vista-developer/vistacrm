import {
  PrismaClient,
  type BillingInterval,
  type VatMode,
} from '../../src/generated/prisma/client';

export type DevCatalogSummary = {
  skipped: boolean;
  serviceRowsPriced: number;
  packagesCreated: number;
  packagesExisting: number;
};

type DevPrice = { interval: BillingInterval; amount: string; vatMode: VatMode };

// Keyed by the starter service's normalized name. AED. Most prices add VAT; two include it.
const SERVICE_PRICES: Record<string, DevPrice[]> = {
  'accounting and bookkeeping': [
    { interval: 'MONTHLY', amount: '1500.00', vatMode: 'ADDED' },
    { interval: 'QUARTERLY', amount: '4200.00', vatMode: 'INCLUDED' },
  ],
  'vat registration': [
    { interval: 'ONE_TIME', amount: '1050.00', vatMode: 'INCLUDED' },
  ],
  'vat return filing': [
    { interval: 'MONTHLY', amount: '300.00', vatMode: 'ADDED' },
    { interval: 'QUARTERLY', amount: '800.00', vatMode: 'ADDED' },
  ],
  'corporate tax registration': [
    { interval: 'ONE_TIME', amount: '1500.00', vatMode: 'ADDED' },
  ],
  'corporate tax return': [
    { interval: 'YEARLY', amount: '3000.00', vatMode: 'ADDED' },
  ],
  'financial statements': [
    { interval: 'YEARLY', amount: '2500.00', vatMode: 'ADDED' },
  ],
  'audit support': [
    { interval: 'YEARLY', amount: '6000.00', vatMode: 'ADDED' },
  ],
  'payroll and wps': [
    { interval: 'MONTHLY', amount: '600.00', vatMode: 'ADDED' },
  ],
};

type DevPackage = {
  name: string;
  tagline: string;
  prices: DevPrice[];
  // Service normalized names in package order.
  lines: { service: string; included: boolean; note?: string }[];
};

const DEV_PACKAGES: DevPackage[] = [
  {
    name: 'Starter',
    tagline: 'For new companies',
    prices: [{ interval: 'MONTHLY', amount: '1800.00', vatMode: 'ADDED' }],
    lines: [
      {
        service: 'accounting and bookkeeping',
        included: true,
        note: 'Up to 50 invoices a month',
      },
      { service: 'vat return filing', included: true },
      {
        service: 'corporate tax return',
        included: false,
        note: 'Available as an extra',
      },
    ],
  },
  {
    name: 'Essential',
    tagline: 'For growing companies',
    prices: [{ interval: 'MONTHLY', amount: '2800.00', vatMode: 'ADDED' }],
    lines: [
      {
        service: 'accounting and bookkeeping',
        included: true,
        note: 'Up to 150 invoices a month',
      },
      { service: 'vat return filing', included: true },
      {
        service: 'payroll and wps',
        included: true,
        note: 'Up to 10 employees',
      },
      { service: 'corporate tax return', included: true },
      { service: 'financial statements', included: false },
    ],
  },
  {
    name: 'Premium',
    tagline: 'Everything handled for you',
    prices: [
      { interval: 'MONTHLY', amount: '4500.00', vatMode: 'ADDED' },
      { interval: 'QUARTERLY', amount: '12600.00', vatMode: 'INCLUDED' },
    ],
    lines: [
      { service: 'accounting and bookkeeping', included: true },
      { service: 'vat return filing', included: true },
      { service: 'payroll and wps', included: true },
      { service: 'corporate tax return', included: true },
      { service: 'financial statements', included: true },
      { service: 'audit support', included: true },
    ],
  },
];

const CURRENCY = 'AED';

/**
 * Dev-only sample prices and packages. Idempotent by name: a service that
 * already has any price is left alone, and a package that already exists is
 * never changed. Runs after the core seed (which creates the starter services).
 */
export async function seedDevCatalog(
  prisma: Pick<PrismaClient, '$transaction'>,
  adminEmail: string,
  nodeEnv: string | undefined = process.env.NODE_ENV,
): Promise<DevCatalogSummary> {
  const summary: DevCatalogSummary = {
    skipped: false,
    serviceRowsPriced: 0,
    packagesCreated: 0,
    packagesExisting: 0,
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

      const services = await tx.service.findMany({
        where: { companyId },
        select: {
          id: true,
          normalizedName: true,
          _count: { select: { prices: true } },
        },
      });
      if (services.length === 0) return { ...summary, skipped: true };
      const byName = new Map(services.map((s) => [s.normalizedName, s]));

      for (const [name, prices] of Object.entries(SERVICE_PRICES)) {
        const service = byName.get(name);
        if (!service || service._count.prices > 0) continue;
        await tx.servicePrice.createMany({
          data: prices.map((p) => ({
            companyId,
            serviceId: service.id,
            interval: p.interval,
            currency: CURRENCY,
            amount: p.amount,
            vatMode: p.vatMode,
          })),
        });
        summary.serviceRowsPriced++;
      }

      const last = await tx.servicePackage.aggregate({
        where: { companyId, archivedAt: null },
        _max: { position: true },
      });
      let position = (last._max.position ?? -1) + 1;

      for (const def of DEV_PACKAGES) {
        const normalizedName = def.name.toLowerCase();
        const existing = await tx.servicePackage.findUnique({
          where: { companyId_normalizedName: { companyId, normalizedName } },
          select: { id: true },
        });
        if (existing) {
          summary.packagesExisting++;
          continue;
        }
        const lines = def.lines.flatMap((line, index) => {
          const service = byName.get(line.service);
          return service
            ? [
                {
                  companyId,
                  serviceId: service.id,
                  included: line.included,
                  note: line.note ?? null,
                  position: index,
                },
              ]
            : [];
        });
        // A package needs at least one included service.
        if (!lines.some((l) => l.included)) continue;
        await tx.servicePackage.create({
          data: {
            companyId,
            name: def.name,
            normalizedName,
            tagline: def.tagline,
            position: position++,
            createdById: adminId,
            prices: {
              create: def.prices.map((p) => ({
                companyId,
                interval: p.interval,
                currency: CURRENCY,
                amount: p.amount,
                vatMode: p.vatMode,
              })),
            },
            services: { create: lines },
          },
        });
        summary.packagesCreated++;
      }
      return summary;
    },
    { timeout: 120_000, maxWait: 30_000 },
  );
}
