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
  AUTO_PERIOD_PROFORMA_BATCH,
  AUTO_PERIOD_PROFORMA_FIRST_RUN_MS,
  AUTO_PERIOD_PROFORMA_INTERVAL_MS,
  AUTO_PROFORMA_LEASE_MS,
  AUTO_PROFORMA_MAX_ATTEMPTS,
  DEFAULT_TX_OPTIONS,
  REMINDER_CLIENT_CONTACTS_MAX,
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
  Prisma,
  type AutoProformaReason,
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
import { dateOnly, toDate } from '../sales-documents/dates';
import { PeriodProformaFeed } from '../sales-documents/period-proforma-feed.registry';
import { readStoredFile } from '../sales-documents/stored-read';
import { SettingsService } from '../settings/settings.service';
import {
  STORAGE_PROVIDER,
  type StorageProvider,
} from '../storage/storage.types';
import { UsersService } from '../users/users.service';
import { LostLeaseError, assertPeriodLease } from './auto-proforma-lease';
import {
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
  billingCycleId: string;
  companyId: string;
  dealId: string;
  leaseId: string;
  attempts: number;
  proformaId: string | null;
};

type StepEnd = { ended: AutoProformaReason };

/** A step that decided the job is over. */
class Ended extends Error {
  constructor(readonly reason: AutoProformaReason) {
    super(`auto period proforma ended: ${reason}`);
  }
}

/** The made proforma does not match the period: the transaction is rolled back. */
class AmountDiffers extends Error {
  constructor() {
    super('The proforma does not match the period');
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
 * The automatic later-period proforma (plan 23, 5.8): the same steps, lease
 * and email rules as `AutoProformaService` (plan 20, 5.8), keyed by the
 * period instead of the quotation. A plain timer, first run after 25 s, then
 * every 60 s, one run at a time, never in tests. Each run adds the periods
 * whose window opened, claims a few with `FOR UPDATE SKIP LOCKED` and a
 * lease, and works on them: make the draft, issue it, email the billing
 * contacts at most once. Safe on two servers; every write of a worker needs
 * its own lease still on the row. Nothing is emailed unless mail is set up.
 * Logs carry ids and reason codes only.
 */
@Injectable()
export class AutoPeriodProformaService
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(AutoPeriodProformaService.name);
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
    private readonly feed: PeriodProformaFeed,
    @Inject(STORAGE_PROVIDER) private readonly storage: StorageProvider,
  ) {}

  onModuleInit(): void {
    if (isTestRun()) return;
    this.first = setTimeout(() => {
      this.first = null;
      void this.tick();
      this.every = setInterval(() => {
        void this.tick();
      }, AUTO_PERIOD_PROFORMA_INTERVAL_MS);
      this.every.unref();
    }, AUTO_PERIOD_PROFORMA_FIRST_RUN_MS);
    this.first.unref();
  }

  onModuleDestroy(): void {
    if (this.first !== null) clearTimeout(this.first);
    if (this.every !== null) clearInterval(this.every);
    this.first = null;
    this.every = null;
  }

  /**
   * The timer's work, and the hook for a test app where timers are off: adds
   * the periods whose window opened, then works on the rows that are due, up
   * to the batch. One run at a time; never throws. Returns how many rows it
   * worked on.
   */
  async tick(now: Date = new Date()): Promise<number> {
    if (this.running) return 0;
    this.running = true;
    let worked = 0;
    try {
      await this.seed(now);
      const claims = await this.claim(now);
      for (const claim of claims) {
        worked += 1;
        await this.runClaim(claim);
      }
    } catch (error) {
      this.logger.error(
        `[auto-period-proforma:tick] ${describeSafeError(error)}`,
      );
    } finally {
      this.running = false;
    }
    return worked;
  }

  /** One insert per period that has no row yet; a second run adds nothing. */
  private async seed(now: Date): Promise<void> {
    const found = await this.feed.candidates(
      now,
      AUTO_PERIOD_PROFORMA_BATCH * 4,
    );
    if (found.length === 0) return;
    await this.prisma.autoPeriodProforma.createMany({
      data: found.map((entry) => ({
        billingCycleId: entry.billingCycleId,
        companyId: entry.companyId,
        dealId: entry.dealId,
        runAfter: now,
      })),
      skipDuplicates: true,
    });
  }

  // --- claim -------------------------------------------------------------------------

  /** One short transaction: lease the rows nobody holds. Waits for nothing. */
  private async claim(now: Date): Promise<Claim[]> {
    return this.prisma.$transaction(async (tx) => {
      const due = await tx.$queryRaw<{ billingCycleId: string }[]>`
        SELECT "billingCycleId"::text AS "billingCycleId" FROM "AutoPeriodProforma"
        WHERE "status" = 'PENDING'
          AND ("leaseId" IS NULL OR "leasedUntil" <= ${now}::timestamptz)
          AND "runAfter" <= ${now}::timestamptz
        ORDER BY "runAfter" LIMIT ${AUTO_PERIOD_PROFORMA_BATCH}::int
        FOR UPDATE SKIP LOCKED`;
      const claims: Claim[] = [];
      for (const { billingCycleId } of due) {
        const row = await tx.autoPeriodProforma.findUnique({
          where: { billingCycleId },
          select: {
            companyId: true,
            dealId: true,
            attempts: true,
            proformaId: true,
          },
        });
        if (row === null) continue;
        const leaseId = randomUUID();
        await tx.autoPeriodProforma.update({
          where: { billingCycleId },
          data: {
            leaseId,
            leasedUntil: new Date(now.getTime() + AUTO_PROFORMA_LEASE_MS),
            attempts: row.attempts + 1,
          },
          select: { billingCycleId: true },
        });
        claims.push({
          billingCycleId,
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
            assertPeriodLease(tx, claim.billingCycleId, claim.leaseId),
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
          `[auto-period-proforma:run] period=${claim.billingCycleId} lost the lease`,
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
    const facts = await this.feed.facts(claim.companyId, claim.billingCycleId);
    if (
      facts === null ||
      facts.status !== 'UNPAID' ||
      facts.paidAmount !== '0.00'
    ) {
      return 'ALREADY_PAID';
    }
    const draft = await this.prisma.proformaInvoice.findFirst({
      where: { id: proformaId, companyId: claim.companyId },
      select: { status: true },
    });
    if (draft === null || draft.status === 'CANCELLED') return 'STAFF';
    return 'MAKE_FAILED';
  }

  /** Which words fit a job whose tries ran out before this claim. */
  private async overUsedReason(claim: Claim): Promise<AutoProformaReason> {
    const row = await this.prisma.autoPeriodProforma.findUnique({
      where: { billingCycleId: claim.billingCycleId },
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
   * Step 1. Under the locks of plan 22, 5.9 (deal, proforma rows, the job
   * row, then the period): the refusals in their order, then the draft, with
   * `proformaId` set in the same transaction. A draft that does not join the
   * period rolls everything back and ends the job as `AMOUNT_DIFFERS`.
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
        await assertPeriodLease(tx, claim.billingCycleId, claim.leaseId);
        if (deal === null || deal.archived || deal.stageType === 'LOST') {
          return { ended: 'DEAL_CLOSED' as const };
        }
        const facts = await this.feed.facts(
          claim.companyId,
          claim.billingCycleId,
          tx,
        );
        if (
          facts === null ||
          facts.engagementStatus !== 'ACTIVE' ||
          facts.periodEnd === null
        ) {
          return { ended: 'DEAL_CLOSED' as const };
        }
        if (facts.status !== 'UNPAID' || facts.paidAmount !== '0.00') {
          return { ended: 'ALREADY_PAID' as const };
        }
        // Staff made one first (for this period, joined or not): nothing for the job to do.
        const live = await tx.proformaInvoice.findFirst({
          where: {
            companyId: claim.companyId,
            dealId: claim.dealId,
            status: { in: ['DRAFT', 'SENT'] },
            OR: [
              { billingCycleId: claim.billingCycleId },
              {
                purpose: 'LATER_PERIOD',
                periodStart: toDate(facts.periodStart),
              },
            ],
          },
          select: { id: true },
        });
        if (live !== null) return { ended: 'STAFF' as const };
        if (new Prisma.Decimal(facts.amount).lte(0))
          return { ended: 'ZERO_TOTAL' as const };
        const source = await this.quotationSource.forDeal(
          tx,
          claim.companyId,
          claim.dealId,
        );
        if (source.kind !== 'ACCEPTED' || source.id !== facts.quotationId) {
          return { ended: 'STAFF' as const };
        }
        const id = await this.maker.makeWithin(tx, actor, {
          dealId: claim.dealId,
          deal,
          source,
          purpose: 'LATER_PERIOD',
          period: { start: facts.periodStart, end: facts.periodEnd },
          attentionName: source.attentionName,
          dueOn: facts.dueDate,
        });
        const made = await tx.proformaInvoice.findFirst({
          where: { id, companyId: claim.companyId },
          select: { billingCycleId: true },
        });
        // The maker joins a proforma only when its currency and total equal the period's.
        if (made?.billingCycleId !== claim.billingCycleId) {
          throw new AmountDiffers();
        }
        await tx.autoPeriodProforma.update({
          where: { billingCycleId: claim.billingCycleId },
          data: { proformaId: id, attempts: 1 },
          select: { billingCycleId: true },
        });
        return { id };
      });
    } catch (error) {
      if (error instanceof ProformaNumberingError) {
        return { ended: 'NUMBERING' };
      }
      if (error instanceof AmountDiffers) return { ended: 'AMOUNT_DIFFERS' };
      throw error;
    }
  }

  /** The step is done: tries go back to one, the current one. False when the lease was lost. */
  private async stepDone(claim: Claim): Promise<boolean> {
    const done = await this.prisma.autoPeriodProforma.updateMany({
      where: {
        billingCycleId: claim.billingCycleId,
        leaseId: claim.leaseId,
        status: 'PENDING',
      },
      data: { attempts: 1 },
    });
    return done.count === 1;
  }

  /** Step 3: the email, sent at most once. */
  private async mailStep(claim: Claim, proformaId: string): Promise<void> {
    const state = await this.prisma.autoPeriodProforma.findUnique({
      where: { billingCycleId: claim.billingCycleId },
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
      await assertPeriodLease(tx, claim.billingCycleId, claim.leaseId);
      if (deal === null || deal.archived || deal.stageType === 'LOST') {
        return 'DEAL_CLOSED' as const;
      }
      const proforma = await tx.proformaInvoice.findFirst({
        where: { id: proformaId, companyId: claim.companyId },
        select: { status: true },
      });
      if (proforma?.status !== 'SENT') return 'STAFF' as const;
      const facts = await this.feed.facts(
        claim.companyId,
        claim.billingCycleId,
        tx,
      );
      if (
        facts === null ||
        facts.status !== 'UNPAID' ||
        facts.paidAmount !== '0.00'
      ) {
        return 'PAID_BEFORE_EMAIL' as const;
      }
      const card = await this.payments.groupFacts(
        tx,
        claim.companyId,
        { kind: 'PROFORMA', id: proformaId },
        { dealId: claim.dealId, firstPayment: false },
      );
      if (card.paid || card.processing) return 'PAID_BEFORE_EMAIL' as const;
      if (!this.mail.isConfigured()) return 'MAIL_OFF' as const;
      if (prepared.recipients.length === 0) return 'NO_RECIPIENT' as const;
      await tx.autoPeriodProforma.update({
        where: { billingCycleId: claim.billingCycleId },
        data: {
          emailStartedAt: new Date(),
          leasedUntil: new Date(Date.now() + AUTO_PROFORMA_LEASE_MS),
        },
        select: { billingCycleId: true },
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
        `[auto-period-proforma:mail] period=${claim.billingCycleId} ${describeMailError(error)}`,
      );
      const outcome = mailOutcome(error);
      if (outcome === 'REFUSED') throw new Ended('MAIL_FAILED');
      if (outcome === 'UNKNOWN') throw new Ended('MAIL_UNKNOWN');
      // Nothing was handed over: clear the mark so the next try may send.
      await this.prisma.autoPeriodProforma.updateMany({
        where: {
          billingCycleId: claim.billingCycleId,
          leaseId: claim.leaseId,
        },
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
        `[auto-period-proforma:mail] period=${claim.billingCycleId} sent but not recorded: ${describeSafeError(error)}`,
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
        `[auto-period-proforma:mail] stored pdf unreadable proforma=${proformaId}: ${describeStorageError(error)}`,
      );
      throw error;
    }
    // Billing contacts with an address (at most 10), else the primary contact.
    const ids = await this.contacts.reminderContactIds(
      claim.companyId,
      deal.accountId,
      REMINDER_CLIENT_CONTACTS_MAX,
    );
    const recipients = await this.contacts.emailsFor(
      claim.companyId,
      deal.accountId,
      ids,
    );
    const [setting, profile, owner] = await Promise.all([
      this.settings.proformaSettings(claim.companyId),
      this.settings.companyProfile(claim.companyId),
      this.users.recipientFor(claim.companyId, deal.ownerId),
    ]);
    const sender = chooseSender(null, owner, {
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
    await assertPeriodLease(tx, claim.billingCycleId, claim.leaseId);
    await tx.autoPeriodProforma.update({
      where: { billingCycleId: claim.billingCycleId },
      data: {
        status: 'DONE',
        reason: null,
        emailedAt: new Date(),
        leaseId: null,
        leasedUntil: null,
      },
      select: { billingCycleId: true },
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
      `[auto-period-proforma:${step.toLowerCase()}] period=${claim.billingCycleId} attempt=${claim.attempts} ${describeSafeError(error)}`,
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
      await this.prisma.autoPeriodProforma.updateMany({
        where: {
          billingCycleId: claim.billingCycleId,
          leaseId: claim.leaseId,
          status: 'PENDING',
        },
        data: { runAfter: next, leaseId: null, leasedUntil: null },
      });
    } catch (inner) {
      this.logger.error(
        `[auto-period-proforma:retry] period=${claim.billingCycleId} ${describeSafeError(inner)}`,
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
        `[auto-period-proforma:end] period=${claim.billingCycleId} reason=${reason}`,
      );
    } catch (error) {
      if (error instanceof LostLeaseError) return;
      this.logger.error(
        `[auto-period-proforma:end] period=${claim.billingCycleId} reason=${reason} ${describeSafeError(error)}`,
      );
    }
  }

  /** Sets the reason and, when a person is needed, the bell, in one transaction. */
  private async endWithin(
    tx: Prisma.TransactionClient,
    claim: Claim,
    reason: AutoProformaReason,
  ): Promise<void> {
    await assertPeriodLease(tx, claim.billingCycleId, claim.leaseId);
    const row = await tx.autoPeriodProforma.findUnique({
      where: { billingCycleId: claim.billingCycleId },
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
    await tx.autoPeriodProforma.update({
      where: { billingCycleId: claim.billingCycleId },
      data: {
        status: endStatusOf(reason),
        reason,
        leaseId: null,
        leasedUntil: null,
      },
      select: { billingCycleId: true },
    });
    const info = reasonInfo(reason, { hasDraft: draft?.status === 'DRAFT' });
    if (info.bell && info.words !== null) {
      await this.bell(tx, claim, info.words, proformaId);
    }
  }

  /**
   * The bell, for the deal owner when they are active, may see proformas, and
   * have themselves in scope. Deduplicated per period.
   */
  private async bell(
    tx: Prisma.TransactionClient,
    claim: Claim,
    words: string,
    proformaId: string | null,
  ): Promise<void> {
    const deal = await tx.deal.findFirst({
      where: { id: claim.dealId, companyId: claim.companyId },
      select: { ownerId: true },
    });
    if (deal === null) return;
    const person = await this.users.recipientFor(
      claim.companyId,
      deal.ownerId,
      tx,
    );
    if (
      person === null ||
      !person.isActive ||
      !hasPermission(person.access, PROFORMAS, 'view') ||
      !isInScope(person.access, PROFORMAS, deal.ownerId)
    ) {
      return;
    }
    await this.notifications.create(
      {
        companyId: claim.companyId,
        userId: person.id,
        kind: 'PROFORMA_ATTENTION',
        title: 'A proforma for a billing period needs you',
        body: words,
        link:
          proformaId === null
            ? `/billing?cycle=${claim.billingCycleId}`
            : `/proformas/${proformaId}`,
        dedupeKey: `auto-period-proforma:${claim.billingCycleId}`,
      },
      tx,
    );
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
