import { Injectable } from '@nestjs/common';
import { CLIENT_EMAIL_HISTORY_MAX } from '../common/constants';
import type {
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

/**
 * Reads the client events of one billing period for the period sheet. The
 * only reader of `ReminderEvent` outside the engine; the caller has already
 * proved the reader may see the period.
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
}
