import { UsersService } from '../users/users.service';
import {
  ConflictException,
  ForbiddenException,
  HttpException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import { hasPermission } from '../common/authorization/has-permission';
import { addLocalDays, companyDay, startOfDay } from '../common/company-time';
import { REMINDER_CLIENT_CONTACTS_MAX } from '../common/constants';
import { hasCode } from '../common/db-helpers';
import {
  describeMailError,
  describeSafeError,
} from '../common/errors/describe-error';
import { fieldError } from '../common/errors/field-error';
import { FORBIDDEN_MESSAGE } from '../common/guards/permission.guard';
import type { AuthUser } from '../common/types/auth-user';
import { ContactsService } from '../contacts/contacts.service';
import { longDate } from '../document-html/format';
import { PermissionModule, type Prisma } from '../generated/prisma/client';
import { MailService } from '../mail/mail.service';
import { mailOutcome } from '../mail/mail-outcome';
import { documentRequestEmail } from '../mail/templates/document-request.template';
import { PrismaService } from '../prisma/prisma.service';
import { ReminderHistoryService } from '../reminders/reminder-history.service';
import { dateOnly, toDate } from '../sales-documents/dates';
import { SettingsService } from '../settings/settings.service';
import type { ServiceWorkDetail } from './client-services.types';
import type { AskForDocumentsDto } from './dto/ask-for-documents.dto';
import { closeOpenRequest } from './document-request-close';
import { firstEmailReplyTo } from './document-request-text';
import { isOpenStatus, periodLabel } from './service-cycle-rules';
import { ServiceCyclesService } from './service-cycles.service';
import { bump, MSG_BUSY, toHttpError } from './service-support';

const CS = PermissionModule.CLIENT_SERVICES;

export const MSG_REOPEN = 'Reopen this work before asking the client';
export const MSG_NOT_ACTIVE =
  "This service is paused or ended, so the client can't be asked from here";
export const MSG_NOBODY =
  'Nobody at this client can be asked. Mark a contact as Sends documents, or add an email to the main contact';
export const MSG_EMAILED_TODAY =
  'The client was already emailed about this work today. You can ask again tomorrow';
export const MSG_SEND_BY = 'Choose a date from today up to a year ahead';
export const MSG_JUST_ASKED = 'Someone just asked the client. Reload';
export const MSG_ALREADY_SENT = 'This request was already sent';
export const MSG_NO_OPEN = 'There is no open request';
export const MSG_MAIL_OFF =
  "Email is not set up, so the client can't be emailed";
const MSG_SAVE_FAILED = 'Failed to save the request';
const MSG_NOT_FOUND = 'Work not found';
/** `emailError` of a request nobody could be emailed for (no schema change: the column is free text). */
export const NO_CONTACTS_ERROR = 'NO_CONTACTS';

/** How many of the work's newest requests the "already emailed today" check looks at. */
const RECENT_REQUESTS = 20;
const SEND_BY_MAX_DAYS = 365;

type Db = Prisma.TransactionClient;

/** What the first email ended with; also what the log line says. */
export type FirstEmailOutcome =
  | 'SENT'
  | 'NO_CONTACTS'
  | 'MAIL_OFF'
  | 'BUSY'
  | 'NOT_SENT'
  | 'REFUSED'
  | 'MAIL_UNKNOWN'
  | 'ERROR';

/**
 * Ask the client for documents, send the first email again, and stop the
 * reminders (plan 25, 5.8 and 5.13). Work-only writes: they lock the work row
 * under `If-Match`, then touch the request. The email is sent after the commit,
 * at most once: `emailStartedAt` is committed before the mail server is spoken
 * to. No contact name, address or message text goes into a log or an audit row.
 */
@Injectable()
export class DocumentRequestsService {
  private readonly logger = new Logger(DocumentRequestsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly cycles: ServiceCyclesService,
    private readonly contacts: ContactsService,
    private readonly mail: MailService,
    private readonly settings: SettingsService,
    private readonly history: ReminderHistoryService,
    private readonly users: UsersService,
  ) {}

  async ask(
    user: AuthUser,
    id: string,
    dto: AskForDocumentsDto,
    ifMatch: string | undefined,
  ): Promise<ServiceWorkDetail> {
    const version = this.cycles.requireVersion(ifMatch);
    if (!hasPermission(user, CS, 'edit')) {
      throw new ForbiddenException(FORBIDDEN_MESSAGE);
    }
    const timeZone = user.company.timezone;
    const today = companyDay(new Date(), timeZone);
    const sendBy = dto.sendBy ?? null;
    if (
      sendBy !== null &&
      (sendBy < today || sendBy > addLocalDays(today, SEND_BY_MAX_DAYS))
    ) {
      throw fieldError('sendBy', MSG_SEND_BY);
    }
    let requestId: string;
    try {
      // Read before the work row is locked, so nothing waits on another connection while it is held.
      // The lock below still refuses work out of the reader's scope (404).
      const known = await this.prisma.serviceCycle.findFirst({
        where: { id, companyId: user.companyId },
        select: { accountId: true },
      });
      if (known === null) throw new NotFoundException(MSG_NOT_FOUND);
      const recipients = await this.contacts.documentContactIds(
        user.companyId,
        known.accountId,
        REMINDER_CLIENT_CONTACTS_MAX,
      );
      requestId = await this.cycles.write(async (tx) => {
        const row = await this.cycles.lockWork(tx, user, id, version);
        if (!isOpenStatus(row.status)) throw new ConflictException(MSG_REOPEN);
        if (
          row.clientService.status !== 'ACTIVE' ||
          row.account.status !== 'ACTIVE' ||
          row.account.archivedAt !== null
        ) {
          throw new ConflictException(MSG_NOT_ACTIVE);
        }
        if (recipients.length === 0) throw new ConflictException(MSG_NOBODY);
        // The open request is closed first: its row lock orders this ask against a
        // reminder that is about to be sent (the reminder re-checks under FOR SHARE).
        const replaced =
          (await closeOpenRequest(tx, {
            companyId: user.companyId,
            workId: id,
            userId: user.id,
            reason: 'REPLACED',
          })) !== null;
        if (await this.emailedToday(tx, user.companyId, id, timeZone)) {
          throw new ConflictException(MSG_EMAILED_TODAY);
        }
        const created = await tx.documentRequest.create({
          data: {
            companyId: user.companyId,
            serviceCycleId: id,
            accountId: row.accountId,
            message: dto.message,
            sendBy: sendBy === null ? null : toDate(sendBy),
            requestedById: user.id,
            contactCount: recipients.length,
          },
          select: { id: true },
        });
        const moves = row.status !== 'WAITING_DOCUMENTS';
        await tx.serviceCycle.updateMany({
          where: { id, companyId: user.companyId },
          data: {
            ...(moves
              ? { status: 'WAITING_DOCUMENTS', statusChangedAt: new Date() }
              : {}),
            updatedAt: bump(row.updatedAt),
          },
        });
        await this.audit.record(tx, user, [
          ...(moves
            ? [
                {
                  action: 'servicecycle.status_changed' as const,
                  entityId: id,
                  before: { status: row.status },
                  after: { status: 'WAITING_DOCUMENTS' },
                },
              ]
            : []),
          {
            action: 'servicecycle.documents_requested' as const,
            entityId: id,
            after: {
              requestId: created.id,
              sendBy,
              contacts: recipients.length,
              replaced,
            },
          },
        ]);
        return created.id;
      });
    } catch (error) {
      throw this.fail('ask', error);
    }
    this.logger.log(
      `[client-services:documents] ask actor=${user.id} work=${id} request=${requestId}`,
    );
    await this.sendFirst(user.companyId, requestId);
    return this.cycles.get(user, id);
  }

  /** Sends the first email again when it never went out and nobody has started it. */
  async sendAgain(
    user: AuthUser,
    id: string,
    ifMatch: string | undefined,
  ): Promise<ServiceWorkDetail> {
    const version = this.cycles.requireVersion(ifMatch);
    let requestId: string;
    try {
      requestId = await this.cycles.write(async (tx) => {
        const row = await this.cycles.lockWork(tx, user, id, version);
        const open = await tx.documentRequest.findFirst({
          where: {
            companyId: user.companyId,
            serviceCycleId: id,
            closedAt: null,
          },
          select: { id: true, emailStartedAt: true, emailedAt: true },
        });
        if (open === null) throw new ConflictException(MSG_NO_OPEN);
        if (
          row.status !== 'WAITING_DOCUMENTS' ||
          row.clientService.status !== 'ACTIVE' ||
          row.account.status !== 'ACTIVE' ||
          row.account.archivedAt !== null
        ) {
          throw new ConflictException(MSG_NOT_ACTIVE);
        }
        if (open.emailStartedAt !== null || open.emailedAt !== null) {
          throw new ConflictException(MSG_ALREADY_SENT);
        }
        if (!this.mail.isConfigured()) {
          throw new ConflictException(MSG_MAIL_OFF);
        }
        if (
          await this.emailedToday(tx, user.companyId, id, user.company.timezone)
        ) {
          throw new ConflictException(MSG_EMAILED_TODAY);
        }
        return open.id;
      });
    } catch (error) {
      throw this.fail('sendAgain', error);
    }
    await this.sendFirst(user.companyId, requestId);
    return this.cycles.get(user, id);
  }

  /** Ends the reminders; the work stays in Waiting for documents. */
  async stop(
    user: AuthUser,
    id: string,
    ifMatch: string | undefined,
  ): Promise<ServiceWorkDetail> {
    const version = this.cycles.requireVersion(ifMatch);
    try {
      await this.cycles.write(async (tx) => {
        const row = await this.cycles.lockWork(tx, user, id, version);
        const closed = await closeOpenRequest(tx, {
          companyId: user.companyId,
          workId: id,
          userId: user.id,
          reason: 'STOPPED',
        });
        if (closed === null) throw new ConflictException(MSG_NO_OPEN);
        await tx.serviceCycle.updateMany({
          where: { id, companyId: user.companyId },
          data: { updatedAt: bump(row.updatedAt) },
        });
        await this.audit.record(tx, user, [
          {
            action: 'servicecycle.documents_stopped',
            entityId: id,
            after: { requestId: closed },
          },
        ]);
      });
    } catch (error) {
      throw this.fail('stop', error);
    }
    return this.cycles.get(user, id);
  }

  /**
   * The first email of a request (plan 25, 5.13). Never throws: the request is
   * saved whatever happens here, and the outcome is written on it.
   */
  async sendFirst(
    companyId: string,
    requestId: string,
  ): Promise<FirstEmailOutcome> {
    let outcome: FirstEmailOutcome = 'ERROR';
    let contacts = 0;
    try {
      const request = await this.prisma.documentRequest.findFirst({
        where: {
          id: requestId,
          companyId,
          closedAt: null,
          emailStartedAt: null,
          emailedAt: null,
          // Nothing goes to a client about work that moved on, a paused service or an inactive client.
          account: { status: 'ACTIVE', archivedAt: null },
          serviceCycle: {
            status: 'WAITING_DOCUMENTS',
            clientService: { status: 'ACTIVE' },
          },
        },
        select: {
          accountId: true,
          message: true,
          sendBy: true,
          requestedBy: {
            select: { id: true, name: true, email: true, isActive: true },
          },
          serviceCycle: {
            select: {
              periodStart: true,
              periodEnd: true,
              service: { select: { name: true } },
              assignee: { select: { email: true, isActive: true } },
            },
          },
        },
      });
      if (request === null) return 'BUSY';
      const ids = await this.contacts.documentContactIds(
        companyId,
        request.accountId,
        REMINDER_CLIENT_CONTACTS_MAX,
      );
      const recipients = await this.contacts.emailsFor(
        companyId,
        request.accountId,
        ids,
      );
      contacts = recipients.length;
      if (recipients.length === 0) {
        outcome = 'NO_CONTACTS';
        await this.record(companyId, requestId, {
          emailError: NO_CONTACTS_ERROR,
        });
        return outcome;
      }
      if (!this.mail.isConfigured()) {
        outcome = 'MAIL_OFF';
        await this.record(companyId, requestId, { emailError: 'MAIL_OFF' });
        return outcome;
      }
      const profile = await this.settings.companyProfile(companyId);
      const only = recipients.length === 1 ? recipients[0] : undefined;
      const email = documentRequestEmail({
        company: profile.legalName,
        requester: request.requestedBy.name,
        signature: await this.users.signatureOf(
          companyId,
          request.requestedBy.id,
        ),
        name: only === undefined ? null : only.name,
        block: {
          service: request.serviceCycle.service.name,
          period: periodLabel(
            dateOnly(request.serviceCycle.periodStart),
            request.serviceCycle.periodEnd === null
              ? null
              : dateOnly(request.serviceCycle.periodEnd),
          ),
          message: request.message,
          sendBy:
            request.sendBy === null ? null : longDate(dateOnly(request.sendBy)),
        },
      });
      const replyTo = firstEmailReplyTo({
        requester: request.requestedBy,
        assignee: request.serviceCycle.assignee,
        companyEmail: profile.email,
      });
      // Committed before the mail server is spoken to: an unknown outcome is never sent again.
      const started = await this.prisma.documentRequest.updateMany({
        where: {
          id: requestId,
          companyId,
          emailStartedAt: null,
          emailedAt: null,
          closedAt: null,
          // Checked again at the moment of claiming: a pause, an end or an archive does not close a request.
          account: { status: 'ACTIVE', archivedAt: null },
          serviceCycle: {
            status: 'WAITING_DOCUMENTS',
            clientService: { status: 'ACTIVE' },
          },
        },
        data: {
          emailStartedAt: new Date(),
          emailError: null,
          contactCount: recipients.length,
        },
      });
      if (started.count === 0) return 'BUSY';
      try {
        await this.mail.send({
          to: recipients.map((entry) => entry.email).join(', '),
          subject: email.subject,
          text: email.text,
          html: email.html,
          ...(replyTo === null ? {} : { replyTo }),
        });
      } catch (error) {
        this.logger.error(
          `[client-services:documents] request=${requestId} mail ${describeMailError(error)}`,
        );
        const result = mailOutcome(error);
        switch (result) {
          case 'NOT_SENT':
            outcome = 'NOT_SENT';
            // Nothing was handed over: the request may be sent again.
            await this.prisma.documentRequest.updateMany({
              where: { id: requestId, companyId, emailedAt: null },
              data: { emailStartedAt: null, emailError: 'NOT_SENT' },
            });
            break;
          case 'REFUSED':
            outcome = 'REFUSED';
            await this.record(companyId, requestId, { emailError: 'REFUSED' });
            break;
          case 'UNKNOWN':
            outcome = 'MAIL_UNKNOWN';
            await this.record(companyId, requestId, {
              emailError: 'MAIL_UNKNOWN',
            });
            break;
          default: {
            const unreachable: never = result;
            return unreachable;
          }
        }
        return outcome;
      }
      outcome = 'SENT';
      await this.record(companyId, requestId, {
        emailedAt: new Date(),
        emailError: null,
      });
      return outcome;
    } catch (error) {
      this.logger.error(
        `[client-services:documents] request=${requestId} ${describeSafeError(error)}`,
      );
      return outcome;
    } finally {
      this.logger.log(
        `[client-services:documents] request=${requestId} outcome=${outcome} contacts=${contacts}`,
      );
    }
  }

  // --- helpers -----------------------------------------------------------------

  /** Writes the outcome of the first email; a failed write is logged and never thrown. */
  private async record(
    companyId: string,
    requestId: string,
    data: Prisma.DocumentRequestUpdateManyMutationInput,
  ): Promise<void> {
    try {
      await this.prisma.documentRequest.updateMany({
        where: { id: requestId, companyId },
        data,
      });
    } catch (error) {
      this.logger.error(
        `[client-services:documents] request=${requestId} outcome not saved: ${describeSafeError(error)}`,
      );
    }
  }

  /**
   * "The client was already emailed about this work today": a first email or a
   * reminder of any request of this work, sent or started, on the company day
   * (plan 25, 4.4).
   */
  private async emailedToday(
    tx: Db,
    companyId: string,
    workId: string,
    timeZone: string,
  ): Promise<boolean> {
    const day = companyDay(new Date(), timeZone);
    const from = startOfDay(day, timeZone);
    const to = startOfDay(addLocalDays(day, 1), timeZone);
    const requests = await tx.documentRequest.findMany({
      where: { companyId, serviceCycleId: workId },
      orderBy: [{ requestedAt: 'desc' }, { id: 'asc' }],
      take: RECENT_REQUESTS,
      select: { id: true, emailStartedAt: true },
    });
    if (
      requests.some(
        (request) =>
          request.emailStartedAt !== null &&
          request.emailStartedAt >= from &&
          request.emailStartedAt < to,
      )
    ) {
      return true;
    }
    return this.history.clientEmailedBetween(
      companyId,
      requests.map((request) => request.id),
      from,
      to,
      tx,
    );
  }

  private fail(method: string, error: unknown): HttpException {
    if (hasCode(error, 'P2002')) {
      this.logger.warn(`[client-services:${method}] second open request`);
      return new ConflictException(MSG_JUST_ASKED);
    }
    return toHttpError(this.logger, method, error, MSG_SAVE_FAILED, MSG_BUSY);
  }
}
