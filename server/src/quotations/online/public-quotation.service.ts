import {
  ConflictException,
  HttpException,
  Inject,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import { AuditService } from '../../audit/audit.service';
import { BrandingService } from '../../branding/branding.service';
import { hasPermission } from '../../common/authorization/has-permission';
import { isInScope } from '../../common/authorization/owner-scope';
import { companyDay } from '../../common/company-time';
import {
  DEFAULT_TX_OPTIONS,
  SIGNATURE_IP_MAX,
  SIGNATURE_USER_AGENT_MAX,
} from '../../common/constants';
import { isDeadlock } from '../../common/db-helpers';
import {
  describeError,
  describeStorageError,
} from '../../common/errors/describe-error';
import { fieldError } from '../../common/errors/field-error';
import { DealsService } from '../../deals/deals.service';
import { brandImageIdsIn, inlineAssets } from '../../document-html/assets';
import { readQuotationContent } from '../../document-html/content';
import { money, periodWords } from '../../document-html/format';
import { PermissionModule, type Prisma } from '../../generated/prisma/client';
import { NotificationsService } from '../../notifications/notifications.service';
import { PrismaService } from '../../prisma/prisma.service';
import { currencyDecimals } from '../../settings/currencies';
import { SettingsService } from '../../settings/settings.service';
import {
  STORAGE_PROVIDER,
  type StorageProvider,
} from '../../storage/storage.types';
import { UsersService } from '../../users/users.service';
import { pdfFileName } from '../quotation-content';
import {
  acceptWithin,
  lockSeriesById,
  type AcceptNotice,
  type SignatureRecord,
} from '../quotation-decision';
import { assertCanDecide } from '../quotation-status';
import { acceptanceStatement } from './acceptance-statement';
import type { AcceptQuotationDto } from './dto/accept-quotation.dto';
import {
  MSG_ALREADY_ACCEPTED,
  MSG_CANNOT_ACCEPT,
  MSG_LINK_INVALID,
  publicState,
  type PublicStateName,
} from './public-state';
import { publicScreenStyles } from '../../document-html/public-styles';
import type { PublicFile, PublicQuotation, PublicSeller } from './public.types';
import {
  QuotationLinksService,
  type ResolvedLink,
} from './quotation-links.service';
import { SignedCopyService } from './signed-copy.service';
import { parseStrokes } from './signature-strokes';
import {
  FirstProformaRegistry,
  type PublicNextStep,
} from '../../sales-documents/first-proforma.registry';
import { readStoredFile } from '../../sales-documents/stored-read';

const MSG_SIGN = 'Draw your signature';
const MSG_FAILED = 'Something went wrong. Try again in a minute';
const MSG_PROFORMA_NOT_READY =
  'The proforma invoice is not ready yet. Try again in a minute';
const MSG_BUSY = 'This is being changed right now. Try again';
const QUOTATIONS = PermissionModule.QUOTATIONS;

const PUBLIC_ROW = {
  id: true,
  companyId: true,
  dealId: true,
  number: true,
  version: true,
  status: true,
  currency: true,
  billingInterval: true,
  validUntil: true,
  decidedAt: true,
  subtotal: true,
  vatRate: true,
  vatAmount: true,
  total: true,
  content: true,
  pdfStorageKey: true,
  htmlStorageKey: true,
  sentBy: { select: { id: true } },
  signature: { select: { signerName: true } },
  company: { select: { name: true, timezone: true } },
  deal: {
    select: {
      title: true,
      ownerId: true,
      archivedAt: true,
      stage: { select: { type: true } },
      quotations: { select: { version: true, status: true } },
    },
  },
  items: {
    orderBy: { position: 'asc' },
    select: {
      name: true,
      description: true,
      quantity: true,
      totalAmount: true,
    },
  },
} satisfies Prisma.QuotationSelect;

type PublicRow = Prisma.QuotationGetPayload<{ select: typeof PUBLIC_ROW }>;

type Loaded = {
  link: ResolvedLink;
  row: PublicRow;
  state: PublicStateName;
  today: string;
};

/** Where the signer came from; stored with the signature, never logged. */
export type SignerOrigin = { ip: string | null; userAgent: string | null };

const CONTROL =
  /[\p{Cc}\u061c\u200b\u200e\u200f\u202a-\u202e\u2060\u2066-\u2069]/gu;

function sha256(bytes: Buffer): string {
  return createHash('sha256').update(bytes).digest('hex');
}

/**
 * What the client sees and does with a link (plan 19b, 4.2, 5.3 and 5.5).
 * Every method starts from a verified token and works on the one quotation it
 * names; none takes an id, and none reads the signed-in user. Customer
 * messages never mention the deal or anything internal, and nothing here logs
 * a token, a name, an IP address or a URL.
 */
@Injectable()
export class PublicQuotationService {
  private readonly logger = new Logger(PublicQuotationService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly links: QuotationLinksService,
    private readonly deals: DealsService,
    private readonly audit: AuditService,
    private readonly users: UsersService,
    private readonly notifications: NotificationsService,
    private readonly branding: BrandingService,
    private readonly settings: SettingsService,
    private readonly signed: SignedCopyService,
    @Inject(STORAGE_PROVIDER) private readonly storage: StorageProvider,
    private readonly firstProforma: FirstProformaRegistry,
  ) {}

  async view(token: string | undefined): Promise<PublicQuotation> {
    try {
      const loaded = await this.load(token);
      if (
        loaded.state !== 'EXPIRED' &&
        loaded.state !== 'REPLACED' &&
        loaded.state !== 'CLOSED' &&
        loaded.link.firstOpenedAt === null
      ) {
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
        filename: pdfFileName(row.number, row.version),
      };
    } catch (error) {
      throw this.fail('pdf', error);
    }
  }

  /** The PDF with the client's signature; 404 when signed on paper or not signed. */
  async signedPdf(token: string | undefined): Promise<PublicFile> {
    try {
      const { row, state } = await this.load(token);
      if (state !== 'ACCEPTED') this.assertReadable(state);
      return await this.signed.onlineSignedPdf(row.companyId, row.id);
    } catch (error) {
      throw this.fail('signedPdf', error);
    }
  }

  async accept(
    token: string | undefined,
    dto: AcceptQuotationDto,
    origin: SignerOrigin,
  ): Promise<PublicQuotation> {
    try {
      const strokes = parseStrokes(dto.strokes);
      if (strokes === null) throw fieldError('strokes', MSG_SIGN);
      const loaded = await this.load(token);
      this.assertAcceptable(loaded.state);
      const { link, row } = loaded;

      // Files and people are read before the transaction opens.
      const [pdf, html] = await Promise.all([
        this.readStored(row.pdfStorageKey, row.id),
        this.readStored(row.htmlStorageKey, row.id),
      ]);
      const content = readQuotationContent(row.content);
      const seller = (await this.sellerOf(row, content)).name;
      const client = content?.frozen?.client.name ?? '';
      const places = currencyDecimals(row.currency) ?? 2;
      const statement = acceptanceStatement({
        number: row.number,
        version: row.version,
        seller,
        client,
        total: row.total.toFixed(places),
        currency: row.currency,
        period: periodWords(row.billingInterval),
      });
      const notices = await this.noticesFor(row, places);
      const signature = {
        linkId: link.id,
        signerName: dto.name,
        signerJobTitle: dto.jobTitle ?? null,
        strokes,
        statement,
        ipAddress:
          origin.ip === null ? null : origin.ip.slice(0, SIGNATURE_IP_MAX),
        userAgent: cleanAgent(origin.userAgent),
        pdfSha256: sha256(pdf),
        htmlSha256: sha256(html),
      };

      const run = (): Promise<void> =>
        this.prisma.$transaction(
          (tx) => this.acceptWithinLocks(tx, loaded, signature, notices),
          DEFAULT_TX_OPTIONS,
        );
      try {
        await run();
      } catch (error) {
        if (!isDeadlock(error)) throw error;
        await run();
      }
      this.logger.log(
        `[quotations:publicAccept] quotation=${row.id} link=${link.id}`,
      );
      const answer = await this.present(await this.load(token));
      // After the answer is built, never awaited: the job must not compete with
      // this request for the connection. A failure is the timer's to retry.
      this.firstProforma.kick(row.id);
      return answer;
    } catch (error) {
      throw this.fail('accept', error);
    }
  }

  /**
   * The address of the proforma page, for the button on the accepted page.
   * The quotation link is the proof; nothing is made here and nothing about
   * the address is logged.
   */
  async openProforma(token: string | undefined): Promise<{ url: string }> {
    try {
      const { row, state } = await this.load(token);
      if (state !== 'ACCEPTED') throw new ConflictException(MSG_CANNOT_ACCEPT);
      const url = await this.firstProforma.publicUrl({
        companyId: row.companyId,
        dealId: row.dealId,
        quotationId: row.id,
      });
      if (url === null) throw new ConflictException(MSG_PROFORMA_NOT_READY);
      return { url };
    } catch (error) {
      throw this.fail('openProforma', error);
    }
  }

  // --- inside the transaction ------------------------------------------------------

  private async acceptWithinLocks(
    tx: Prisma.TransactionClient,
    loaded: Loaded,
    signature: SignatureRecord,
    notices: AcceptNotice[],
  ): Promise<void> {
    const { link, row } = loaded;
    // Lock order: deal, quotation rows, then the link row.
    const locked = await lockSeriesById(
      tx,
      this.deals,
      row.companyId,
      row.id,
      {},
    );
    if (!(await this.links.lockActive(tx, link.id))) {
      throw new NotFoundException(MSG_LINK_INVALID);
    }
    const now = new Date();
    const today = companyDay(now, row.company.timezone);
    if (locked.row.status === 'ACCEPTED') {
      throw new ConflictException(MSG_ALREADY_ACCEPTED);
    }
    try {
      assertCanDecide(locked.facts, 'ACCEPTED', today);
    } catch (error) {
      // The staff messages mention the deal; the client gets one plain sentence.
      if (error instanceof ConflictException) {
        throw new ConflictException(MSG_CANNOT_ACCEPT);
      }
      throw error;
    }
    let accepted: boolean;
    try {
      accepted = await acceptWithin(
        tx,
        {
          deals: this.deals,
          audit: this.audit,
          notifications: this.notifications,
        },
        {
          row: { id: row.id, companyId: row.companyId, dealId: row.dealId },
          now,
          by: { via: 'ONLINE', signature, notices },
        },
      );
    } catch (error) {
      // The deal move can refuse with words about the deal: the client gets one plain sentence.
      if (error instanceof HttpException) {
        this.logger.error(
          `[quotations:publicAccept] refused quotation=${row.id}: ${error.message}`,
        );
        throw new ConflictException(MSG_CANNOT_ACCEPT);
      }
      throw error;
    }
    if (!accepted) throw new ConflictException(MSG_CANNOT_ACCEPT);
    // The job row is the last write: the acceptance never waits for the proforma.
    await this.firstProforma.requestWithin(tx, {
      companyId: row.companyId,
      dealId: row.dealId,
      quotationId: row.id,
    });
  }

  // --- reading ---------------------------------------------------------------------

  /** The row of a verified token, its state, and company today. 404 for everything else. */
  private async load(token: string | undefined): Promise<Loaded> {
    const link = await this.links.resolve(token);
    if (link === null) throw new NotFoundException(MSG_LINK_INVALID);
    const row = await this.prisma.quotation.findFirst({
      where: { id: link.quotationId, companyId: link.companyId },
      select: PUBLIC_ROW,
    });
    if (row === null) throw new NotFoundException(MSG_LINK_INVALID);
    const now = new Date();
    const today = companyDay(now, row.company.timezone);
    const state = publicState(
      {
        linkRevoked: false,
        status: row.status,
        validUntil: row.validUntil.toISOString().slice(0, 10),
        decidedAt: row.decidedAt,
        dealArchived: row.deal.archivedAt !== null,
        dealStageType: row.deal.stage.type,
        otherAccepted: row.deal.quotations.some(
          (entry) =>
            entry.status === 'ACCEPTED' && entry.version !== row.version,
        ),
      },
      today,
      now,
    );
    if (state === null) throw new NotFoundException(MSG_LINK_INVALID);
    return { link, row, state, today };
  }

  private assertReadable(state: PublicStateName): void {
    if (state !== 'OPEN' && state !== 'ACCEPTED') {
      throw new ConflictException(MSG_CANNOT_ACCEPT);
    }
  }

  private assertAcceptable(state: PublicStateName): void {
    if (state === 'ACCEPTED') throw new ConflictException(MSG_ALREADY_ACCEPTED);
    if (state !== 'OPEN') throw new ConflictException(MSG_CANNOT_ACCEPT);
  }

  private async present(loaded: Loaded): Promise<PublicQuotation> {
    const { row, state } = loaded;
    const content = readQuotationContent(row.content);
    const profile = await this.sellerOf(row, content);
    if (state === 'EXPIRED' || state === 'REPLACED' || state === 'CLOSED') {
      return { state, number: row.number, seller: profile };
    }
    const places = currencyDecimals(row.currency) ?? 2;
    const clientName = content?.frozen?.client.name ?? '';
    const accepted = state === 'ACCEPTED';
    return {
      state,
      number: row.number,
      version: row.version,
      seller: profile,
      clientName,
      validUntil: row.validUntil.toISOString().slice(0, 10),
      currency: row.currency,
      billingInterval: row.billingInterval,
      lines: row.items.map((item) => ({
        name: item.name,
        description: item.description,
        quantity: item.quantity.toFixed(2),
        total: item.totalAmount.toFixed(places),
      })),
      subtotal: row.subtotal.toFixed(places),
      vatRate: row.vatRate.toFixed(2),
      vatAmount: row.vatAmount.toFixed(places),
      total: row.total.toFixed(places),
      showsPackages:
        content?.sections.some(
          (section) => section.kind === 'PACKAGES' && section.enabled,
        ) ?? false,
      statement: accepted
        ? null
        : acceptanceStatement({
            number: row.number,
            version: row.version,
            seller: profile.name,
            client: clientName,
            total: row.total.toFixed(places),
            currency: row.currency,
            period: periodWords(row.billingInterval),
          }),
      acceptedAt: row.decidedAt?.toISOString() ?? null,
      signedBy: row.signature?.signerName ?? null,
      canDownloadSigned: accepted && row.signature !== null,
      payment: await this.nextStep(row, accepted),
    };
  }

  /** 5.9: the first two cases belong here, the rest to the proformas module. */
  private async nextStep(
    row: PublicRow,
    accepted: boolean,
  ): Promise<PublicNextStep> {
    if (!accepted) {
      return { state: row.total.gt(0) ? 'AFTER_ACCEPT' : 'NONE' };
    }
    return this.firstProforma.publicStep({
      companyId: row.companyId,
      dealId: row.dealId,
      quotationId: row.id,
      total: row.total,
      dealOpen: row.deal.archivedAt === null && row.deal.stage.type !== 'LOST',
      timezone: row.company.timezone,
    });
  }

  /** The seller as frozen in the document; today's profile only for a version with none. */
  private async sellerOf(
    row: PublicRow,
    content: ReturnType<typeof readQuotationContent>,
  ): Promise<PublicSeller> {
    const frozen = content?.frozen?.seller ?? null;
    const seller =
      frozen ?? (await this.settings.companyProfile(row.companyId));
    return {
      name: seller.legalName,
      email: seller.email,
      phone: seller.phone,
    };
  }

  private async readStored(key: string | null, id: string): Promise<Buffer> {
    if (key === null) {
      this.logger.error(`[quotations:public] no stored file quotation=${id}`);
      throw new InternalServerErrorException(MSG_FAILED);
    }
    try {
      return await readStoredFile(this.storage, key);
    } catch (error) {
      this.logger.error(
        `[quotations:public] stored file unreadable quotation=${id}: ${describeStorageError(error)}`,
      );
      throw new InternalServerErrorException(MSG_FAILED);
    }
  }

  /** The deal owner and the sender, if they are active and may see the quotation. */
  private async noticesFor(
    row: PublicRow,
    places: number,
  ): Promise<AcceptNotice[]> {
    const ids = [...new Set([row.deal.ownerId, row.sentBy?.id ?? null])].filter(
      (id): id is string => id !== null,
    );
    const notices: AcceptNotice[] = [];
    for (const id of ids) {
      try {
        const person = await this.users.recipientFor(row.companyId, id);
        if (
          person === null ||
          !person.isActive ||
          !hasPermission(person.access, QUOTATIONS, 'view') ||
          !isInScope(person.access, QUOTATIONS, row.deal.ownerId)
        ) {
          continue;
        }
        notices.push({
          userId: person.id,
          title: `${row.number} v${row.version} was accepted online`,
          body: `${row.deal.title}, ${money(row.total.toFixed(places), row.currency)}`,
          link: `/quotations/${row.id}`,
          dedupeKey: `quotation-accepted:${row.id}`,
        });
      } catch (error) {
        // A person we cannot load does not stop the client from accepting.
        this.logger.warn(
          `[quotations:publicAccept] could not load a recipient quotation=${row.id}: ${describeError(error)}`,
        );
      }
    }
    return notices;
  }

  private fail(method: string, error: unknown): HttpException {
    if (error instanceof HttpException) return error;
    if (isDeadlock(error)) return new ConflictException(MSG_BUSY);
    this.logger.error(`[quotations:public.${method}] ${describeError(error)}`);
    return new InternalServerErrorException(MSG_FAILED);
  }
}

function cleanAgent(agent: string | null): string | null {
  if (agent === null) return null;
  const cleaned = agent
    .replace(CONTROL, ' ')
    .trim()
    .slice(0, SIGNATURE_USER_AGENT_MAX);
  return cleaned === '' ? null : cleaned;
}
