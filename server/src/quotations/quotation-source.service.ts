import { Injectable } from '@nestjs/common';
import { readQuotationContent } from '../document-html/content';
import type { BillingInterval, Prisma } from '../generated/prisma/client';
import type { DocumentLook } from '../sales-documents/document-look';
import { readIncludes, type DraftLine } from '../sales-documents/sales-lines';

/** A line of the accepted quotation with its stored amounts. */
export type SourceLine = DraftLine & {
  vatRate: string;
  netAmount: string;
  vatAmount: string;
  totalAmount: string;
};

export type QuotationSource =
  | { kind: 'NONE' }
  | { kind: 'PENDING'; number: string; version: number }
  | {
      kind: 'ACCEPTED';
      id: string;
      number: string;
      version: number;
      currency: string;
      billingInterval: BillingInterval;
      attentionName: string | null;
      vatRate: string;
      subtotal: string;
      discountTotal: string;
      vatAmount: string;
      total: string;
      items: SourceLine[];
      /** Null for a version sent before plan 19a (no stored template copy). */
      look: DocumentLook | null;
      /** Who sent it; null when the sender is gone or it was never sent by a person. */
      sentById: string | null;
      /** The contacts it was emailed to, newest send first (plan 20, 5.8). */
      sentToContactIds: string[];
      /** When it was accepted (ISO instant); null for old rows without it. */
      decidedAt: string | null;
    };

const ITEM_SELECT = {
  serviceId: true,
  packageId: true,
  name: true,
  description: true,
  includes: true,
  quantity: true,
  unitPrice: true,
  vatMode: true,
  discount: true,
  vatRate: true,
  netAmount: true,
  vatAmount: true,
  totalAmount: true,
} satisfies Prisma.QuotationItemSelect;

type ImageRow = { slot: string; brandImageId: string };

/** Null for a version with no stored template copy (sent before plan 19a). */
function lookFrom(
  stored: Prisma.JsonValue | null,
  images: readonly ImageRow[],
): DocumentLook | null {
  const content = readQuotationContent(stored);
  if (content === null) return null;
  const pick = (slot: string): string | null =>
    images.find((image) => image.slot === slot)?.brandImageId ?? null;
  return {
    theme: {
      primaryColor: content.template.primaryColor,
      accentColor: content.template.accentColor,
      pricingStyle: content.template.pricingStyle,
    },
    images: {
      watermark: pick('WATERMARK'),
      footerStrip: pick('FOOTER_STRIP'),
      qrCode: pick('QR_CODE'),
    },
  };
}

/**
 * A read-only view of a deal's quotation for the proformas module (plan 20,
 * 5.1). Called under the deal lock, so the answer cannot change while the
 * caller works. It reads quotation tables; the proformas module never does.
 */
@Injectable()
export class QuotationSourceService {
  async forDeal(
    tx: Pick<Prisma.TransactionClient, 'quotation'>,
    companyId: string,
    dealId: string,
  ): Promise<QuotationSource> {
    const series = await tx.quotation.findMany({
      where: { companyId, dealId },
      orderBy: { version: 'desc' },
      select: {
        id: true,
        number: true,
        version: true,
        status: true,
        currency: true,
        billingInterval: true,
        attentionName: true,
        vatRate: true,
        subtotal: true,
        discountTotal: true,
        vatAmount: true,
        total: true,
        content: true,
        sentById: true,
        sentToContactIds: true,
        decidedAt: true,
        images: { select: { slot: true, brandImageId: true } },
        items: { orderBy: { position: 'asc' }, select: ITEM_SELECT },
      },
    });
    const accepted = series.find((row) => row.status === 'ACCEPTED');
    if (accepted === undefined) {
      const waiting = series.find(
        (row) => row.status === 'DRAFT' || row.status === 'SENT',
      );
      return waiting === undefined
        ? { kind: 'NONE' }
        : { kind: 'PENDING', number: waiting.number, version: waiting.version };
    }
    return {
      kind: 'ACCEPTED',
      id: accepted.id,
      number: accepted.number,
      version: accepted.version,
      currency: accepted.currency,
      billingInterval: accepted.billingInterval,
      attentionName: accepted.attentionName,
      vatRate: accepted.vatRate.toFixed(2),
      subtotal: accepted.subtotal.toFixed(2),
      discountTotal: accepted.discountTotal.toFixed(2),
      vatAmount: accepted.vatAmount.toFixed(2),
      total: accepted.total.toFixed(2),
      items: accepted.items.map((item): SourceLine => ({
        serviceId: item.serviceId,
        packageId: item.packageId,
        name: item.name,
        description: item.description,
        includes: readIncludes(item.includes),
        quantity: item.quantity.toFixed(2),
        unitPrice: item.unitPrice.toFixed(2),
        vatMode: item.vatMode,
        discount: item.discount.toFixed(2),
        vatRate: item.vatRate.toFixed(2),
        netAmount: item.netAmount.toFixed(2),
        vatAmount: item.vatAmount.toFixed(2),
        totalAmount: item.totalAmount.toFixed(2),
      })),
      look: lookFrom(accepted.content, accepted.images),
      sentById: accepted.sentById,
      sentToContactIds: accepted.sentToContactIds,
      decidedAt: accepted.decidedAt?.toISOString() ?? null,
    };
  }

  /** What the automatic proforma needs of a quotation by id (plan 20, 5.8). Null when it is gone. */
  async head(
    db: Pick<Prisma.TransactionClient, 'quotation'>,
    companyId: string,
    quotationId: string,
  ): Promise<{
    number: string;
    version: number;
    status: string;
    sentById: string | null;
    sentToContactIds: string[];
  } | null> {
    const row = await db.quotation.findFirst({
      where: { id: quotationId, companyId },
      select: {
        number: true,
        version: true,
        status: true,
        sentById: true,
        sentToContactIds: true,
      },
    });
    return row;
  }

  /**
   * The look of one quotation by id, for a draft that is printed fresh each
   * time. Null when it has no stored template copy.
   */
  async lookOf(
    db: Pick<Prisma.TransactionClient, 'quotation'>,
    companyId: string,
    quotationId: string,
  ): Promise<DocumentLook | null> {
    const row = await db.quotation.findFirst({
      where: { id: quotationId, companyId },
      select: {
        content: true,
        images: { select: { slot: true, brandImageId: true } },
      },
    });
    return row === null ? null : lookFrom(row.content, row.images);
  }
}
