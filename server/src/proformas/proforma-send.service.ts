import { UsersService } from '../users/users.service';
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
import { addLocalDays, companyClock, companyDay } from '../common/company-time';
import {
  DEFAULT_TX_OPTIONS,
  QUOTATION_PDF_MAX_BYTES,
} from '../common/constants';
import { isDeadlock } from '../common/db-helpers';
import {
  describeError,
  describeMailError,
  describeSafeError,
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
import { OnlinePaymentsService } from '../online-payments/online-payments.service';
import { QuotationSourceService } from '../quotations/quotation-source.service';
import { dateOnly, toDate } from '../sales-documents/dates';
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
import { takeOverJob } from './auto-proforma-takeover';
import { actorOf, type ProformaActor } from './proforma-actor';
import {
  ProformaDocumentService,
  proformaFileName,
} from './proforma-document.service';
import type { ProformaContent } from './proforma-content';
import { lockProformaById, lockProformaForSystem } from './proforma-lock';
import { ProformaLinksService } from './online/proforma-links.service';
import { NO_MONEY, factsOf, type FullRow, FULL } from './proforma-rows';
import { MSG_FROZEN, assertCanSend } from './proforma-status';
import { ProformaViewService } from './proforma-view.service';
import {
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
/** Step B committed (the email has gone) but the answer could not be read: never "try again". */
const MSG_SENT_RELOAD =
  'The proforma was sent, but this page could not be refreshed. Reload the page';
const MSG_LOAD_FAILED = 'Failed to load the proforma';
const MSG_BUSY = 'This is being changed right now. Try again';
const MSG_RECIPIENT = "One of these contacts can't receive this proforma";
const MSG_PDF_TOO_LARGE =
  'The PDF is larger than 15 MB. Use smaller images in the template';

const DEALS = PermissionModule.DEALS;

type Recipient = { id: string; name: string };

/** One run of the internal issue path (plan 20, 5.5). */
type IssueContext = {
  actor: ProformaActor;
  /** The signed-in sender; null when the system acts. */
  user: AuthUser | null;
  id: string;
  /** Staff only. */
  ifMatch: string | null;
  /** The email to send; null for mark as sent and for the automatic step. */
  dto: SendProformaDto | null;
  /** The automatic job's check of its own lease, first in each transaction. */
  guard: ((tx: Prisma.TransactionClient) => Promise<void>) | null;
};

/** How a period reads inside the email text. */
export function periodWords(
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
    private readonly payments: OnlinePaymentsService,
    private readonly links: ProformaLinksService,
    @Inject(STORAGE_PROVIDER) private readonly storage: StorageProvider,
    private readonly users: UsersService,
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
      // A first payment from a quotation goes to whom the quotation was sent.
      let defaults: string[] = primary === undefined ? [] : [primary.id];
      if (row.purpose === 'FIRST_PAYMENT' && row.quotationId !== null) {
        const source = await this.quotationSource.forDeal(
          this.prisma,
          user.companyId,
          row.dealId,
        );
        if (source.kind === 'ACCEPTED' && source.id === row.quotationId) {
          const sentTo = source.sentToContactIds.filter((contactId) =>
            options.some((option) => option.id === contactId),
          );
          if (sentTo.length > 0) defaults = sentTo.slice(0, 5);
        }
      }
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
        defaultContactIds: defaults,
        canLink: true,
        onlinePayment: this.payments.canPay(row.total, row.currency)
          ? this.payments.mode
          : 'OFF',
        allowPayment: await this.links.defaultAllowPayment(user.companyId, id),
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
    return this.issueByStaff(user, id, ifMatch, dto);
  }

  markSent(
    user: AuthUser,
    id: string,
    ifMatch: string | undefined,
  ): Promise<ProformaDetail> {
    return this.issueByStaff(user, id, ifMatch, null);
  }

  private async issueByStaff(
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
    if (dto !== null && !this.mail.isConfigured()) {
      throw new ServiceUnavailableException(MSG_NO_MAIL);
    }
    const detail = await this.issue({
      actor: actorOf(user),
      user,
      id,
      ifMatch,
      dto,
      guard: null,
    });
    if (detail === null)
      throw new InternalServerErrorException(MSG_SEND_FAILED);
    return detail;
  }

  /**
   * The system's way through the same path (plan 20, 5.8, step 2): claim,
   * render and store, settle to SENT with no sender and no email. `guard` runs
   * first in both transactions and throws when the job lost its lease.
   */
  async issueAutomatically(
    actor: ProformaActor,
    id: string,
    guard: (tx: Prisma.TransactionClient) => Promise<void>,
  ): Promise<void> {
    await this.issue({
      actor,
      user: null,
      id,
      ifMatch: null,
      dto: null,
      guard,
    });
  }

  /**
   * The one internal path (plan 20, 5.5): claim, render-and-store and settle.
   * Staff send, mark as sent and the automatic job all go through here.
   */
  private async issue(ctx: IssueContext): Promise<ProformaDetail | null> {
    const { actor, user, id, dto } = ctx;
    const method =
      ctx.guard !== null ? 'auto' : dto === null ? 'markSent' : 'send';
    // Set once the clean-up row exists: from then on a failure must settle it.
    const reserved: string[] = [];
    let lease: Date | null = null;
    // Once step B has committed, the send stands: a failure after it never undoes it.
    let settled = false;
    try {
      // Step A.
      const claimed = await this.write((tx) => this.claimWithin(tx, ctx));
      lease = claimed.lease;

      // Step 2, no transaction open.
      const row = await this.prisma.proformaInvoice.findFirst({
        where: { id, companyId: actor.companyId },
        select: FULL,
      });
      if (!row) throw new NotFoundException(MSG_NOT_FOUND);
      // Payment switched off by this send: a page that is open is closed now that the
      // switch is committed (never throws; a paid or confirming one stays).
      if (user !== null && claimed.linkId !== null && !claimed.allowPayment) {
        await this.closeCheckouts(actor.companyId, row);
      }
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
        const rendered = await this.document.render(actor, row, false);
        content = rendered.pdf;
        if (content.length > QUOTATION_PDF_MAX_BYTES) {
          throw new UnprocessableEntityException(MSG_PDF_TOO_LARGE);
        }
        const base = `documents/${actor.companyId}/proforma/${id}/${randomUUID()}`;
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
      if (dto !== null && user !== null) {
        await this.email(
          user,
          row,
          dto,
          claimed.emails,
          content,
          claimed.linkId === null ? null : this.links.urlOf(claimed.linkId),
          claimed.allowPayment && this.payments.canPay(row.total, row.currency),
        );
      }

      // Step B. The detail is read after it commits, so the transaction stays short.
      await this.write((tx) =>
        this.settleWithin(tx, ctx, {
          key: resend ? null : key,
          htmlKey: resend ? null : htmlKey,
          lease: resend ? null : lease,
          byEmail: dto !== null,
          resend,
          recipients: claimed.recipients,
        }),
      );
      settled = true;
      this.logger.log(
        `[proformas:${method}] actor=${actor.userId ?? 'system'} proforma=${id}`,
      );
      return user === null
        ? null
        : await this.view.detailWithin(this.prisma, user, id);
    } catch (error) {
      if (settled) {
        this.logger.warn(
          `[proformas:${method}] sent, then the read failed proforma=${id}: ${describeSafeError(error)}`,
        );
        throw new InternalServerErrorException(MSG_SENT_RELOAD);
      }
      await this.undoIssue(actor, id, lease, reserved);
      throw this.fail(method, error, MSG_SEND_FAILED);
    }
  }

  private async claimWithin(
    tx: Prisma.TransactionClient,
    ctx: IssueContext,
  ): Promise<{
    lease: Date | null;
    emails: string[];
    recipients: Recipient[];
    /** The active link, made here; its address goes in the email. */
    linkId: string | null;
    /** The staff switch of that link; false when there is none. */
    allowPayment: boolean;
  }> {
    const { actor, user, id, dto, ifMatch } = ctx;
    const { companyId } = actor;
    const { row, deal } =
      user === null
        ? await lockProformaForSystem(tx, this.deals, companyId, id)
        : await lockProformaById(tx, this.deals, user, id);
    // The job's own lease is checked once the proforma rows are held (5.13).
    if (ctx.guard !== null) await ctx.guard(tx);
    if (ifMatch !== null && !sameVersion(ifMatch, row.updatedAt)) {
      throw new PreconditionFailedException(MSG_VERSION);
    }
    const now = new Date();
    const today = companyDay(now, actor.timezone);
    if (user !== null) {
      // A lease is a 409 and a waiting job ends as STAFF now; a call for attention
      // is only ended when the send settles, so a send that fails leaves it standing.
      await takeOverJob(tx, companyId, { proformaId: id }, 'EDIT', now);
    }
    const money = (await this.view.moneyFor(companyId, [row])).get(row.id);
    const facts = factsOf(row, money?.money ?? NO_MONEY, today, now);
    const firstSend = row.status === 'DRAFT';
    let dueOn = dateOnly(row.dueOn);
    // The job moves a date that passed while it waited; staff are asked to choose one.
    if (ctx.guard !== null && firstSend && dueOn < today) {
      const setting = await this.settings.proformaSettings(companyId, tx);
      dueOn = addLocalDays(today, setting.dueDays);
      await tx.proformaInvoice.update({
        where: { id },
        data: { dueOn: toDate(dueOn) },
        select: { id: true },
      });
    }
    // The job holds the row through its own lease, which must not stop itself.
    const ownFacts = ctx.guard === null ? facts : { ...facts, sending: false };
    assertCanSend({ ...ownFacts, dueOn }, today, firstSend);
    if (dto === null && user !== null && !firstSend) {
      throw new ConflictException(MSG_FROZEN);
    }
    if (row.purpose === 'FIRST_PAYMENT') {
      if (firstSend) {
        const problem = firstSourceProblem(
          await this.quotationSource.forDeal(tx, companyId, row.dealId),
          row.quotationId,
        );
        if (problem !== null) throw new ConflictException(problem);
      }
      const state = await this.payments.firstPaymentState(
        tx,
        companyId,
        row.dealId,
      );
      if (state.state === 'PAID') {
        throw new ConflictException(msgFirstReceived(state.number ?? ''));
      }
      if (state.state === 'PROCESSING') {
        throw new ConflictException(msgFirstConfirming(state.number ?? ''));
      }
    }

    let emails: string[] = [];
    let recipients: Recipient[] = [];
    if (dto !== null && user !== null) {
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
    // The address exists before the email goes out. It answers 404 until step
    // B marks the proforma SENT, and a failed send leaves it for the next try.
    const wantsLink =
      ctx.guard !== null || dto === null || dto.includeLink !== false;
    const linkId = wantsLink
      ? await this.links.ensureWithin(
          tx,
          { companyId, userId: actor.userId },
          id,
          ctx.guard !== null
            ? true
            : dto === null
              ? undefined
              : dto.allowPayment,
        )
      : null;
    const allowPayment =
      linkId !== null && (await this.links.allowsPaymentWithin(tx, linkId));
    // A proforma that was sent already is only emailed again; nothing changes.
    if (!firstSend)
      return { lease: null, emails, recipients, linkId, allowPayment };

    const linesLocked =
      row.purpose === 'FIRST_PAYMENT' && row.quotationId !== null;
    let totals: ReturnType<typeof quotationTotals> | null = null;
    if (!linesLocked) {
      // Priced again at today's rate; the rate is frozen with the send.
      const rate = await this.settings.vatRate(companyId, tx);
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
    const frozen = await this.freeze(tx, actor, row);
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
    return { lease, emails, recipients, linkId, allowPayment };
  }

  /**
   * Step A: the content takes today's seller, client, bank block and date, and
   * the image rows point at the images used now (all share-locked so none can
   * be deleted before the send settles).
   */
  private async freeze(
    tx: Prisma.TransactionClient,
    actor: ProformaActor,
    row: FullRow,
  ): Promise<ProformaContent> {
    const companyId = actor.companyId;
    const look = await this.document.lookFor(tx, companyId, row.quotationId);
    const live = await this.document.liveDetails(tx, actor, row, look);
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
    link: string | null,
    payOnline: boolean,
  ): Promise<void> {
    const signature = await this.users.signatureOf(user.companyId, user.id);
    const message = proformaEmail(
      dto.subject,
      dto.message,
      link,
      payOnline,
      signature,
    );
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
    ctx: IssueContext,
    result: {
      key: string | null;
      htmlKey: string | null;
      lease: Date | null;
      byEmail: boolean;
      resend: boolean;
      recipients: Recipient[];
    },
  ): Promise<void> {
    const { actor, user, id } = ctx;
    const { row, deal } =
      user === null
        ? await lockProformaForSystem(tx, this.deals, actor.companyId, id)
        : await lockProformaById(tx, this.deals, user, id);
    if (ctx.guard !== null) await ctx.guard(tx);
    const now = new Date();
    if (user !== null) {
      await takeOverJob(tx, actor.companyId, { proformaId: id }, 'WRITE', now);
    }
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
          sentById: actor.userId,
          sentByEmail: result.byEmail,
          pdfStorageKey: result.key,
          htmlStorageKey: result.htmlKey,
          sendStartedAt: null,
        },
        select: { id: true },
      });
    }
    await this.audit.record(
      tx,
      { companyId: actor.companyId, id: actor.userId },
      [
        {
          action: 'proforma.sent',
          entityId: id,
          after: {
            byEmail: result.byEmail,
            contactIds: result.recipients.map((recipient) => recipient.id),
            resend: result.resend,
            total: row.total.toFixed(2),
            vatRate: row.vatRate.toFixed(2),
            automatic: user === null,
          },
        },
      ],
    );
    if (user === null) return;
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
  }

  /** After a failed send: clear the lease and settle the stored content. Never throws. */
  private async undoIssue(
    actor: ProformaActor,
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
              companyId: actor.companyId,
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
            actor.companyId,
            tx,
          );
          if (currentLogo === logoRow.brandImageId) return null;
          return this.branding.deleteIfUnusedWithin(
            tx,
            actor.companyId,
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

  private async closeCheckouts(
    companyId: string,
    row: Pick<FullRow, 'id' | 'dealId' | 'purpose'>,
  ): Promise<void> {
    if (row.purpose === 'FIRST_PAYMENT') {
      await this.payments.closeFirstPayment(companyId, row.dealId);
    } else {
      await this.payments.closeOpen(companyId, {
        kind: 'PROFORMA',
        id: row.id,
      });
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
