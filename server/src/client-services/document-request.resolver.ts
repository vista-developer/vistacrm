import { Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { companyDay, zonedToInstant } from '../common/company-time';
import {
  DOCUMENT_REQUEST_OPEN_DAYS,
  REMINDER_CLIENT_CONTACTS_MAX,
  REMINDER_LAST_DAY,
} from '../common/constants';
import { describeSafeError } from '../common/errors/describe-error';
import { ContactsService } from '../contacts/contacts.service';
import type { Prisma, ReminderSubject } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { fireTimes } from '../reminders/reminder-plan';
import { ReminderRegistry } from '../reminders/reminder.registry';
import type {
  ChangedSubject,
  CheckResult,
  ClientCheckResult,
  ClientCheckedItem,
  ContactRecipient,
  DayRange,
  EventRef,
  PlanFacts,
  ReminderMessage,
  ReminderResolver,
  RoleKind,
} from '../reminders/reminder.types';
import { dateOnly } from '../sales-documents/dates';
import { DEFAULT_FOLLOW_UP_PLAN } from '../settings/follow-up-plan';
import { SettingsService } from '../settings/settings.service';
import { documentBlock, renderDocumentMessage } from './document-request-text';
import { periodLabel } from './service-cycle-rules';

const MINUTE_MS = 60_000;
const DAY_MS = 86_400_000;
/** How long the days off of a company are remembered between checks. */
const DAYS_OFF_TTL_MS = MINUTE_MS;

export const MSG_DOCUMENT_DAYS = `Choose 1 to ${REMINDER_LAST_DAY} days after asking`;

/** An open request on work that is still waiting for documents. */
const OPEN_WHERE = {
  closedAt: null,
  serviceCycle: { status: 'WAITING_DOCUMENTS' },
} satisfies Prisma.DocumentRequestWhereInput;

const CHECK_SELECT = {
  id: true,
  companyId: true,
  accountId: true,
  message: true,
  sendBy: true,
  requestedAt: true,
  emailStartedAt: true,
  emailedAt: true,
  closedAt: true,
  company: { select: { timezone: true } },
  account: { select: { status: true, archivedAt: true } },
  serviceCycle: {
    select: {
      status: true,
      periodStart: true,
      periodEnd: true,
      service: { select: { name: true } },
      assignee: { select: { id: true, email: true, isActive: true } },
      clientService: { select: { status: true } },
    },
  },
} satisfies Prisma.DocumentRequestSelect;

type CheckRow = Prisma.DocumentRequestGetPayload<{
  select: typeof CHECK_SELECT;
}>;

/**
 * The client-only subject `DOCUMENT_REQUEST` (plan 25, 5.10 and 5.11): the
 * follow-up emails to a client's documents contacts while a piece of work is
 * still waiting for documents. It has no staff reminders. The one reader of
 * document requests for reminders.
 */
@Injectable()
export class DocumentRequestResolver implements ReminderResolver, OnModuleInit {
  readonly subject: ReminderSubject = 'DOCUMENT_REQUEST';
  readonly recipientRoles = [] as const;
  readonly hasOwnTime = false;
  /** The facts' staff days (unused): 1 to 30. */
  readonly minOffsetDays = 1;
  readonly timings = ['DAYS_AT_TIME', 'DAILY'] as const;
  /** One email per contact per moment, for every open request of that client. */
  readonly groupFamily = 'DOCUMENT_REQUEST';
  readonly clientRole = 'CLIENT_DOCUMENT_CONTACTS' as const;
  private readonly logger = new Logger(DocumentRequestResolver.name);

  private readonly daysOffCache = new Map<
    string,
    { daysOff: readonly number[]; at: number }
  >();

  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly contacts: ContactsService,
    private readonly registry: ReminderRegistry,
  ) {}

  onModuleInit(): void {
    this.registry.register(this);
  }

  /** Days after asking, 1 to 30, for the client's schedule only. */
  dayRange(kind: RoleKind): DayRange | null {
    switch (kind) {
      case 'CLIENT':
        return { min: 1, max: REMINDER_LAST_DAY };
      case 'STAFF':
        return null;
      default: {
        const unreachable: never = kind;
        return unreachable;
      }
    }
  }

  dayMessage(): string {
    return MSG_DOCUMENT_DAYS;
  }

  // --- the change feed -----------------------------------------------------

  async changedSince(
    since: Date,
    after: string | null,
    limit: number,
  ): Promise<ChangedSubject[]> {
    const changed = { gte: since };
    const rows = await this.prisma.documentRequest.findMany({
      where: {
        ...(after === null ? {} : { id: { gt: after } }),
        OR: [
          { updatedAt: changed },
          { serviceCycle: { updatedAt: changed } },
          { serviceCycle: { clientService: { updatedAt: changed } } },
          { account: { contacts: { some: { updatedAt: changed } } } },
        ],
      },
      orderBy: { id: 'asc' },
      take: limit,
      select: {
        id: true,
        updatedAt: true,
        serviceCycle: {
          select: {
            updatedAt: true,
            clientService: { select: { updatedAt: true } },
          },
        },
        account: {
          select: {
            contacts: {
              where: { updatedAt: changed },
              orderBy: { updatedAt: 'desc' },
              take: 1,
              select: { updatedAt: true },
            },
          },
        },
      },
    });
    return rows.map((row) => {
      const moments = [
        row.updatedAt,
        row.serviceCycle.updatedAt,
        row.serviceCycle.clientService.updatedAt,
        ...row.account.contacts.map((contact) => contact.updatedAt),
      ];
      return {
        id: row.id,
        changedAt: moments.reduce((a, b) =>
          a.getTime() >= b.getTime() ? a : b,
        ),
      };
    });
  }

  async openIds(
    companyId: string,
    after: string | null,
    limit: number,
  ): Promise<string[]> {
    const rows = await this.prisma.documentRequest.findMany({
      where: {
        companyId,
        ...OPEN_WHERE,
        requestedAt: {
          gte: new Date(Date.now() - DOCUMENT_REQUEST_OPEN_DAYS * DAY_MS),
        },
        ...(after === null ? {} : { id: { gt: after } }),
      },
      orderBy: { id: 'asc' },
      take: limit,
      select: { id: true },
    });
    return rows.map((row) => row.id);
  }

  async planFacts(id: string): Promise<PlanFacts | null> {
    const row = await this.prisma.documentRequest.findFirst({
      where: {
        id,
        ...OPEN_WHERE,
        account: { status: 'ACTIVE', archivedAt: null },
        serviceCycle: {
          status: 'WAITING_DOCUMENTS',
          clientService: { status: 'ACTIVE' },
        },
      },
      select: CHECK_SELECT,
    });
    if (row === null) return null;
    const timeZone = row.company.timezone;
    const dueAt = zonedToInstant(
      companyDay(row.requestedAt, timeZone),
      '00:00',
      timeZone,
    );
    if (dueAt === null) return null;
    const contactIds = await this.contacts.documentContactIds(
      row.companyId,
      row.accountId,
      REMINDER_CLIENT_CONTACTS_MAX,
    );
    return {
      companyId: row.companyId,
      timeZone,
      dueAt,
      hasTime: false,
      recipients: { CLIENT_DOCUMENT_CONTACTS: contactIds },
    };
  }

  // --- send-time checks ----------------------------------------------------

  /** This subject has no staff reminders. */
  check(): Promise<CheckResult> {
    return Promise.resolve({ ok: false, reason: 'STALE' });
  }

  render(): ReminderMessage {
    return { title: '', lines: [], link: '', more: 0 };
  }

  /** Plan 25, 5.11, first "no" wins. */
  async checkContact(
    event: EventRef,
    contact: ContactRecipient | null,
    now: Date,
  ): Promise<ClientCheckResult> {
    const row = await this.prisma.documentRequest.findFirst({
      where: { id: event.subjectId, companyId: event.companyId },
      select: CHECK_SELECT,
    });
    // 1. The request, the work, the service or the client no longer qualify.
    if (
      row === null ||
      row.closedAt !== null ||
      row.serviceCycle.status !== 'WAITING_DOCUMENTS' ||
      row.serviceCycle.clientService.status !== 'ACTIVE' ||
      row.account.status !== 'ACTIVE'
    ) {
      return { ok: false, reason: 'SUBJECT_CLOSED' };
    }
    if (row.account.archivedAt !== null) {
      return { ok: false, reason: 'RECORD_ARCHIVED' };
    }
    const timeZone = row.company.timezone;
    // 2. This moment must still be on the plan made from the request, the rule and the days off.
    const dueAt = zonedToInstant(
      companyDay(row.requestedAt, timeZone),
      '00:00',
      timeZone,
    );
    if (dueAt === null) return { ok: false, reason: 'STALE' };
    const expected = fireTimes(
      event.rule,
      { dueAt, hasTime: false, timeZone },
      await this.daysOffOf(row.companyId, now),
      this.dayRange('CLIENT'),
      'CLIENT',
    );
    if (!expected.some((at) => at.getTime() === event.fireAt.getTime())) {
      return { ok: false, reason: 'STALE' };
    }
    // 3. The contact must still be one of the people asked.
    if (
      contact === null ||
      contact.accountId !== row.accountId ||
      contact.archived ||
      contact.email === null ||
      !(
        await this.contacts.documentContactIds(
          row.companyId,
          row.accountId,
          REMINDER_CLIENT_CONTACTS_MAX,
        )
      ).includes(contact.id)
    ) {
      return { ok: false, reason: 'STALE' };
    }
    // 4. The client is never told "we asked you" when the first email did not go out.
    if (row.emailedAt === null) {
      return { ok: false, reason: 'NO_DOCUMENT' };
    }
    // 4b. The first email (late, sent by hand) may have gone to this contact today:
    // one email per contact per piece of work per day, the first email included.
    const firstDay = row.emailStartedAt ?? row.emailedAt;
    if (companyDay(firstDay, timeZone) === companyDay(now, timeZone)) {
      return { ok: false, reason: 'ALREADY_TODAY' };
    }
    // 5 is the engine's one-a-day check between reminders. 6. Only on the day of the moment.
    if (companyDay(now, timeZone) !== companyDay(event.fireAt, timeZone)) {
      return { ok: false, reason: 'LATE' };
    }
    return { ok: true, item: await this.item(event, row) };
  }

  /**
   * Engine hook inside the `markSendStarted` transaction: locks the request row
   * FOR SHARE and says whether it is still open. Ask again, Stop and a move close
   * the request under the row's write lock, so one of the two always loses.
   */
  async stillOpen(
    tx: Prisma.TransactionClient,
    subjectId: string,
    companyId: string,
  ): Promise<boolean> {
    const rows = await tx.$queryRaw<{ id: string }[]>`
      SELECT "id" FROM "DocumentRequest"
      WHERE "id" = ${subjectId}::uuid AND "companyId" = ${companyId}::uuid AND "closedAt" IS NULL
      FOR SHARE`;
    return rows.length > 0;
  }

  renderForContact(
    items: ClientCheckedItem[],
  ): ReturnType<typeof renderDocumentMessage> {
    return renderDocumentMessage(items);
  }

  private async item(
    event: EventRef,
    row: CheckRow,
  ): Promise<ClientCheckedItem> {
    const timeZone = row.company.timezone;
    const profile = await this.settings.companyProfile(row.companyId);
    const assignee = row.serviceCycle.assignee;
    return {
      template: 'DOCUMENT_REQUEST',
      eventId: event.id,
      sortKey: row.requestedAt.getTime(),
      company: profile.legalName,
      companyEmail: profile.email,
      owner: assignee.isActive
        ? { id: assignee.id, email: assignee.email }
        : null,
      block: documentBlock({
        service: row.serviceCycle.service.name,
        period: periodLabel(
          dateOnly(row.serviceCycle.periodStart),
          row.serviceCycle.periodEnd === null
            ? null
            : dateOnly(row.serviceCycle.periodEnd),
        ),
        message: row.message,
        sendBy: row.sendBy === null ? null : dateOnly(row.sendBy),
        // The day the first email really went, else the day it was asked.
        askedOn: companyDay(row.emailedAt ?? row.requestedAt, timeZone),
      }),
    };
  }

  /** Days off of the company, remembered for a minute. Falls back to the default. */
  private async daysOffOf(
    companyId: string,
    now: Date,
  ): Promise<readonly number[]> {
    const cached = this.daysOffCache.get(companyId);
    if (cached !== undefined && now.getTime() - cached.at < DAYS_OFF_TTL_MS) {
      return cached.daysOff;
    }
    let daysOff: readonly number[];
    try {
      daysOff = (await this.settings.followUpPlan(companyId)).daysOff;
    } catch (error) {
      this.logger.warn(
        `[client-services:documentRequests] default days off company=${companyId}: ${describeSafeError(error)}`,
      );
      daysOff = DEFAULT_FOLLOW_UP_PLAN.daysOff;
    }
    this.daysOffCache.set(companyId, { daysOff, at: now.getTime() });
    return daysOff;
  }
}
