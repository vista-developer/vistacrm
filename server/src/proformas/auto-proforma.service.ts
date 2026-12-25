import {
  ConflictException,
  Inject,
  Injectable,
  Logger,
  UnprocessableEntityException,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { AuditService } from '../audit/audit.service';
import { hasPermission } from '../common/authorization/has-permission';
import { isInScope } from '../common/authorization/owner-scope';
import {
  AUTO_PROFORMA_BATCH,
  AUTO_PROFORMA_FIRST_RUN_MS,
  AUTO_PROFORMA_INTERVAL_MS,
  AUTO_PROFORMA_KICK_GRACE_MS,
  AUTO_PROFORMA_LEASE_MS,
  AUTO_PROFORMA_MAX_ATTEMPTS,
  DEFAULT_TX_OPTIONS,
} from '../common/constants';
import { isDeadlock } from '../common/db-helpers';
import {
  describeMailError,
  describeSafeError,
  describeStorageError,
} from '../common/errors/describe-error';
import { ContactsService } from '../contacts/contacts.service';
import { DealsService } from '../deals/deals.service';
import { longDate } from '../document-html/format';
import {
  PermissionModule,
  type AutoProformaReason,
  type Prisma,
} from '../generated/prisma/client';
import { MailService } from '../mail/mail.service';
import {
  fillProformaPlaceholders,
  proformaEmail,
} from '../mail/templates/proforma.template';
import { NotificationsService } from '../notifications/notifications.service';
import { OnlinePaymentsService } from '../online-payments/online-payments.service';
import { PrismaService } from '../prisma/prisma.service';
import { QuotationSourceService } from '../quotations/quotation-source.service';
import { dateOnly } from '../sales-documents/dates';
import { readStoredFile } from '../sales-documents/stored-read';
import { SettingsService } from '../settings/settings.service';
import {
  STORAGE_PROVIDER,
  type StorageProvider,
} from '../storage/storage.types';
import { UsersService } from '../users/users.service';
import { LostLeaseError, assertLease } from './auto-proforma-lease';
import {
  chooseRecipients,
  chooseSender,
  endStatusOf,
  mailOutcome,
  nameFor,
  nextRunAfter,
  reasonInfo,
  type RecipientCandidate,
} from './auto-proforma-rules';
import { ProformaLinksService } from './online/proforma-links.service';
import type { ProformaActor } from './proforma-actor';
import { proformaFileName } from './proforma-document.service';
import { lockDealProformas } from './proforma-lock';
import {
  ProformaMakerService,
  ProformaNumberingError,
} from './proforma-maker.service';
import { periodWords, ProformaSendService } from './proforma-send.service';

const PROFORMAS = PermissionModule.PROFORMAS;

/** Tests and one-off scripts never start the timer. */
function isTestRun(): boolean {
  return (
    process.env.NODE_ENV === 'test' || process.env.JEST_WORKER_ID !== undefined
  );
}

/** One claimed job row. `attempts` counts the tries of the current step, this one included. */
type Claim = {
  quotationId: string;
  companyId: string;
  dealId: string;
  leaseId: string;
  attempts: number;
  proformaId: string | null;
};

/** The reasons a step can end the job with, as opposed to a proforma id. */
type StepEnd = { ended: AutoProformaReason };

/** A step that decided the job is over. */
class Ended extends Error {
  constructor(readonly reason: AutoProformaReason) {
    super(`auto proforma ended: ${reason}`);
  }
}

type Prepared = {
  pdf: Buffer;
  fileName: string;
  recipients: RecipientCandidate[];
  subject: string;
  text: string;
  html: string;
  replyTo: string | null;
  total: string;
  vatRate: string;
};

/**
 * The automatic first proforma (plan 20, 5.8). A plain timer in the pattern of
 * `OnlinePaymentReconcileService`: first run after 20 s, then every 60 s, one
 * run at a time, not in tests, and it asks the database for nothing more when
 * no PENDING row is due. `kick` runs one row at once after an acceptance. Safe
 * on two servers: a claim takes a lease with `FOR UPDATE SKIP LOCKED`, and
 * every later write of a worker needs its own lease still on the row. Logs
 * carry ids and reason codes only, never an address, a name or a URL.
 */
@Injectable()
export class AutoProformaService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(AutoProformaService.name);
  private first: NodeJS.Timeout | null = null;
  private every: NodeJS.Timeout | null = null;
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly deals: DealsService,
    private readonly audit: AuditService,
    private readonly payments: OnlinePaymentsService,
    private readonly maker: ProformaMakerService,
    private readonly sending: ProformaSendService,
    private readonly links: ProformaLinksService,
    private readonly contacts: ContactsService,
    private readonly mail: MailService,
    private readonly settings: SettingsService,
    private readonly users: UsersService,
    private readonly notifications: NotificationsService,
    private readonly quotationSource: QuotationSourceService,
    @Inject(STORAGE_PROVIDER) private readonly storage: StorageProvider,
  ) {}

  onModuleInit(): void {
    if (isTestRun()) return;
    this.first = setTimeout(() => {
      this.first = null;
      void this.tick();
      this.every = setInterval(() => {
        void this.tick();
      }, AUTO_PROFORMA_INTERVAL_MS);
      this.every.unref();
    }, AUTO_PROFORMA_FIRST_RUN_MS);
    this.first.unref();
  }

  onModuleDestroy(): void {
    if (this.first !== null) clearTimeout(this.first);
    if (this.every !== null) clearInterval(this.every);
    this.first = null;
    this.every = null;
  }

  /** In the accepting transaction: one insert, nothing else (plan 20, 5.8). */
  async requestWithin(
    tx: Pick<Prisma.TransactionClient, 'autoProforma'>,
    input: { companyId: string; dealId: string; quotationId: string },
  ): Promise<void> {
    await tx.autoProforma.createMany({
      data: [
        {
          quotationId: input.quotationId,
          companyId: input.companyId,
          dealId: input.dealId,
          runAfter: new Date(Date.now() + AUTO_PROFORMA_KICK_GRACE_MS),
        },
      ],
      skipDuplicates: true,
    });
  }

  /** After the commit; the caller does not wait for it. Never throws. */
  kick(quotationId: string): void {
    // On the next turn of the loop, so the caller's answer goes first.
    setImmediate(() => {
      void this.runOne(quotationId);
    });
  }

  /**
   * The timer's work, and the hook for a test app where timers are off: works
   * on every row that is due, up to the batch. One run at a time; never
   * throws. Returns how many rows it worked on.
   */
  async tick(now: Date = new Date()): Promise<number> {
    if (this.running) return 0;
    this.running = true;
    let worked = 0;
    try {
      const claims = await this.claim(now, null);
      for (const claim of claims) {
        worked += 1;
        await this.runClaim(claim);
      }
    } catch (error) {
      this.logger.error(`[auto-proforma:tick] ${describeSafeError(error)}`);
    } finally {
      this.running = false;
    }
    return worked;
  }

  /** The same work for one row at once, ignoring `runAfter`. Never throws. */
  async runOne(quotationId: string): Promise<void> {
    try {
      const claims = await this.claim(new Date(), quotationId);
      for (const claim of claims) await this.runClaim(claim);
    } catch (error) {
      this.logger.error(
        `[auto-proforma:run] quotation=${quotationId} ${describeSafeError(error)}`,
      );
    }
  }

  // --- claim -------------------------------------------------------------------------

  /** One short transaction: lease the rows nobody holds. Waits for nothing. */
  private async claim(now: Date, only: string | null): Promise<Claim[]> {
    return this.prisma.$transaction(async (tx) => {
      const due =
        only === null
          ? await tx.$queryRaw<{ quotationId: string }[]>`
              SELECT "quotationId"::text AS "quotationId" FROM "AutoProforma"
              WHERE "status" = 'PENDING'
                AND ("leaseId" IS NULL OR "leasedUntil" <= ${now})
                AND "runAfter" <= ${now}
              ORDER BY "runAfter" LIMIT ${AUTO_PROFORMA_BATCH}
              FOR UPDATE SKIP LOCKED`
          : await tx.$queryRaw<{ quotationId: string }[]>`
              SELECT "quotationId"::text AS "quotationId" FROM "AutoProforma"
              WHERE "quotationId" = ${only}::uuid AND "status" = 'PENDING'
                AND ("leaseId" IS NULL OR "leasedUntil" <= ${now})
              FOR UPDATE SKIP LOCKED`;
      const claims: Claim[] = [];
      for (const { quotationId } of due) {
        const row = await tx.autoProforma.findUnique({
          where: { quotationId },
          select: {
            companyId: true,
            dealId: true,
            attempts: true,
            proformaId: true,
          },
        });
        if (row === null) continue;
        const leaseId = randomUUID();
        await tx.autoProforma.update({
          where: { quotationId },
          data: {
            leaseId,
            leasedUntil: new Date(now.getTime() + AUTO_PROFORMA_LEASE_MS),
            attempts: row.attempts + 1,
          },
          select: { quotationId: true },
        });
        claims.push({
          quotationId,
          companyId: row.companyId,
          dealId: row.dealId,
          leaseId,
          attempts: row.attempts + 1,
          proformaId: row.proformaId,
        });
      }
      return claims;
    }, DEFAULT_TX_OPTIONS);
  }

  // --- the steps ---------------------------------------------------------------------

  private async runClaim(claim: Claim): Promise<void> {
    let step: 'MAKE' | 'MAIL' = claim.proformaId === null ? 'MAKE' : 'MAIL';
    try {
      // A job that keeps crashing cannot loop: the tries used up end it.
      if (claim.attempts > AUTO_PROFORMA_MAX_ATTEMPTS) {
        throw new Ended(await this.overUsedReason(claim));
      }
      const actor = await this.actorFor(claim);
      if (claim.proformaId === null) {
        step = 'MAKE';
        const made = await this.makeStep(claim, actor);
        if ('ended' in made) throw new Ended(made.ended);
        claim.proformaId = made.id;
        claim.attempts = 1;
      }
      const proformaId = claim.proformaId;
      const draft = await this.prisma.proformaInvoice.findFirst({
        where: { id: proformaId, companyId: claim.companyId },
        select: { status: true, total: true, currency: true },
      });
      // Staff deleted the draft or cancelled it: a person has taken over.
      if (draft === null || draft.status === 'CANCELLED') {
        throw new Ended('STAFF');
      }
      if (draft.status === 'DRAFT') {
        step = 'MAKE';
        if (
          (await this.settings.companyBank(claim.companyId)) === null &&
          !this.payments.canPay(draft.total, draft.currency)
        ) {
          throw new Ended('NO_WAY_TO_PAY');
        }
        try {
          await this.sending.issueAutomatically(actor, proformaId, (tx) =>
            assertLease(tx, claim.quotationId, claim.leaseId),
          );
        } catch (error) {
          // A refusal is not a failure to retry: read why and end the job with it.
          if (
            error instanceof ConflictException &&
            !(error instanceof LostLeaseError)
          ) {
            throw new Ended(await this.refusalReason(claim, proformaId));
          }
          throw error;
        }
        if (!(await this.stepDone(claim))) return;
        claim.attempts = 1;
      }
      step = 'MAIL';
      await this.mailStep(claim, proformaId);
    } catch (error) {
      if (error instanceof LostLeaseError) {
        this.logger.warn(
          `[auto-proforma:run] quotation=${claim.quotationId} lost the lease`,
        );
        return;
      }
      if (error instanceof Ended) {
        await this.endQuietly(claim, error.reason);
        return;
      }
      await this.failStep(claim, step, error);
    }
  }

  /** Why the send was refused (a 409): the deal closed, the money came, a person acted, or something else. */
  private async refusalReason(
    claim: Claim,
    proformaId: string,
  ): Promise<AutoProformaReason> {
    const deal = await this.prisma.deal.findFirst({
      where: { id: claim.dealId, companyId: claim.companyId },
      select: { archivedAt: true, stage: { select: { type: true } } },
    });
    if (
      deal === null ||
      deal.archivedAt !== null ||
      deal.stage.type === 'LOST'
    ) {
      return 'DEAL_CLOSED';
    }
    const money = await this.payments.firstPaymentState(
      this.prisma,
      claim.companyId,
      claim.dealId,
    );
    if (money.state !== 'NONE') return 'ALREADY_PAID';
    const draft = await this.prisma.proformaInvoice.findFirst({
      where: { id: proformaId, companyId: claim.companyId },
      select: { status: true },
    });
    if (draft === null || draft.status === 'CANCELLED') return 'STAFF';
    return 'MAKE_FAILED';
  }

  /** Which words fit a job whose tries ran out before this claim. */
  private async overUsedReason(claim: Claim): Promise<AutoProformaReason> {
    const row = await this.prisma.autoProforma.findUnique({
      where: { quotationId: claim.quotationId },
      select: { emailStartedAt: true },
    });
    if (row?.emailStartedAt != null) return 'MAIL_UNKNOWN';
    if (claim.proformaId === null) return 'MAKE_FAILED';
    const draft = await this.prisma.proformaInvoice.findFirst({
      where: { id: claim.proformaId, companyId: claim.companyId },
      select: { status: true },
    });
    return draft?.status === 'SENT' ? 'MAIL_FAILED' : 'MAKE_FAILED';
  }

  private async actorFor(claim: Claim): Promise<ProformaActor> {
    const company = await this.prisma.company.findUniqueOrThrow({
      where: { id: claim.companyId },
      select: { timezone: true },
    });
    return {
      companyId: claim.companyId,
      timezone: company.timezone,
      userId: null,
    };
  }

  /**
   * Step 1. Under the locks of 5.13 (deal, proforma rows, the job row): the
   * checks in their order, then the draft, with `proformaId` set in the same
   * transaction.
   */
  private async makeStep(
    claim: Claim,
    actor: ProformaActor,
  ): Promise<{ id: string } | StepEnd> {
    try {
      return await this.write(async (tx) => {
        const deal = await this.deals.lockForQuotationWrite(
          tx,
          claim.companyId,
          claim.dealId,
        );
        await lockDealProformas(tx, claim.companyId, claim.dealId);
        await assertLease(tx, claim.quotationId, claim.leaseId);
        if (deal === null || deal.archived || deal.stageType === 'LOST') {
          return { ended: 'DEAL_CLOSED' as const };
        }
        const source = await this.quotationSource.forDeal(
          tx,
          claim.companyId,
          claim.dealId,
        );
        if (source.kind !== 'ACCEPTED' || source.id !== claim.quotationId) {
          return { ended: 'STAFF' as const };
        }
        if (Number(source.total) <= 0) return { ended: 'ZERO_TOTAL' as const };
        const state = await this.payments.firstPaymentState(
          tx,
          claim.companyId,
          claim.dealId,
        );
        if (state.state !== 'NONE') return { ended: 'ALREADY_PAID' as const };
        const live = await tx.proformaInvoice.findFirst({
          where: {
            companyId: claim.companyId,
            dealId: claim.dealId,
            purpose: 'FIRST_PAYMENT',
            status: { in: ['DRAFT', 'SENT'] },
          },
          select: { status: true },
        });
        if (live !== null) {
          return {
            ended:
              live.status === 'SENT'
                ? ('ALREADY_SENT' as const)
                : ('ALREADY_DRAFT' as const),
          };
        }
        const id = await this.maker.makeWithin(tx, actor, {
          dealId: claim.dealId,
          deal,
          source,
          purpose: 'FIRST_PAYMENT',
          period: null,
          attentionName: source.attentionName,
        });
        await tx.autoProforma.update({
          where: { quotationId: claim.quotationId },
          data: { proformaId: id, attempts: 1 },
          select: { quotationId: true },
        });
        return { id };
      });
    } catch (error) {
      if (error instanceof ProformaNumberingError) {
        return { ended: 'NUMBERING' };
      }
      throw error;
    }
  }

  /** The step is done: tries go back to one, the current one. False when the lease was lost. */
  private async stepDone(claim: Claim): Promise<boolean> {
    const done = await this.prisma.autoProforma.updateMany({
      where: {
        quotationId: claim.quotationId,
        leaseId: claim.leaseId,
        status: 'PENDING',
      },
      data: { attempts: 1 },
    });
    return done.count === 1;
  }

  /** Step 3: the email, sent at most once. */
  private async mailStep(claim: Claim, proformaId: string): Promise<void> {
    const state = await this.prisma.autoProforma.findUnique({
      where: { quotationId: claim.quotationId },
      select: { emailStartedAt: true, emailedAt: true },
    });
    // It went out, but the record of it was lost: only the record is made now.
    if (state?.emailedAt != null) {
      await this.write((tx) => this.doneWithin(tx, claim, null));
      return;
    }
    // Started and never recorded: whether it arrived is not known. Never send twice.
    if (state?.emailStartedAt != null) throw new Ended('MAIL_UNKNOWN');

    const prepared = await this.prepareEmail(claim, proformaId);
    const proceed = await this.write(async (tx) => {
      const deal = await this.deals.lockForQuotationWrite(
        tx,
        claim.companyId,
        claim.dealId,
      );
      await lockDealProformas(tx, claim.companyId, claim.dealId);
      await assertLease(tx, claim.quotationId, claim.leaseId);
      if (deal === null || deal.archived || deal.stageType === 'LOST') {
        return 'DEAL_CLOSED' as const;
      }
      const proforma = await tx.proformaInvoice.findFirst({
        where: { id: proformaId, companyId: claim.companyId },
        select: { status: true },
      });
      if (proforma?.status !== 'SENT') return 'STAFF' as const;
      const money = await this.payments.firstPaymentState(
        tx,
        claim.companyId,
        claim.dealId,
      );
      if (money.state !== 'NONE') return 'PAID_BEFORE_EMAIL' as const;
      if (!this.mail.isConfigured()) return 'MAIL_OFF' as const;
      if (prepared.recipients.length === 0) return 'NO_RECIPIENT' as const;
      await tx.autoProforma.update({
        where: { quotationId: claim.quotationId },
        data: {
          emailStartedAt: new Date(),
          leasedUntil: new Date(Date.now() + AUTO_PROFORMA_LEASE_MS),
        },
        select: { quotationId: true },
      });
      return 'GO' as const;
    });
    if (proceed !== 'GO') throw new Ended(proceed);

    try {
      await this.mail.send({
        to: prepared.recipients.map((entry) => entry.email).join(', '),
        subject: prepared.subject,
        text: prepared.text,
        html: prepared.html,
        attachments: [
          {
            filename: prepared.fileName,
            content: prepared.pdf,
            contentType: 'application/pdf',
          },
        ],
        ...(prepared.replyTo === null ? {} : { replyTo: prepared.replyTo }),
      });
    } catch (error) {
      this.logger.error(
        `[auto-proforma:mail] quotation=${claim.quotationId} ${describeMailError(error)}`,
      );
      const outcome = mailOutcome(error);
      if (outcome === 'REFUSED') throw new Ended('MAIL_FAILED');
      if (outcome === 'UNKNOWN') throw new Ended('MAIL_UNKNOWN');
      // Nothing was handed over: clear the mark so the next try may send.
      await this.prisma.autoProforma.updateMany({
        where: { quotationId: claim.quotationId, leaseId: claim.leaseId },
        data: { emailStartedAt: null },
      });
      throw error;
    }
    try {
      await this.write((tx) =>
        this.doneWithin(tx, claim, {
          proformaId,
          contactIds: prepared.recipients.map((entry) => entry.id),
          total: prepared.total,
          vatRate: prepared.vatRate,
        }),
      );
    } catch (error) {
      // The email went out. Without `emailedAt` the next run asks a person, so say so.
      this.logger.error(
        `[auto-proforma:mail] quotation=${claim.quotationId} sent but not recorded: ${describeSafeError(error)}`,
      );
    }
  }

  /** The email: PDF, recipients, sender and text, all read before any transaction. */
  private async prepareEmail(
    claim: Claim,
    proformaId: string,
  ): Promise<Prepared> {
    const row = await this.prisma.proformaInvoice.findFirst({
      where: { id: proformaId, companyId: claim.companyId },
      select: {
        number: true,
        purpose: true,
        billingInterval: true,
        periodStart: true,
        periodEnd: true,
        dueOn: true,
        total: true,
        vatRate: true,
        currency: true,
        pdfStorageKey: true,
        links: {
          where: { revokedAt: null },
          take: 1,
          select: { id: true, allowPayment: true },
        },
      },
    });
    if (row === null || row.pdfStorageKey === null) {
      throw new Ended('MAKE_FAILED');
    }
    const deal = await this.prisma.deal.findFirst({
      where: { id: claim.dealId, companyId: claim.companyId },
      select: { ownerId: true, accountId: true, primaryContactId: true },
    });
    if (deal === null) throw new Ended('DEAL_CLOSED');
    let pdf: Buffer;
    try {
      pdf = await readStoredFile(this.storage, row.pdfStorageKey);
    } catch (error) {
      this.logger.error(
        `[auto-proforma:mail] stored pdf unreadable proforma=${proformaId}: ${describeStorageError(error)}`,
      );
      throw error;
    }
    const head = await this.quotationSource.head(
      this.prisma,
      claim.companyId,
      claim.quotationId,
    );
    const sentTo = await this.contacts.emailsFor(
      claim.companyId,
      deal.accountId,
      head?.sentToContactIds ?? [],
    );
    const primary =
      deal.primaryContactId === null
        ? null
        : ((
            await this.contacts.emailsFor(claim.companyId, deal.accountId, [
              deal.primaryContactId,
            ])
          )[0] ?? null);
    const recipients = chooseRecipients(sentTo, primary);
    const [setting, profile, quotationSender, owner] = await Promise.all([
      this.settings.proformaSettings(claim.companyId),
      this.settings.companyProfile(claim.companyId),
      head?.sentById == null
        ? Promise.resolve(null)
        : this.users.recipientFor(claim.companyId, head.sentById),
      this.users.recipientFor(claim.companyId, deal.ownerId),
    ]);
    const sender = chooseSender(quotationSender, owner, {
      name: profile.legalName,
      email: profile.email,
    });
    const values = {
      number: row.number,
      company: profile.legalName,
      name: nameFor(recipients, deal.primaryContactId),
      period: periodWords(row),
      dueDate: longDate(dateOnly(row.dueOn)),
      sender: sender.name,
    };
    const link = row.links[0];
    const message = proformaEmail(
      fillProformaPlaceholders(setting.emailSubject, values).replace(
        /[\r\n]+/g,
        ' ',
      ),
      fillProformaPlaceholders(setting.emailMessage, values),
      link === undefined ? null : this.links.urlOf(link.id),
      link?.allowPayment === true &&
        this.payments.canPay(row.total, row.currency),
      sender.signature,
    );
    return {
      pdf,
      fileName: proformaFileName(row.number),
      recipients,
      subject: message.subject,
      text: message.text,
      html: message.html,
      replyTo: sender.email,
      total: row.total.toFixed(2),
      vatRate: row.vatRate.toFixed(2),
    };
  }

  /** The email is recorded: `emailedAt`, the job is done, and the audit row says so. */
  private async doneWithin(
    tx: Prisma.TransactionClient,
    claim: Claim,
    sent: {
      proformaId: string;
      contactIds: string[];
      total: string;
      vatRate: string;
    } | null,
  ): Promise<void> {
    await assertLease(tx, claim.quotationId, claim.leaseId);
    await tx.autoProforma.update({
      where: { quotationId: claim.quotationId },
      data: {
        status: 'DONE',
        reason: null,
        emailedAt: new Date(),
        leaseId: null,
        leasedUntil: null,
      },
      select: { quotationId: true },
    });
    if (sent === null) return;
    await this.audit.record(tx, { companyId: claim.companyId, id: null }, [
      {
        action: 'proforma.sent',
        entityId: sent.proformaId,
        after: {
          byEmail: true,
          contactIds: sent.contactIds,
          resend: true,
          total: sent.total,
          vatRate: sent.vatRate,
          automatic: true,
        },
      },
    ]);
  }

  // --- failure and the end ------------------------------------------------------------

  /** A failure that may pass is tried again later; the fifth ends the job. */
  private async failStep(
    claim: Claim,
    step: 'MAKE' | 'MAIL',
    error: unknown,
  ): Promise<void> {
    this.logger.error(
      `[auto-proforma:${step.toLowerCase()}] quotation=${claim.quotationId} attempt=${claim.attempts} ${describeSafeError(error)}`,
    );
    // A PDF over the limit is never retried.
    if (step === 'MAKE' && error instanceof UnprocessableEntityException) {
      await this.endQuietly(claim, 'MAKE_FAILED');
      return;
    }
    const next = nextRunAfter(claim.attempts, new Date());
    if (next === null) {
      await this.endQuietly(
        claim,
        step === 'MAKE' ? 'MAKE_FAILED' : 'MAIL_FAILED',
      );
      return;
    }
    try {
      await this.prisma.autoProforma.updateMany({
        where: {
          quotationId: claim.quotationId,
          leaseId: claim.leaseId,
          status: 'PENDING',
        },
        data: { runAfter: next, leaseId: null, leasedUntil: null },
      });
    } catch (inner) {
      this.logger.error(
        `[auto-proforma:retry] quotation=${claim.quotationId} ${describeSafeError(inner)}`,
      );
    }
  }

  /** Never throws: an end that cannot be written is found again when the lease runs out. */
  private async endQuietly(
    claim: Claim,
    reason: AutoProformaReason,
  ): Promise<void> {
    try {
      await this.write((tx) => this.endWithin(tx, claim, reason));
      this.logger.log(
        `[auto-proforma:end] quotation=${claim.quotationId} reason=${reason}`,
      );
    } catch (error) {
      if (error instanceof LostLeaseError) return;
      this.logger.error(
        `[auto-proforma:end] quotation=${claim.quotationId} reason=${reason} ${describeSafeError(error)}`,
      );
    }
  }

  /** Sets the reason and, when a person is needed, the bell, in one transaction. */
  private async endWithin(
    tx: Prisma.TransactionClient,
    claim: Claim,
    reason: AutoProformaReason,
  ): Promise<void> {
    await assertLease(tx, claim.quotationId, claim.leaseId);
    const row = await tx.autoProforma.findUnique({
      where: { quotationId: claim.quotationId },
      select: { proformaId: true },
    });
    const proformaId = row?.proformaId ?? null;
    const draft =
      proformaId === null
        ? null
        : await tx.proformaInvoice.findFirst({
            where: { id: proformaId, companyId: claim.companyId },
            select: { status: true },
          });
    await tx.autoProforma.update({
      where: { quotationId: claim.quotationId },
      data: {
        status: endStatusOf(reason),
        reason,
        leaseId: null,
        leasedUntil: null,
      },
      select: { quotationId: true },
    });
    const info = reasonInfo(reason, { hasDraft: draft?.status === 'DRAFT' });
    if (info.bell && info.words !== null) {
      await this.bell(tx, claim, info.words, proformaId);
    }
  }

  /**
   * The bell, for the deal owner and the person who sent the quotation: each
   * active, allowed to see proformas, with the deal owner in their scope.
   */
  private async bell(
    tx: Prisma.TransactionClient,
    claim: Claim,
    words: string,
    proformaId: string | null,
  ): Promise<void> {
    const head = await this.quotationSource.head(
      tx,
      claim.companyId,
      claim.quotationId,
    );
    const deal = await tx.deal.findFirst({
      where: { id: claim.dealId, companyId: claim.companyId },
      select: { ownerId: true },
    });
    if (deal === null) return;
    const ids = [...new Set([deal.ownerId, head?.sentById ?? null])].filter(
      (id): id is string => id !== null,
    );
    for (const id of ids) {
      const person = await this.users.recipientFor(claim.companyId, id, tx);
      if (
        person === null ||
        !person.isActive ||
        !hasPermission(person.access, PROFORMAS, 'view') ||
        !isInScope(person.access, PROFORMAS, deal.ownerId)
      ) {
        continue;
      }
      await this.notifications.create(
        {
          companyId: claim.companyId,
          userId: person.id,
          kind: 'PROFORMA_ATTENTION',
          title: `Proforma for ${head?.number ?? 'a quotation'} needs you`,
          body: words,
          link:
            proformaId === null
              ? `/quotations/${claim.quotationId}`
              : `/proformas/${proformaId}`,
          dedupeKey: `auto-proforma:${claim.quotationId}`,
        },
        tx,
      );
    }
  }

  /** One transaction; once more after a deadlock. */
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
}
