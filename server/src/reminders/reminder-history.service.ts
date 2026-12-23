import { Injectable } from '@nestjs/common';
import { CLIENT_EMAIL_HISTORY_MAX } from '../common/constants';
import type {
  Prisma,
  ReminderEventStatus,
  ReminderSkipReason,
} from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';

/**
 * One event to a client contact, as the period sheet needs it (plan 23, 5.1):
 * no address and no name, only the contact count it stands for.
 */
export type ClientEventFact = {
  fireAt: Date;
  sentAt: Date | null;
  status: ReminderEventStatus;
  skipReason: ReminderSkipReason | null;
  /** The mail server was (or may have been) spoken to. */
  started: boolean;
  /** `MAIL_UNKNOWN` or a described error code; never an address. */
  lastError: string | null;
};

export type ClientEventHistory = {
  events: ClientEventFact[];
  /** A rule of the schedule is "every day": only the next planned email is listed. */
  daily: boolean;
};

/** A client event of a document request: the request it belongs to comes with it (plan 25, 5.9). */
export type DocumentEventFact = ClientEventFact & { documentRequestId: string };

export type DocumentEventHistory = {
  events: DocumentEventFact[];
  daily: boolean;
};

/**
 * Reads the client events of one billing period or of some document requests
 * for the sheets. The only reader of `ReminderEvent` outside the engine; the
 * caller has already proved the reader may see the record.
 */
@Injectable()
export class ReminderHistoryService {
  constructor(private readonly prisma: PrismaService) {}

  async forBillingCycle(
    companyId: string,
    cycleId: string,
  ): Promise<ClientEventHistory> {
    const rows = await this.prisma.reminderEvent.findMany({
      where: { companyId, billingCycleId: cycleId, contactId: { not: null } },
      orderBy: [{ fireAt: 'desc' }, { id: 'asc' }],
      // Daily mode can plan 31 days for each of 10 contacts.
      take: CLIENT_EMAIL_HISTORY_MAX * 40,
      select: {
        fireAt: true,
        sentAt: true,
        status: true,
        skipReason: true,
        sendStartedAt: true,
        lastError: true,
        rule: { select: { timing: true } },
      },
    });
    return {
      events: rows.map((row) => ({
        fireAt: row.fireAt,
        sentAt: row.sentAt,
        status: row.status,
        skipReason: row.skipReason,
        started: row.sendStartedAt !== null,
        lastError: row.lastError,
      })),
      daily: rows.some((row) => row.rule?.timing === 'DAILY'),
    };
  }

  /** The client events of some document requests (plan 25, 5.9), newest first. */
  async forDocumentRequests(
    companyId: string,
    requestIds: readonly string[],
  ): Promise<DocumentEventHistory> {
    if (requestIds.length === 0) return { events: [], daily: false };
    const rows = await this.prisma.reminderEvent.findMany({
      where: {
        companyId,
        documentRequestId: { in: [...requestIds] },
        contactId: { not: null },
      },
      orderBy: [{ fireAt: 'desc' }, { id: 'asc' }],
      take: CLIENT_EMAIL_HISTORY_MAX * 40,
      select: {
        documentRequestId: true,
        fireAt: true,
        sentAt: true,
        status: true,
        skipReason: true,
        sendStartedAt: true,
        lastError: true,
        rule: { select: { timing: true } },
      },
    });
    return {
      events: rows.flatMap((row) =>
        row.documentRequestId === null
          ? []
          : [
              {
                documentRequestId: row.documentRequestId,
                fireAt: row.fireAt,
                sentAt: row.sentAt,
                status: row.status,
                skipReason: row.skipReason,
                started: row.sendStartedAt !== null,
                lastError: row.lastError,
              },
            ],
      ),
      daily: rows.some((row) => row.rule?.timing === 'DAILY'),
    };
  }

  /**
   * True when a client email about one of these requests was sent, or its send
   * started, between `from` (included) and `to` (not included): the ask's
   * "already emailed today" check.
   */
  async clientEmailedBetween(
    companyId: string,
    requestIds: readonly string[],
    from: Date,
    to: Date,
    tx?: Pick<Prisma.TransactionClient, 'reminderEvent'>,
  ): Promise<boolean> {
    if (requestIds.length === 0) return false;
    const found = await (tx ?? this.prisma).reminderEvent.findFirst({
      where: {
        companyId,
        documentRequestId: { in: [...requestIds] },
        contactId: { not: null },
        sendStartedAt: { gte: from, lt: to },
      },
      select: { id: true },
    });
    return found !== null;
  }
}
