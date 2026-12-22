import {
  ConflictException,
  HttpException,
  Inject,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { BrandingService } from '../../branding/branding.service';
import { companyDay } from '../../common/company-time';
import { isDeadlock } from '../../common/db-helpers';
import {
  describeError,
  describeStorageError,
} from '../../common/errors/describe-error';
import { brandImageIdsIn, inlineAssets } from '../../document-html/assets';
import { publicScreenStyles } from '../../document-html/public-styles';
import type { Prisma } from '../../generated/prisma/client';
import { canPayOnline } from '../../online-payments/minor-units';
import { OnlinePaymentsService } from '../../online-payments/online-payments.service';
import { badgeOf, counts } from '../../online-payments/payment-views';
import { PrismaService } from '../../prisma/prisma.service';
import type {
  PublicFile,
  PublicSeller,
} from '../../quotations/online/public.types';
import { dateOnly } from '../../sales-documents/dates';
import { readStoredFile } from '../../sales-documents/stored-read';
import { currencyDecimals } from '../../settings/currencies';
import { SettingsService } from '../../settings/settings.service';
import {
  STORAGE_PROVIDER,
  type StorageProvider,
} from '../../storage/storage.types';
import { readProformaContent } from '../proforma-content';
import { proformaFileName } from '../proforma-document.service';
import { periodText } from '../proforma-period';
import {
  ProformaLinksService,
  type ResolvedProformaLink,
} from './proforma-links.service';
import {
  MSG_LINK_INVALID,
  publicPaymentOffer,
  publicProformaState,
  type PublicProformaStateName,
} from './public-proforma-state';
import type { PublicProforma } from './public-proforma.types';

const MSG_FAILED = 'Something went wrong. Try again in a minute';
const MSG_BUSY = 'This is being changed right now. Try again';
const MSG_UNAVAILABLE = 'Online payment is not available. Contact us';
const MSG_CANNOT_OPEN =
  'This proforma invoice can no longer be opened. Contact us';

const PUBLIC_ROW = {
  id: true,
  companyId: true,
  dealId: true,
  number: true,
  status: true,
  purpose: true,
  billingInterval: true,
  periodStart: true,
  periodEnd: true,
  currency: true,
  dueOn: true,
  paidOn: true,
  subtotal: true,
  vatRate: true,
  vatAmount: true,
  total: true,
  content: true,
  pdfStorageKey: true,
  htmlStorageKey: true,
  company: { select: { timezone: true } },
  deal: { select: { archivedAt: true, stage: { select: { type: true } } } },
  items: {
    orderBy: { position: 'asc' },
    select: {
      name: true,
      description: true,
      quantity: true,
      totalAmount: true,
    },
  },
} satisfies Prisma.ProformaInvoiceSelect;

type PublicRow = Prisma.ProformaInvoiceGetPayload<{
  select: typeof PUBLIC_ROW;
}>;

type Money =
  | { state: 'PAID'; testMode: boolean; paidOn: string | null }
  | { state: 'PROCESSING'; testMode: boolean }
  | { state: 'NONE' };

type Loaded = {
  link: ResolvedProformaLink;
  row: PublicRow;
  state: PublicProformaStateName;
  today: string;
  money: Money;
};

/**
 * What the client sees and does with a proforma link (plan 20, 4.3 and 5.12).
 * Every method starts from a verified token and works on the one proforma it
 * names; none takes an id and none reads the signed-in user. Customer messages
 * never mention the deal or anything internal, and nothing here logs a token,
 * a name, an address or a URL.
 */
@Injectable()
export class PublicProformaService {
  private readonly logger = new Logger(PublicProformaService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly links: ProformaLinksService,
    private readonly payments: OnlinePaymentsService,
    private readonly branding: BrandingService,
    private readonly settings: SettingsService,
    @Inject(STORAGE_PROVIDER) private readonly storage: StorageProvider,
  ) {}

  async view(token: string | undefined): Promise<PublicProforma> {
    try {
      const loaded = await this.load(token);
      if (loaded.state === 'OPEN' && loaded.link.firstOpenedAt === null) {
        await this.links.markOpened(loaded.link.id);
      }
      return await this.present(loaded);
    } catch (error) {
      throw this.fail('view', error);
    }
  }

  /** The stored document with the page styles added and brand images inlined; fonts are left out. */
  async document(token: string | undefined): Promise<{ html: string }> {
    try {
      const { row, state } = await this.load(token);
      this.assertReadable(state);
      const html = (await this.readStored(row.htmlStorageKey, row.id)).toString(
        'utf8',
      );
      const styled = html.replace(
        '</head>',
        () => `<style>${publicScreenStyles()}</style></head>`,
      );
      const assets = await this.branding.assetsFor(
        row.companyId,
        brandImageIdsIn(html),
      );
      return {
        html: inlineAssets(styled, (ref) =>
          ref.kind === 'font' ? null : (assets.get(ref.id) ?? null),
        ),
      };
    } catch (error) {
      throw this.fail('document', error);
    }
  }

  /** The PDF as sent. */
  async pdf(token: string | undefined): Promise<PublicFile> {
    try {
      const { row, state } = await this.load(token);
      this.assertReadable(state);
      return {
        content: await this.readStored(row.pdfStorageKey, row.id),
        filename: proformaFileName(row.number),
      };
    } catch (error) {
      throw this.fail('pdf', error);
    }
  }

  /** The Stripe page. The request carries nothing; the amount is read under the lock. */
  async checkout(token: string | undefined): Promise<{ url: string }> {
    try {
      const { row, state } = await this.load(token);
      if (state !== 'OPEN') throw new ConflictException(MSG_UNAVAILABLE);
      return await this.payments.start(row.companyId, {
        kind: 'PROFORMA',
        id: row.id,
      });
    } catch (error) {
      throw this.fail('checkout', error);
    }
  }

  // --- reading ---------------------------------------------------------------------

  /** The row of a verified token, its state, and company today. 404 for everything else. */
  private async load(token: string | undefined): Promise<Loaded> {
    const link = await this.links.resolve(token);
    if (link === null) throw new NotFoundException(MSG_LINK_INVALID);
    const row = await this.prisma.proformaInvoice.findFirst({
      where: { id: link.proformaId, companyId: link.companyId },
      select: PUBLIC_ROW,
    });
    if (row === null) throw new NotFoundException(MSG_LINK_INVALID);
    const today = companyDay(new Date(), row.company.timezone);
    const money = await this.moneyOf(row, row.company.timezone);
    const state = publicProformaState(
      {
        linkRevoked: false,
        status: row.status,
        dueOn: dateOnly(row.dueOn),
        dealArchived: row.deal.archivedAt !== null,
        dealStageType: row.deal.stage.type,
        paidOrConfirming: money.state !== 'NONE',
      },
      today,
    );
    if (state === null) throw new NotFoundException(MSG_LINK_INVALID);
    return { link, row, state, today, money };
  }

  /** Paid or being confirmed, from every place the money can arrive. */
  private async moneyOf(row: PublicRow, timezone: string): Promise<Money> {
    if (row.purpose === 'FIRST_PAYMENT') {
      const first = await this.payments.firstPaymentState(
        this.prisma,
        row.companyId,
        row.dealId,
      );
      if (first.state === 'PAID') {
        return {
          state: 'PAID',
          testMode: first.testMode,
          paidOn:
            first.paidByHandOn ??
            (first.paidAt === null ? null : companyDay(first.paidAt, timezone)),
        };
      }
      if (first.state === 'PROCESSING') {
        return { state: 'PROCESSING', testMode: first.testMode };
      }
      return { state: 'NONE' };
    }
    if (row.paidOn !== null) {
      return { state: 'PAID', testMode: false, paidOn: dateOnly(row.paidOn) };
    }
    const own =
      (await this.payments.rowsFor(row.companyId, 'PROFORMA', [row.id])).get(
        row.id,
      ) ?? [];
    const badge = badgeOf(own, this.payments.mode);
    if (badge === null) return { state: 'NONE' };
    if (badge.status === 'PROCESSING') {
      return { state: 'PROCESSING', testMode: badge.testMode };
    }
    const paidAt =
      own.find(
        (entry) => entry.status === 'PAID' && counts(entry, this.payments.mode),
      )?.paidAt ?? null;
    return {
      state: 'PAID',
      testMode: badge.testMode,
      paidOn: paidAt === null ? null : companyDay(paidAt, timezone),
    };
  }

  private assertReadable(state: PublicProformaStateName): void {
    if (state !== 'OPEN') throw new ConflictException(MSG_CANNOT_OPEN);
  }

  private async present(loaded: Loaded): Promise<PublicProforma> {
    const { row, state, today, money } = loaded;
    const content = readProformaContent(row.content);
    const seller = await this.sellerOf(row, content);
    if (state === 'CANCELLED' || state === 'CLOSED') {
      return { state, number: row.number, seller };
    }
    const places = currencyDecimals(row.currency) ?? 2;
    const dueOn = dateOnly(row.dueOn);
    const dealOpen =
      row.deal.archivedAt === null && row.deal.stage.type !== 'LOST';
    const mode = this.payments.mode;
    const payment: Extract<PublicProforma, { state: 'OPEN' }>['payment'] =
      money.state === 'PAID'
        ? { state: 'PAID', testMode: money.testMode, paidOn: money.paidOn }
        : money.state === 'PROCESSING'
          ? { state: 'PROCESSING', testMode: money.testMode, paidOn: null }
          : {
              state: publicPaymentOffer({
                allowPayment: loaded.link.allowPayment,
                gatewayOff: mode === 'OFF',
                amountOk: canPayOnline(row.total, row.currency),
                dealOpen,
              }),
              testMode: mode === 'TEST',
              paidOn: null,
            };
    return {
      state: 'OPEN',
      number: row.number,
      seller,
      clientName: content?.client.name ?? '',
      issuedOn: content?.issuedOn ?? dueOn,
      dueOn,
      overdue: dueOn < today && money.state === 'NONE',
      periodText: periodText({
        purpose: row.purpose,
        billingInterval: row.billingInterval,
        periodStart:
          row.periodStart === null ? null : dateOnly(row.periodStart),
        periodEnd: row.periodEnd === null ? null : dateOnly(row.periodEnd),
      }),
      currency: row.currency,
      subtotal: row.subtotal.toFixed(places),
      vatAmount: row.vatAmount.toFixed(places),
      total: row.total.toFixed(places),
      vatRate: row.vatRate.toFixed(2),
      lines: row.items.map((item) => ({
        name: item.name,
        description: item.description,
        quantity: item.quantity.toFixed(2),
        total: item.totalAmount.toFixed(places),
      })),
      bank: content?.bank ?? null,
      payment,
    };
  }

  /** The seller as frozen in the document; today's profile only for a row with none. */
  private async sellerOf(
    row: PublicRow,
    content: ReturnType<typeof readProformaContent>,
  ): Promise<PublicSeller> {
    const seller =
      content?.seller ?? (await this.settings.companyProfile(row.companyId));
    return { name: seller.legalName, email: seller.email, phone: seller.phone };
  }

  private async readStored(key: string | null, id: string): Promise<Buffer> {
    if (key === null) {
      this.logger.error(`[proformas:public] no stored file proforma=${id}`);
      throw new InternalServerErrorException(MSG_FAILED);
    }
    try {
      return await readStoredFile(this.storage, key);
    } catch (error) {
      this.logger.error(
        `[proformas:public] stored file unreadable proforma=${id}: ${describeStorageError(error)}`,
      );
      throw new InternalServerErrorException(MSG_FAILED);
    }
  }

  private fail(method: string, error: unknown): HttpException {
    if (error instanceof HttpException) return error;
    if (isDeadlock(error)) return new ConflictException(MSG_BUSY);
    this.logger.error(`[proformas:public.${method}] ${describeError(error)}`);
    return new InternalServerErrorException(MSG_FAILED);
  }
}
