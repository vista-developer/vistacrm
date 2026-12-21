import { addLocalDays, companyDay } from '../../src/common/company-time';
import type { Prisma, PrismaClient } from '../../src/generated/prisma/client';
import {
  allocateNumberValue,
  formatNumber,
  periodOf,
} from '../../src/common/numbering';
import { parseTemplateContent } from '../../src/document-html/content';
import { buildQuotationContent } from '../../src/quotation-templates/quotation-snapshot';
import { quotationTotals } from '../../src/sales-documents/quotation-totals';
import {
  DEFAULT_QUOTATION_SETTINGS,
  parseQuotationSettings,
} from '../../src/settings/quotation-settings';
import { DEFAULT_VAT_RATE, parseVatSetting } from '../../src/settings/vat';

type TemplateRow = {
  id: string;
  name: string;
  numberPrefix: string | null;
  primaryColor: string;
  accentColor: string;
  pricingStyle: string;
  content: Prisma.JsonValue;
};

/**
 * A draft's content: the service's own snapshot function, so the seeded draft is the same shape a
 * created one has (plan 19a 5.5). A draft must carry content (CHECK Quotation_content_draft).
 * Packages are not resolved here (the dev line is a service or a package priced on the deal, and
 * the service refreshes them on the first save).
 */
function draftContent(template: TemplateRow): Prisma.InputJsonValue {
  const parsed = parseTemplateContent(template.content);
  if (!parsed.ok) throw new Error('The default template content is invalid');
  const content = buildQuotationContent(
    {
      id: template.id,
      name: template.name,
      numberPrefix: template.numberPrefix,
      primaryColor: template.primaryColor,
      accentColor: template.accentColor,
      pricingStyle: template.pricingStyle === 'SIMPLE' ? 'SIMPLE' : 'DETAILED',
      content: parsed.value,
    },
    new Map(),
    null,
  );
  return content;
}

export type DevQuotationsSummary = {
  skipped: boolean;
  quotationsCreated: number;
};

// Same key the dev deals use: "Monthly bookkeeping and VAT returns", AED 1,000.00 a month + VAT.
const DEAL_ID = '5b1f7c52-3d1e-4c0a-9a41-6f0d2b7e8a01';

/**
 * Dev-only sample data: one draft version 1 on one dev deal, numbered through
 * allocateNumberValue, the service's own counter statement. Skipped when that deal already has a
 * quotation, so a second run adds nothing.
 *
 * Prefix, validity and terms come from the QUOTATIONS setting (default when the row is missing or
 * invalid), the VAT rate from the VAT setting, the figures from quotationTotals, and the dates in
 * company time. A catalog-linked line takes its name (and a package its includes) from the catalog,
 * the way QuotationsService builds the first line.
 *
 * Sent, rejected and accepted samples are not seeded: the CHECK on Quotation requires a stored PDF
 * for every non-draft row, and making one needs the Nest-injected PdfService and StorageProvider
 * (fonts, logo, company profile, an Attachment row), which a plain seed script does not have.
 */
export async function seedDevQuotations(
  prisma: Pick<PrismaClient, '$transaction'>,
  adminEmail: string,
  nodeEnv: string | undefined = process.env.NODE_ENV,
): Promise<DevQuotationsSummary> {
  if (nodeEnv === 'production') return { skipped: true, quotationsCreated: 0 };

  return prisma.$transaction(
    async (tx) => {
      const admin = await tx.user.findUnique({
        where: { email: adminEmail.trim().toLowerCase() },
        select: { id: true, companyId: true },
      });
      if (!admin) return { skipped: true, quotationsCreated: 0 };
      const { id: adminId, companyId } = admin;

      const deal = await tx.deal.findFirst({
        where: { id: DEAL_ID, companyId, archivedAt: null },
        select: {
          id: true,
          title: true,
          amount: true,
          currency: true,
          billingInterval: true,
          vatMode: true,
          serviceId: true,
          packageId: true,
        },
      });
      if (!deal || deal.amount === null) {
        return { skipped: true, quotationsCreated: 0 };
      }
      const existing = await tx.quotation.count({ where: { dealId: deal.id } });
      if (existing > 0) return { skipped: true, quotationsCreated: 0 };

      // The default template (the seed creates the two standard ones before this runs).
      const template = await tx.quotationTemplate.findFirst({
        where: { companyId, isDefault: true, archivedAt: null },
      });
      if (!template) return { skipped: true, quotationsCreated: 0 };

      const company = await tx.company.findUniqueOrThrow({
        where: { id: companyId },
        select: { timezone: true },
      });
      const [quotationRow, vatRow] = await Promise.all([
        tx.setting.findUnique({
          where: { companyId_key: { companyId, key: 'QUOTATIONS' } },
          select: { value: true },
        }),
        tx.setting.findUnique({
          where: { companyId_key: { companyId, key: 'VAT' } },
          select: { value: true },
        }),
      ]);
      const setting =
        parseQuotationSettings(quotationRow?.value) ??
        DEFAULT_QUOTATION_SETTINGS;
      const { validityDays } = setting;
      const rate = parseVatSetting(vatRow?.value)?.rate ?? DEFAULT_VAT_RATE;
      const now = new Date();
      const today = companyDay(now, company.timezone);
      const period = periodOf(now, company.timezone, setting.resetEvery);

      // allocateNumberValue only needs $queryRaw, which the seed's transaction client has.
      const value = await allocateNumberValue(tx, companyId, period);
      const number = formatNumber(
        {
          pattern: setting.numberPattern,
          prefix: template.numberPrefix ?? setting.prefix,
          digits: setting.sequenceDigits,
        },
        today,
        value,
      );

      let name = deal.title.slice(0, 200);
      let description: string | null = null;
      let includes: Prisma.InputJsonValue | undefined;
      if (deal.serviceId !== null) {
        const service = await tx.service.findFirstOrThrow({
          where: { id: deal.serviceId, companyId },
          select: { name: true, description: true },
        });
        name = service.name;
        description = service.description;
      } else if (deal.packageId !== null) {
        const pkg = await tx.servicePackage.findFirstOrThrow({
          where: { id: deal.packageId, companyId },
          select: {
            name: true,
            services: {
              orderBy: { position: 'asc' },
              select: {
                included: true,
                note: true,
                service: { select: { name: true } },
              },
            },
          },
        });
        name = pkg.name;
        includes = pkg.services.map((line) => ({
          name: line.service.name,
          included: line.included,
          note: line.note,
        }));
      }

      const totals = quotationTotals(
        [
          {
            quantity: '1',
            unitPrice: deal.amount.toFixed(2),
            vatMode: deal.vatMode,
            discount: '0',
          },
        ],
        rate,
        deal.currency,
      );
      const [worked] = totals.lines;
      if (worked === undefined) throw new Error('Line totals missing');

      await tx.quotation.create({
        data: {
          companyId,
          dealId: deal.id,
          number,
          version: 1,
          status: 'DRAFT',
          currency: deal.currency,
          billingInterval: deal.billingInterval,
          validUntil: new Date(
            `${addLocalDays(today, validityDays)}T00:00:00.000Z`,
          ),
          templateId: template.id,
          content: draftContent(template),
          vatRate: rate,
          subtotal: totals.subtotal,
          discountTotal: totals.discountTotal,
          vatAmount: totals.vatAmount,
          total: totals.total,
          createdById: adminId,
          items: {
            create: {
              companyId,
              position: 0,
              serviceId: deal.serviceId,
              packageId: deal.packageId,
              name,
              description,
              ...(includes === undefined ? {} : { includes }),
              quantity: 1,
              unitPrice: deal.amount,
              vatMode: deal.vatMode,
              discount: 0,
              vatRate: rate,
              netAmount: worked.net,
              vatAmount: worked.vat,
              totalAmount: worked.total,
            },
          },
        },
      });
      return { skipped: false, quotationsCreated: 1 };
    },
    { timeout: 60_000, maxWait: 30_000 },
  );
}
