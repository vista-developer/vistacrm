import {
  BadGatewayException,
  ConflictException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
  PreconditionFailedException,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { ActivitiesService } from '../activities/activities.service';
import { AuditService } from '../audit/audit.service';
import { BrandingService } from '../branding/branding.service';
import { hasPermission } from '../common/authorization/has-permission';
import { isInScope } from '../common/authorization/owner-scope';
import { companyClock, companyDay } from '../common/company-time';
import {
  DEFAULT_TX_OPTIONS,
  QUOTATION_PDF_MAX_BYTES,
} from '../common/constants';
import { isDeadlock } from '../common/db-helpers';
import {
  describeError,
  describeMailError,
  describeStorageError,
} from '../common/errors/describe-error';
import { fieldError } from '../common/errors/field-error';
import type { AuthUser } from '../common/types/auth-user';
import { ContactsService } from '../contacts/contacts.service';
import { DealsService } from '../deals/deals.service';
import { longDate } from '../document-html/format';
import { PermissionModule, Prisma } from '../generated/prisma/client';
import { MailService } from '../mail/mail.service';
import {
  fillProformaPlaceholders,
  proformaEmail,
} from '../mail/templates/proforma.template';
import { PrismaService } from '../prisma/prisma.service';
import { QuotationSourceService } from '../quotations/quotation-source.service';
import { dateOnly } from '../sales-documents/dates';
import { sameVersion } from '../sales-documents/if-match';
import { quotationTotals } from '../sales-documents/quotation-totals';
import { storedLine } from '../sales-documents/sales-lines';
import { readStoredFile } from '../sales-documents/stored-read';
import { SettingsService } from '../settings/settings.service';
import { FileCleanupService } from '../storage/file-cleanup.service';
import { settleFailedUpload } from '../storage/settle-upload';
import {
  STORAGE_PROVIDER,
  type StorageProvider,
} from '../storage/storage.types';
import type { SendProformaDto } from './dto/proforma-fields.dto';
import {
  ProformaDocumentService,
  proformaFileName,
} from './proforma-document.service';
import type { ProformaContent } from './proforma-content';
import { lockProformaById } from './proforma-lock';
import { NO_MONEY, factsOf, type FullRow, FULL } from './proforma-rows';
import { MSG_FROZEN, assertCanSend } from './proforma-status';
import { ProformaViewService } from './proforma-view.service';
import {
  firstPaymentBlock,
  firstSourceProblem,
  msgFirstConfirming,
  msgFirstReceived,
} from './proformas.service';
import type { ProformaDetail, ProformaSendOptions } from './proformas.types';

const MSG_NOT_FOUND = 'Proforma not found';
const MSG_VERSION_REQUIRED = 'Reload and try again';
const MSG_VERSION = 'This proforma was just changed. Reload and try again';
const MSG_NO_MAIL =
  'Email is not set up. Download the PDF, send it yourself, then use Mark as sent';
const MSG_MAIL_FAILED =
  'The email could not be sent. Nothing was changed. Try again';
const MSG_PDF_MISSING = 'The PDF could not be found';
const MSG_SEND_FAILED = 'The proforma could not be sent. Try again';
const MSG_LOAD_FAILED = 'Failed to load the proforma';
const MSG_BUSY = 'This is being changed right now. Try again';
const MSG_RECIPIENT = "One of these contacts can't receive this proforma";
const MSG_PDF_TOO_LARGE =
  'The PDF is larger than 15 MB. Use smaller images in the template';

const DEALS = PermissionModule.DEALS;

type Recipient = { id: string; name: string };

/** How a period reads inside the email text. */
function periodWords(
  row: Pick<
    FullRow,
    'purpose' | 'billingInterval' | 'periodStart' | 'periodEnd'
  >,
): string {
  if (row.purpose === 'LATER_PERIOD') {
    if (row.periodStart === null || row.periodEnd === null) {
      return 'our services';
    }
    return `${longDate(dateOnly(row.periodStart))} to ${longDate(dateOnly(row.periodEnd))}`;
  }
  switch (row.billingInterval) {
    case 'ONE_TIME':
      return 'our services';
    case 'MONTHLY':
      return 'the first month';
    case 'QUARTERLY':
      return 'the first quarter';
    case 'YEARLY':
      return 'the first year';
    default: {
      const unreachable: never = row.billingInterval;
      return unreachable;
    }
  }
}

/**
 * Sending a proforma (plan 20, 5.5). Three steps so no email, print or file
 * write happens inside a transaction: A checks, freezes and takes a lease; the
 * PDF, the stored copy and the email happen with no transaction open; B
 * settles the result. A failure clears the lease and the stored files.
 */
@Injectable()
export class ProformaSendService {
  private readonly logger = new Logger(ProformaSendService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly deals: DealsService,
    private readonly settings: SettingsService,
    private readonly contacts: ContactsService,
    private readonly activities: ActivitiesService,
    private readonly branding: BrandingService,
    private readonly mail: MailService,
    private readonly cleanup: FileCleanupService,
    private readonly quotationSource: QuotationSourceService,
    private readonly view: ProformaViewService,
    private readonly document: ProformaDocumentService,
    @Inject(STORAGE_PROVIDER) private readonly storage: StorageProvider,
  ) {}

  async sendOptions(user: AuthUser, id: string): Promise<ProformaSendOptions> {
    try {
      const row = await this.view.read(this.prisma, user, id);
      const [options, profile, setting] = await Promise.all([
        this.contacts.emailOptions(user, row.deal.account.id),
        this.settings.companyProfile(user.companyId),
        this.settings.proformaSettings(user.companyId),
      ]);
      const primary = options.find(
        (option) => option.id === row.deal.primaryContactId,
      );
      const values = {
        number: row.number,
        company: profile.legalName,
        name: primary?.name ?? '',
        period: periodWords(row),
        dueDate: longDate(dateOnly(row.dueOn)),
        sender: user.name,
      };
      return {
        mailConfigured: this.mail.isConfigured(),
        contacts: options,
        defaultContactIds: primary === undefined ? [] : [primary.id],
        canLink: false,
        onlinePayment: 'OFF',
        allowPayment: false,
        subject: fillProformaPlaceholders(setting.emailSubject, values),
        message: fillProformaPlaceholders(setting.emailMessage, values),
        senderEmail: user.email,
      };
    } catch (error) {
      throw this.fail('sendOptions', error, MSG_LOAD_FAILED);
    }
  }

  send(
    user: AuthUser,
    id: string,
    dto: SendProformaDto,
    ifMatch: string | undefined,
  ): Promise<ProformaDetail> {
    return this.issue(user, id, ifMatch, dto);
  }

  markSent(
    user: AuthUser,
    id: string,
    ifMatch: string | undefined,
  ): Promise<ProformaDetail> {
    return this.issue(user, id, ifMatch, null);
  }

  private async issue(
    user: AuthUser,
    id: string,
    ifMatch: string | undefined,
    dto: SendProformaDto | null,
  ): Promise<ProformaDetail> {
    if (ifMatch === undefined) {
      throw new HttpException(
        MSG_VERSION_REQUIRED,
        HttpStatus.PRECONDITION_REQUIRED,
      );
    }
    const method = dto === null ? 'markSent' : 'send';
    if (dto !== null && !this.mail.isConfigured()) {
      throw new ServiceUnavailableException(MSG_NO_MAIL);
    }
    // Set once the clean-up row exists: from then on a failure must settle it.
    const reserved: string[] = [];
    let lease: Date | null = null;
    try {
      // Step A.
      const claimed = await this.write((tx) =>
        this.claimWithin(tx, user, id, ifMatch, dto),
      );
      lease = claimed.lease;

      // Step 2, no transaction open.
      const row = await this.prisma.proformaInvoice.findFirst({
        where: { id, companyId: user.companyId },
        select: FULL,
      });
      if (!row) throw new NotFoundException(MSG_NOT_FOUND);
      const resend = row.status === 'SENT';
      let content: Buffer;
      let key = row.pdfStorageKey;
      let htmlKey: string | null = row.htmlStorageKey;
      if (resend) {
        if (key === null) {
          throw new InternalServerErrorException(MSG_PDF_MISSING);
        }
        content = await this.readStored(key, id);
      } else {
        const rendered = await this.document.render(user, row, false);
        content = rendered.pdf;
        if (content.length > QUOTATION_PDF_MAX_BYTES) {
          throw new UnprocessableEntityException(MSG_PDF_TOO_LARGE);
        }
        const base = `documents/${user.companyId}/proforma/${id}/${randomUUID()}`;
        key = `${base}.pdf`;
        htmlKey = `${base}.html`;
        await this.cleanup.expect(key);
        reserved.push(key);
        await this.cleanup.expect(htmlKey);
        reserved.push(htmlKey);
        try {
          await this.storage.save(key, content, 'application/pdf');
          await this.storage.save(
            htmlKey,
            Buffer.from(rendered.html, 'utf8'),
            'text/html',
          );
        } catch (error) {
          this.logger.error(
            `[proformas:${method}] storage write failed proforma=${id}: ${describeStorageError(error)}`,
          );
          throw new InternalServerErrorException(MSG_SEND_FAILED);
        }
      }
      if (dto !== null) {
        await this.email(user, row, dto, claimed.emails, content);
      }

      // Step B.
      const detail = await this.write((tx) =>
        this.settleWithin(tx, user, id, {
          key: resend ? null : key,
          htmlKey: resend ? null : htmlKey,
          lease: resend ? null : lease,
          byEmail: dto !== null,
          resend,
          recipients: claimed.recipients,
        }),
      );
      this.logger.log(`[proformas:${method}] actor=${user.id} proforma=${id}`);
      return detail;
    } catch (error) {
      await this.undoIssue(user, id, lease, reserved);
      throw this.fail(method, error, MSG_SEND_FAILED);
    }
  }

  private async claimWithin(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    id: string,
    ifMatch: string,
    dto: SendProformaDto | null,
  ): Promise<{
    lease: Date | null;
    emails: string[];
    recipients: Recipient[];
  }> {
    const { row, deal } = await lockProformaById(tx, this.deals, user, id);
    if (!sameVersion(ifMatch, row.updatedAt)) {
      throw new PreconditionFailedException(MSG_VERSION);
    }
    const now = new Date();
    const today = companyDay(now, user.company.timezone);
    const money = (await this.view.moneyFor(user.companyId, [row])).get(row.id);
    const facts = factsOf(row, money?.money ?? NO_MONEY, today, now);
    const firstSend = row.status === 'DRAFT';
    assertCanSend({ ...facts, dueOn: dateOnly(row.dueOn) }, today, firstSend);
    if (dto === null && !firstSend) throw new ConflictException(MSG_FROZEN);
    if (row.purpose === 'FIRST_PAYMENT') {
      await this.assertFirstNotPaid(
        tx,
        user.companyId,
        row.dealId,
        firstSend ? row.quotationId : undefined,
      );
    }

    let emails: string[] = [];
    let recipients: Recipient[] = [];
    if (dto !== null) {
      const options = await this.contacts.emailOptions(user, deal.accountId);
      const chosen = dto.contactIds.map((contactId) =>
        options.find((option) => option.id === contactId),
      );
      const found = chosen.flatMap((option) => (option ? [option] : []));
      if (found.length !== chosen.length) {
        throw fieldError('contactIds', MSG_RECIPIENT);
      }
      emails = found.map((option) => option.email);
      recipients = found.map((option) => ({
        id: option.id,
        name: option.name,
      }));
    }
    // A proforma that was sent already is only emailed again; nothing changes.
    if (!firstSend) return { lease: null, emails, recipients };

    const linesLocked =
      row.purpose === 'FIRST_PAYMENT' && row.quotationId !== null;
    let totals: ReturnType<typeof quotationTotals> | null = null;
    if (!linesLocked) {
      // Priced again at today's rate; the rate is frozen with the send.
      const rate = await this.settings.vatRate(user.companyId, tx);
      totals = quotationTotals(row.items.map(storedLine), rate, row.currency);
      for (const [position, stored] of row.items.entries()) {
        const worked = totals.lines[position];
        if (worked === undefined) throw new Error('Line totals missing');
        await tx.proformaItem.update({
          where: { id: stored.id },
          data: {
            vatRate: rate,
            netAmount: worked.net,
            vatAmount: worked.vat,
            totalAmount: worked.total,
          },
          select: { id: true },
        });
      }
    }
    const frozen = await this.freeze(tx, user, row);
    const lease = new Date();
    await tx.proformaInvoice.update({
      where: { id },
      data: {
        content: frozen,
        sendStartedAt: lease,
        ...(totals === null
          ? {}
          : {
              vatRate: totals.vatRate,
              subtotal: totals.subtotal,
              discountTotal: totals.discountTotal,
              vatAmount: totals.vatAmount,
              total: totals.total,
            }),
      },
      select: { id: true },
    });
    return { lease, emails, recipients };
  }

  /** Part A guard: a first payment already taken through the quotation's own link is not asked for again. */
  private async assertFirstNotPaid(
    tx: Prisma.TransactionClient,
    companyId: string,
    dealId: string,
    draftQuotationId?: string | null,
  ): Promise<void> {
    const source = await this.quotationSource.forDeal(tx, companyId, dealId);
    if (draftQuotationId !== undefined) {
      const problem = firstSourceProblem(source, draftQuotationId);
      if (problem !== null) throw new ConflictException(problem);
    }
    const block = firstPaymentBlock(source, null);
    if (block === null) return;
    if (source.kind === 'ACCEPTED' && source.payment !== null) {
      throw new ConflictException(
        source.payment.status === 'PAID'
          ? msgFirstReceived(source.number)
          : msgFirstConfirming(source.number),
      );
    }
  }

  /**
   * Step A: the content takes today's seller, client, bank block and date, and
   * the image rows point at the images used now (all share-locked so none can
   * be deleted before the send settles).
   */
  private async freeze(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    row: FullRow,
  ): Promise<ProformaContent> {
    const companyId = user.companyId;
    const look = await this.document.lookFor(tx, companyId, row.quotationId);
    const live = await this.document.liveDetails(tx, user, row, look);
    const logoId = await this.settings.currentLogoImageId(companyId, tx);
    const logo =
      logoId === null
        ? null
        : await this.branding.lockLogoWithin(tx, companyId, logoId);
    await this.branding.lockSlots(tx, companyId, look.images);
    await tx.proformaImage.deleteMany({ where: { proformaId: row.id } });
    const images: {
      slot: 'LOGO' | 'WATERMARK' | 'FOOTER_STRIP' | 'QR_CODE';
      id: string;
    }[] = [];
    if (logo !== null) images.push({ slot: 'LOGO', id: logo });
    if (look.images.watermark !== null) {
      images.push({ slot: 'WATERMARK', id: look.images.watermark });
    }
    if (look.images.footerStrip !== null) {
      images.push({ slot: 'FOOTER_STRIP', id: look.images.footerStrip });
    }
    if (look.images.qrCode !== null) {
      images.push({ slot: 'QR_CODE', id: look.images.qrCode });
    }
    if (images.length > 0) {
      await tx.proformaImage.createMany({
        data: images.map((image) => ({
          companyId,
          proformaId: row.id,
          slot: image.slot,
          brandImageId: image.id,
        })),
      });
    }
    return {
      schema: 1,
      theme: look.theme,
      seller: live.seller,
      client: live.client,
      bank: live.bank,
      issuedOn: live.today,
    };
  }

  private async email(
    user: AuthUser,
    row: FullRow,
    dto: SendProformaDto,
    to: string[],
    content: Buffer,
  ): Promise<void> {
    const message = proformaEmail(dto.subject, dto.message, null, false);
    try {
      await this.mail.send({
        to: to.join(', '),
        subject: message.subject,
        text: message.text,
        html: message.html,
        attachments: [
          {
            filename: proformaFileName(row.number),
            content,
            contentType: 'application/pdf',
          },
        ],
        replyTo: user.email,
        ...(dto.copyMe === true ? { bcc: user.email } : {}),
      });
    } catch (error) {
      this.logger.error(
        `[proformas:send] mail failed proforma=${row.id}: ${describeMailError(error)}`,
      );
      throw new BadGatewayException(MSG_MAIL_FAILED);
    }
  }

  private async settleWithin(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    id: string,
    result: {
      key: string | null;
      htmlKey: string | null;
      lease: Date | null;
      byEmail: boolean;
      resend: boolean;
      recipients: Recipient[];
    },
  ): Promise<ProformaDetail> {
    const { row, deal } = await lockProformaById(tx, this.deals, user, id);
    const now = new Date();
    if (result.resend && row.status !== 'SENT') {
      throw new ConflictException(MSG_VERSION);
    }
    if (!result.resend) {
      if (
        row.status !== 'DRAFT' ||
        row.sendStartedAt === null ||
        result.lease === null ||
        row.sendStartedAt.getTime() !== result.lease.getTime() ||
        result.key === null ||
        result.htmlKey === null
      ) {
        throw new ConflictException(MSG_VERSION);
      }
      if (
        !(await this.cleanup.settleWithin(tx, result.key)) ||
        !(await this.cleanup.settleWithin(tx, result.htmlKey))
      ) {
        // The job took it during a very slow send: the content may be gone.
        throw new InternalServerErrorException(MSG_SEND_FAILED);
      }
      await tx.proformaInvoice.update({
        where: { id },
        data: {
          status: 'SENT',
          sentAt: now,
          sentById: user.id,
          sentByEmail: result.byEmail,
          pdfStorageKey: result.key,
          htmlStorageKey: result.htmlKey,
          sendStartedAt: null,
        },
        select: { id: true },
      });
    }
    await this.audit.record(tx, user, [
      {
        action: 'proforma.sent',
        entityId: id,
        after: {
          byEmail: result.byEmail,
          contactIds: result.recipients.map((recipient) => recipient.id),
          resend: result.resend,
          total: row.total.toFixed(2),
          vatRate: row.vatRate.toFixed(2),
        },
      },
    ]);
    if (result.byEmail) {
      const may =
        hasPermission(user, PermissionModule.ACTIVITIES, 'create') &&
        hasPermission(user, DEALS, 'edit') &&
        isInScope(user, DEALS, deal.ownerId) &&
        !deal.archived;
      if (may) {
        await this.activities.addWithin(
          tx,
          user,
          { entity: 'DEALS', id: row.dealId },
          {
            type: 'EMAIL',
            subject: `Proforma ${row.number} sent`,
            body: `Sent to ${result.recipients.map((recipient) => recipient.name).join(', ')}`,
            date: companyDay(now, user.company.timezone),
            time: companyClock(now, user.company.timezone),
          },
        );
      }
    }
    return this.view.detailWithin(tx, user, id);
  }

  /** After a failed send: clear the lease and settle the stored content. Never throws. */
  private async undoIssue(
    user: AuthUser,
    id: string,
    lease: Date | null,
    reserved: readonly string[],
  ): Promise<void> {
    if (lease !== null) {
      try {
        const removedKey = await this.prisma.$transaction(async (tx) => {
          const cleared = await tx.proformaInvoice.updateMany({
            where: {
              id,
              companyId: user.companyId,
              status: 'DRAFT',
              sendStartedAt: lease,
            },
            data: { sendStartedAt: null, content: Prisma.DbNull },
          });
          if (cleared.count !== 1) return null;
          // The frozen copy and the image rows only belong to a send that happened.
          const logoRow = await tx.proformaImage.findFirst({
            where: { proformaId: id, slot: 'LOGO' },
            select: { brandImageId: true },
          });
          await tx.proformaImage.deleteMany({ where: { proformaId: id } });
          // A replaced logo that nothing else uses must not stay behind.
          if (logoRow === null) return null;
          const currentLogo = await this.settings.currentLogoImageId(
            user.companyId,
            tx,
          );
          if (currentLogo === logoRow.brandImageId) return null;
          return this.branding.deleteIfUnusedWithin(
            tx,
            user.companyId,
            logoRow.brandImageId,
          );
        }, DEFAULT_TX_OPTIONS);
        await this.branding.removeContent(removedKey);
      } catch (error) {
        this.logger.error(
          `[proformas:send] could not clear the lease proforma=${id}: ${describeError(error)}`,
        );
      }
    }
    for (const key of reserved) {
      await settleFailedUpload(
        this.cleanup,
        key,
        () =>
          this.prisma.proformaInvoice.findFirst({
            where: {
              id,
              OR: [{ pdfStorageKey: key }, { htmlStorageKey: key }],
            },
            select: { id: true },
          }),
        (error) => {
          this.logger.error(
            `[proformas:send] could not settle a stored file proforma=${id}: ${describeError(error)}`,
          );
        },
      );
    }
  }

  private async readStored(key: string, id: string): Promise<Buffer> {
    try {
      return await readStoredFile(this.storage, key);
    } catch (error) {
      this.logger.error(
        `[proformas:send] stored pdf unreadable proforma=${id}: ${describeStorageError(error)}`,
      );
      throw new InternalServerErrorException(MSG_PDF_MISSING);
    }
  }

  private async write<T>(
    operation: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    try {
      return await this.prisma.$transaction(operation, DEFAULT_TX_OPTIONS);
    } catch (error) {
      if (!isDeadlock(error)) throw error;
      return await this.prisma.$transaction(operation, DEFAULT_TX_OPTIONS);
    }
  }

  private fail(
    method: string,
    error: unknown,
    fallbackMessage: string,
  ): HttpException {
    if (error instanceof HttpException) return error;
    if (isDeadlock(error)) return new ConflictException(MSG_BUSY);
    this.logger.error(`[proformas:${method}] ${describeError(error)}`);
    return new InternalServerErrorException(fallbackMessage);
  }
}
