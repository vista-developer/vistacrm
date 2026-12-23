import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import {
  DEFAULT_TX_OPTIONS,
  REMINDER_BATCH,
  REMINDER_FIRST_RUN_MS,
  REMINDER_LEASE_MS,
  REMINDER_POLL_INTERVAL_MS,
} from '../common/constants';
import { addLocalDays, companyDay, startOfDay } from '../common/company-time';
import { describeError } from '../common/errors/describe-error';
import { ContactsService } from '../contacts/contacts.service';
import { Prisma, type ReminderChannel } from '../generated/prisma/client';
import { MailService } from '../mail/mail.service';
import { PrismaService } from '../prisma/prisma.service';
import { UsersService } from '../users/users.service';
import {
  emptyCounts,
  processEvents,
  type DispatchCounts,
  type DispatchPorts,
  type SendStart,
  type Settlement,
  type TakenEvent,
} from './reminder-dispatch';
import { subjectIdOf, subjectLink } from './reminder-plan';
import { ReminderPlannerService } from './reminder-planner.service';
import { ReminderRegistry } from './reminder.registry';
import {
  CLIENT_CHANNEL,
  NOTIFICATION_CHANNELS,
  type ClientChannel,
  type NotificationChannel,
  type ReminderResolver,
  type RuleSpec,
} from './reminder.types';

/** Batches taken in one run, so one run always ends. */
const MAX_BATCHES_PER_RUN = 10;
/** How long shutdown waits for a run in progress. */
const SHUTDOWN_WAIT_MS = 10_000;

const RULE_SELECT = {
  id: true,
  version: true,
  timing: true,
  offsetDays: true,
  sendTime: true,
  minutesBefore: true,
  offsetDaysList: true,
  channels: true,
  recipientRoles: true,
  grouped: true,
  isActive: true,
  serviceIds: true,
} satisfies Prisma.ReminderRuleSelect;

/** Tests and one-off scripts never start the timer. */
function isTestRun(): boolean {
  return (
    process.env.NODE_ENV === 'test' || process.env.JEST_WORKER_ID !== undefined
  );
}

function addCounts(total: DispatchCounts, part: DispatchCounts): void {
  total.sent += part.sent;
  total.skipped += part.skipped;
  total.failed += part.failed;
  total.retried += part.retried;
  total.stale += part.stale;
}

/**
 * The reminder job (plan 17, 5.4): a plain timer like `FileCleanupService`,
 * not awaited, never started in tests, one run at a time. Each run plans, then
 * takes due events with `FOR UPDATE SKIP LOCKED` and sends them. Nothing is
 * sent while a row is locked. Logs carry counts and ids only, never a title,
 * name, address or message text.
 */
@Injectable()
export class ReminderDispatcherService
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(ReminderDispatcherService.name);
  private first: NodeJS.Timeout | null = null;
  private every: NodeJS.Timeout | null = null;
  private current: Promise<void> | null = null;
  private stopping = false;
  /** Company time zones, remembered for one run. */
  private readonly zones = new Map<string, string>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly planner: ReminderPlannerService,
    private readonly registry: ReminderRegistry,
    private readonly users: UsersService,
    private readonly mail: MailService,
    private readonly contacts: ContactsService,
    @Inject(NOTIFICATION_CHANNELS)
    private readonly channels: readonly NotificationChannel[],
    @Inject(CLIENT_CHANNEL) private readonly clientChannel: ClientChannel,
  ) {}

  onModuleInit(): void {
    if (isTestRun()) return;
    this.first = setTimeout(() => {
      this.first = null;
      void this.tick();
      this.every = setInterval(
        () => void this.tick(),
        REMINDER_POLL_INTERVAL_MS,
      );
      this.every.unref();
    }, REMINDER_FIRST_RUN_MS);
    this.first.unref();
  }

  /** Stops the timers and gives a run in progress a moment to end. */
  async onModuleDestroy(): Promise<void> {
    this.stopping = true;
    this.planner.stop();
    if (this.first !== null) clearTimeout(this.first);
    if (this.every !== null) clearInterval(this.every);
    this.first = null;
    this.every = null;
    const running = this.current;
    if (running === null) return;
    let timer: NodeJS.Timeout | undefined;
    await Promise.race([
      running,
      new Promise<void>((resolve) => {
        timer = setTimeout(resolve, SHUTDOWN_WAIT_MS);
      }),
    ]);
    if (timer !== undefined) clearTimeout(timer);
  }

  /** One run: plan, then send what is due. Never throws. */
  async runOnce(): Promise<DispatchCounts> {
    const total = emptyCounts();
    this.zones.clear();
    try {
      const planned = await this.planner.planPending();
      if (planned.failed > 0) {
        this.logger.warn(
          `[reminders:plan] planned=${planned.planned} failed=${planned.failed}`,
        );
      }
    } catch (error) {
      this.logger.error(`[reminders:plan] run failed: ${describeError(error)}`);
    }
    for (
      let batch = 0;
      batch < MAX_BATCHES_PER_RUN && !this.stopping;
      batch += 1
    ) {
      try {
        const taken = await this.take();
        if (taken.length === 0) break;
        addCounts(total, await processEvents(taken, this.ports()));
        if (taken.length < REMINDER_BATCH) break;
      } catch (error) {
        this.logger.error(
          `[reminders:dispatch] batch failed: ${describeError(error)}`,
        );
        break;
      }
    }
    return total;
  }

  private tick(): Promise<void> {
    if (this.current !== null) return this.current;
    const run = (async (): Promise<void> => {
      try {
        const counts = await this.runOnce();
        if (counts.sent + counts.skipped + counts.failed + counts.retried > 0) {
          this.logger.log(
            `[reminders:dispatch] sent=${counts.sent} skipped=${counts.skipped} failed=${counts.failed} retried=${counts.retried} stale=${counts.stale}`,
          );
        }
      } catch (error) {
        this.logger.error(
          `[reminders:dispatch] run failed: ${describeError(error)}`,
        );
      } finally {
        this.current = null;
      }
    })();
    this.current = run;
    return run;
  }

  /**
   * Takes due `PENDING` events with `FOR UPDATE SKIP LOCKED`, and every other
   * due `PENDING` event of the same group, so a group is sent whole. Raises
   * `attempts` and moves `nextAttemptAt` to the end of the lease. The lock
   * ends with this transaction; nothing is sent inside it.
   */
  private take(): Promise<TakenEvent[]> {
    return this.prisma.$transaction(async (tx) => {
      const due = await tx.$queryRaw<{ id: string; groupKey: string | null }[]>`
        SELECT "id", "groupKey" FROM "ReminderEvent"
        WHERE "status" = 'PENDING' AND "nextAttemptAt" <= now()
        ORDER BY "fireAt"
        LIMIT ${REMINDER_BATCH}::int
        FOR UPDATE SKIP LOCKED`;
      const ids = new Set(due.map((row) => row.id));
      const keys = [
        ...new Set(
          due
            .map((row) => row.groupKey)
            .filter((key): key is string => key !== null),
        ),
      ];
      if (keys.length > 0) {
        const siblings = await tx.$queryRaw<{ id: string }[]>`
          SELECT "id" FROM "ReminderEvent"
          WHERE "status" = 'PENDING' AND "nextAttemptAt" <= now()
            AND "groupKey" IN (${Prisma.join(keys.map((key) => Prisma.sql`${key}::text`))})
          FOR UPDATE SKIP LOCKED`;
        for (const row of siblings) ids.add(row.id);
      }
      if (ids.size === 0) return [];
      const list = [...ids];
      await tx.reminderEvent.updateMany({
        where: { id: { in: list }, status: 'PENDING' },
        data: {
          attempts: { increment: 1 },
          nextAttemptAt: new Date(Date.now() + REMINDER_LEASE_MS),
        },
      });
      const rows = await tx.reminderEvent.findMany({
        where: { id: { in: list }, status: 'PENDING' },
        orderBy: [{ fireAt: 'asc' }, { id: 'asc' }],
        select: {
          id: true,
          companyId: true,
          ruleId: true,
          ruleVersion: true,
          subject: true,
          followUpId: true,
          quotationId: true,
          billingCycleId: true,
          serviceCycleId: true,
          documentRequestId: true,
          recipientId: true,
          contactId: true,
          channel: true,
          fireAt: true,
          groupKey: true,
          dedupeKey: true,
          attempts: true,
          sendStartedAt: true,
        },
      });
      return rows.map(
        ({
          followUpId,
          quotationId,
          billingCycleId,
          serviceCycleId,
          documentRequestId,
          ...row
        }): TakenEvent => ({
          ...row,
          subjectId: subjectIdOf(row.subject, {
            followUpId,
            quotationId,
            billingCycleId,
            serviceCycleId,
            documentRequestId,
          }),
        }),
      );
    }, DEFAULT_TX_OPTIONS);
  }

  private ports(): DispatchPorts {
    return {
      now: (): Date => new Date(),
      loadRule: (companyId, ruleId): Promise<RuleSpec | null> =>
        this.prisma.reminderRule.findFirst({
          where: { id: ruleId, companyId },
          select: RULE_SELECT,
        }),
      loadRecipient: (companyId, userId) =>
        this.users.recipientFor(companyId, userId),
      loadContact: async (companyId, contactId) => {
        const found = await this.contacts.reminderRecipientFor(
          companyId,
          contactId,
        );
        return found === null ? null : { ...found, companyId };
      },
      resolver: (subject): ReminderResolver | null =>
        this.registry.find(subject),
      clientChannel: (): ClientChannel => this.clientChannel,
      markSendStarted: (event) => this.markSendStarted(event),
      clearSendStarted: (event) => this.clearSendStarted(event),
      channel: (channel: ReminderChannel): NotificationChannel | null =>
        this.channels.find((candidate) => candidate.channel === channel) ??
        null,
      mailConfigured: (): boolean => this.mail.isConfigured(),
      settle: (event, settlement) => this.settle(event, settlement),
      log: (message): void => this.logger.log(message),
    };
  }

  private async zoneOf(companyId: string): Promise<string> {
    const known = this.zones.get(companyId);
    if (known !== undefined) return known;
    const company = await this.prisma.company.findUniqueOrThrow({
      where: { id: companyId },
      select: { timezone: true },
    });
    this.zones.set(companyId, company.timezone);
    return company.timezone;
  }

  /**
   * Plan 23, 5.4 step 7 and 5.9: under a lock for the contact and subject,
   * nobody else sent or started an email about this subject (a period, a
   * document request: the link the event was planned with) to this contact on
   * the same company day, then `sendStartedAt` is set while this take still
   * owns the event. No mail is sent inside this transaction.
   */
  private async markSendStarted(event: TakenEvent): Promise<SendStart> {
    if (event.contactId === null || event.subjectId === null) return 'STALE';
    const contactId = event.contactId;
    const subjectId = event.subjectId;
    const zone = await this.zoneOf(event.companyId);
    const day = companyDay(event.fireAt, zone);
    const from = startOfDay(day, zone);
    const to = startOfDay(addLocalDays(day, 1), zone);
    // The same subject link the event was planned with: a period, a document request.
    const link = subjectLink(event.subject, subjectId);
    const lockKey = `client-reminder:${contactId}:${subjectId}`;
    return this.prisma.$transaction(async (tx): Promise<SendStart> => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${lockKey}::text))`;
      const other = await tx.reminderEvent.findFirst({
        where: {
          companyId: event.companyId,
          contactId,
          ...link,
          id: { not: event.id },
          fireAt: { gte: from, lt: to },
          OR: [{ status: 'SENT' }, { sendStartedAt: { not: null } }],
        },
        select: { id: true },
      });
      if (other !== null) return 'ALREADY_TODAY';
      const resolver = this.registry.find(event.subject);
      if (
        resolver?.stillOpen !== undefined &&
        !(await resolver.stillOpen(tx, subjectId, event.companyId))
      ) {
        return 'STALE';
      }
      const marked = await tx.reminderEvent.updateMany({
        where: {
          id: event.id,
          companyId: event.companyId,
          status: 'PENDING',
          attempts: event.attempts,
          sendStartedAt: null,
        },
        data: { sendStartedAt: new Date() },
      });
      return marked.count === 1 ? 'STARTED' : 'STALE';
    }, DEFAULT_TX_OPTIONS);
  }

  private async clearSendStarted(event: TakenEvent): Promise<void> {
    await this.prisma.reminderEvent.updateMany({
      where: {
        id: event.id,
        companyId: event.companyId,
        status: 'PENDING',
        attempts: event.attempts,
      },
      data: { sendStartedAt: null },
    });
  }

  /** Only while this take still owns the event: a late answer never overwrites a newer take. */
  private async settle(
    event: TakenEvent,
    settlement: Settlement,
  ): Promise<boolean> {
    const result = await this.prisma.reminderEvent.updateMany({
      where: {
        id: event.id,
        companyId: event.companyId,
        status: 'PENDING',
        attempts: event.attempts,
      },
      data: this.settlementData(settlement),
    });
    return result.count === 1;
  }

  private settlementData(
    settlement: Settlement,
  ): Prisma.ReminderEventUpdateManyMutationInput {
    switch (settlement.kind) {
      case 'SENT':
        return { status: 'SENT', sentAt: settlement.at, lastError: null };
      case 'SKIPPED':
        return { status: 'SKIPPED', skipReason: settlement.reason };
      case 'RETRY':
        return {
          nextAttemptAt: settlement.nextAttemptAt,
          lastError: settlement.error,
        };
      case 'FAILED':
        return { status: 'FAILED', lastError: settlement.error };
      default: {
        const unreachable: never = settlement;
        return unreachable;
      }
    }
  }
}
