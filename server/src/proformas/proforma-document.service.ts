import {
  Injectable,
  InternalServerErrorException,
  Logger,
} from '@nestjs/common';
import { BrandingService } from '../branding/branding.service';
import { companyDay } from '../common/company-time';
import type { DocumentImages, DocumentView } from '../document-html/types';
import type { Prisma } from '../generated/prisma/client';
import { PdfService } from '../pdf/pdf.service';
import { PrismaService } from '../prisma/prisma.service';
import { QuotationTemplatesService } from '../quotation-templates/quotation-templates.service';
import { QuotationSourceService } from '../quotations/quotation-source.service';
import { dateOnly } from '../sales-documents/dates';
import type { DocumentLook } from '../sales-documents/document-look';
import { readIncludes } from '../sales-documents/sales-lines';
import { SettingsService } from '../settings/settings.service';
import { readProformaContent } from './proforma-content';
import {
  buildProformaDocument,
  clientAddressLines,
  type ProformaLiveDetails,
} from './proforma-document';
import type { ProformaActor } from './proforma-actor';
import type { FullRow } from './proforma-rows';

const MSG_CONTENT_DAMAGED = 'The proforma document could not be read';

/** The file name of a proforma download: the number with its slashes made safe. */
export function proformaFileName(number: string): string {
  return `${number.replace(/\//g, '-')}.pdf`;
}

/**
 * Builds and prints a proforma (plan 20, 5.6). A draft reads the seller, the
 * client, the bank details and the look fresh on every call and carries a
 * DRAFT mark; a sent one prints its frozen copy. No transaction is ever open
 * around the print.
 */
@Injectable()
export class ProformaDocumentService {
  private readonly logger = new Logger(ProformaDocumentService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly templates: QuotationTemplatesService,
    private readonly quotationSource: QuotationSourceService,
    private readonly branding: BrandingService,
    private readonly pdf: PdfService,
  ) {}

  /** The look a draft would take now (and a send freezes). */
  async lookFor(
    db: Pick<Prisma.TransactionClient, 'quotation' | 'quotationTemplate'>,
    companyId: string,
    quotationId: string | null,
  ): Promise<DocumentLook> {
    const fromQuotation =
      quotationId === null
        ? null
        : await this.quotationSource.lookOf(db, companyId, quotationId);
    return fromQuotation ?? (await this.templates.defaultLook(db, companyId));
  }

  /** Today's seller, client and bank block, for a draft or for the freeze. */
  async liveDetails(
    db: Pick<Prisma.TransactionClient, 'setting' | 'company'>,
    actor: ProformaActor,
    row: Pick<FullRow, 'deal'>,
    look: DocumentLook,
  ): Promise<ProformaLiveDetails> {
    const [profile, bank] = await Promise.all([
      this.settings.companyProfile(actor.companyId, db),
      this.settings.companyBank(actor.companyId, db),
    ]);
    const { account } = row.deal;
    return {
      seller: { ...profile, addressLines: [...profile.addressLines] },
      client: {
        name: account.name,
        addressLines: clientAddressLines(account),
        city: account.city,
        country: account.country,
        trn: account.trn,
      },
      bank,
      look,
      today: companyDay(new Date(), actor.timezone),
    };
  }

  async viewOf(
    actor: ProformaActor,
    row: FullRow,
    draft: boolean,
  ): Promise<DocumentView> {
    const frozen = draft ? null : readProformaContent(row.content);
    if (!draft && frozen === null) {
      this.logger.error(
        `[proformas:document] content unreadable proforma=${row.id}`,
      );
      throw new InternalServerErrorException(MSG_CONTENT_DAMAGED);
    }
    // A sent proforma prints its frozen copy and needs no other read.
    const look: DocumentLook =
      frozen === null
        ? await this.lookFor(this.prisma, actor.companyId, row.quotationId)
        : {
            theme: frozen.theme,
            images: { watermark: null, footerStrip: null, qrCode: null },
          };
    const live: ProformaLiveDetails =
      frozen === null
        ? await this.liveDetails(this.prisma, actor, row, look)
        : {
            seller: frozen.seller,
            client: frozen.client,
            bank: frozen.bank,
            look,
            today: frozen.issuedOn,
          };
    const images: DocumentImages =
      frozen === null
        ? {
            logo: await this.settings.currentLogoImageId(actor.companyId),
            cover: null,
            watermark: look.images.watermark,
            clientLogos: null,
            footerStrip: look.images.footerStrip,
            qrCode: look.images.qrCode,
          }
        : this.storedImages(row);
    return buildProformaDocument({
      source: {
        number: row.number,
        purpose: row.purpose,
        periodStart:
          row.periodStart === null ? null : dateOnly(row.periodStart),
        periodEnd: row.periodEnd === null ? null : dateOnly(row.periodEnd),
        currency: row.currency,
        billingInterval: row.billingInterval,
        dueOn: dateOnly(row.dueOn),
        attentionName: row.attentionName,
        note: row.note,
        vatRate: row.vatRate,
        subtotal: row.subtotal,
        discountTotal: row.discountTotal,
        vatAmount: row.vatAmount,
        total: row.total,
        quotationReference:
          row.quotation === null
            ? null
            : `${row.quotation.number} v${row.quotation.version}`,
        items: row.items.map((item) => ({
          name: item.name,
          description: item.description,
          includes: readIncludes(item.includes),
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          vatMode: item.vatMode,
          discount: item.discount,
          netAmount: item.netAmount,
          vatAmount: item.vatAmount,
          totalAmount: item.totalAmount,
        })),
      },
      frozen,
      live,
      images,
    });
  }

  /** The images a sent proforma froze, by slot. */
  storedImages(row: Pick<FullRow, 'images'>): DocumentImages {
    const pick = (slot: string): string | null =>
      row.images.find((image) => image.slot === slot)?.brandImageId ?? null;
    return {
      logo: pick('LOGO'),
      cover: null,
      watermark: pick('WATERMARK'),
      clientLogos: null,
      footerStrip: pick('FOOTER_STRIP'),
      qrCode: pick('QR_CODE'),
    };
  }

  /** Builds the document of the row, loads its images, and prints it. */
  async render(
    actor: ProformaActor,
    row: FullRow,
    draft: boolean,
  ): Promise<{ pdf: Buffer; html: string }> {
    const view = await this.viewOf(actor, row, draft);
    const assets = await this.branding.assetsFor(
      actor.companyId,
      Object.values(view.images),
    );
    return this.pdf.renderSalesDocument(view, assets);
  }
}
