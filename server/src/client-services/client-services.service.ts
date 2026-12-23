import { Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import {
  CatalogUsageRegistry,
  type CatalogUsageCounts,
  type CatalogUsageIds,
} from '../catalog/catalog-usage.registry';
import { companyDay } from '../common/company-time';
import {
  DEFAULT_TX_OPTIONS,
  SERVICE_CYCLE_LEAD_DAYS,
  SERVICE_CYCLES_PER_RUN_MAX,
  SERVICE_JOB_BATCH,
} from '../common/constants';
import { isDeadlock } from '../common/db-helpers';
import { describeSafeError } from '../common/errors/describe-error';
import {
  Prisma,
  type BillingInterval,
  type ClientServiceStatus,
} from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { dateOnly, toDate } from '../sales-documents/dates';
import {
  defaultFirstPeriodStart,
  endedByDate,
  planWork,
} from './service-cycle-rules';

/** One service of a setup as the caller wants it saved. */
export type ClientServiceInput = {
  serviceId: string;
  frequency: BillingInterval;
  assigneeId: string | null;
};

export type ClientServiceRow = {
  id: string;
  serviceId: string;
  frequency: BillingInterval;
  status: ClientServiceStatus;
  assigneeId: string | null;
  assignee: { id: string; name: string } | null;
  service: { name: string };
};

/** What a replace did, for the audit row. Ids only. */
export type ClientServicesChange = {
  before: ClientServiceInput[];
  after: ClientServiceInput[];
};

/** A client service the job should look at, with its place in the cursor. */
export type DueClientService = { id: string; key: string };

/** Stable text of a list, for comparing before and after. */
export function servicesKey(list: readonly ClientServiceInput[]): string {
  return [...list]
    .map(
      (item) => `${item.serviceId}:${item.frequency}:${item.assigneeId ?? ''}`,
    )
    .sort()
    .join('|');
}

/**
 * The work a rule may remove: not started, nothing written on it, no file
 * attached (plan 24, 5.3 and Part B). The file test also keeps the delete from
 * meeting the RESTRICT link.
 */
const UNTOUCHED = Prisma.sql`"status" = 'NOT_STARTED' AND "note" IS NULL
  AND "referenceNumber" IS NULL AND NOT "dueSetByHand"
  AND NOT EXISTS (
    SELECT 1 FROM "Attachment" f WHERE f."serviceCycleId" = "ServiceCycle"."id"
  )
  AND NOT EXISTS (
    SELECT 1 FROM "DocumentRequest" d WHERE d."serviceCycleId" = "ServiceCycle"."id"
  )`;

/**
 * Client services (plans 21 and 24). The billing module calls `replaceWithin`
 * and `startWithin` inside its own transactions; those never open one and never
 * check who may do what (the caller has). Generation opens its own, one per
 * client service, and only ever inserts.
 */
@Injectable()
export class ClientServicesService implements OnModuleInit {
  private readonly logger = new Logger(ClientServicesService.name);

  constructor(
    private readonly usage: CatalogUsageRegistry,
    private readonly prisma: PrismaService,
  ) {}

  /** A service a client uses cannot be deleted (plan 21, 5.9). */
  onModuleInit(): void {
    this.usage.register({
      key: 'clientServices',
      count: (db, companyId, ids) => this.countByService(db, companyId, ids),
    });
  }

  /** Distinct client companies per service; packages are not referenced. */
  async countByService(
    db: Pick<Prisma.TransactionClient, 'clientService'>,
    companyId: string,
    ids: CatalogUsageIds,
  ): Promise<CatalogUsageCounts> {
    const services = new Map<string, number>();
    if (ids.serviceIds.length > 0) {
      const rows = await db.clientService.findMany({
        where: { companyId, serviceId: { in: [...ids.serviceIds] } },
        distinct: ['serviceId', 'accountId'],
        select: { serviceId: true },
      });
      for (const row of rows) {
        services.set(row.serviceId, (services.get(row.serviceId) ?? 0) + 1);
      }
    }
    return { services, packages: new Map() };
  }

  /** The services of the given engagements, by engagement id; names and assignees included. */
  async listFor(
    db: Pick<Prisma.TransactionClient, 'clientService'>,
    companyId: string,
    engagementIds: readonly string[],
  ): Promise<Map<string, ClientServiceRow[]>> {
    const out = new Map<string, ClientServiceRow[]>();
    if (engagementIds.length === 0) return out;
    const rows = await db.clientService.findMany({
      where: { companyId, engagementId: { in: [...engagementIds] } },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: {
        id: true,
        engagementId: true,
        serviceId: true,
        frequency: true,
        status: true,
        assigneeId: true,
        assignee: { select: { id: true, name: true } },
        service: { select: { name: true } },
      },
    });
    for (const row of rows) {
      const list = out.get(row.engagementId) ?? [];
      list.push(row);
      out.set(row.engagementId, list);
    }
    return out;
  }

  /** What is saved now, as inputs. */
  async currentWithin(
    tx: Pick<Prisma.TransactionClient, 'clientService'>,
    companyId: string,
    engagementId: string,
  ): Promise<ClientServiceInput[]> {
    const rows = await tx.clientService.findMany({
      where: { companyId, engagementId },
      select: { serviceId: true, frequency: true, assigneeId: true },
    });
    return rows.map((row) => ({
      serviceId: row.serviceId,
      frequency: row.frequency,
      assigneeId: row.assigneeId,
    }));
  }

  /**
   * Makes the engagement's services exactly `services`: rows of services that
   * stay are kept (ids stay stable) and updated only when something changed,
   * the others are removed or added. Every row carries the engagement's end
   * date and the first day of its first period (plan 24, Q4: the first of the
   * month for recurring work, the start date for one-time). Only a setup that
   * waits for its first payment is replaced, so every row is WAITING. The
   * caller holds the engagement lock.
   */
  async replaceWithin(
    tx: Prisma.TransactionClient,
    input: {
      companyId: string;
      engagementId: string;
      accountId: string;
      startDate: string;
      endDate: string | null;
      services: readonly ClientServiceInput[];
    },
  ): Promise<ClientServicesChange> {
    const { companyId, engagementId } = input;
    const existing = await tx.clientService.findMany({
      where: { companyId, engagementId },
      select: {
        id: true,
        serviceId: true,
        frequency: true,
        assigneeId: true,
        startDate: true,
      },
    });
    const before = existing.map((row) => ({
      serviceId: row.serviceId,
      frequency: row.frequency,
      assigneeId: row.assigneeId,
    }));
    const wanted = new Map(
      input.services.map((item) => [item.serviceId, item]),
    );
    const kept = new Map(existing.map((row) => [row.serviceId, row]));

    const removed = existing
      .filter((row) => !wanted.has(row.serviceId))
      .map((row) => row.id);
    if (removed.length > 0) {
      await tx.clientService.deleteMany({
        where: { companyId, engagementId, id: { in: removed } },
      });
    }
    for (const item of input.services) {
      const row = kept.get(item.serviceId);
      if (row === undefined) continue;
      const first = defaultFirstPeriodStart(input.startDate, item.frequency);
      if (
        row.frequency !== item.frequency ||
        row.assigneeId !== item.assigneeId ||
        dateOnly(row.startDate) !== first
      ) {
        await tx.clientService.updateMany({
          where: { id: row.id, companyId, engagementId },
          data: {
            frequency: item.frequency,
            assigneeId: item.assigneeId,
            startDate: toDate(first),
            nextPeriodStart: toDate(first),
          },
        });
      }
    }
    const added = input.services.filter((item) => !kept.has(item.serviceId));
    if (added.length > 0) {
      await tx.clientService.createMany({
        data: added.map((item) => {
          const first = defaultFirstPeriodStart(
            input.startDate,
            item.frequency,
          );
          return {
            companyId,
            engagementId,
            accountId: input.accountId,
            serviceId: item.serviceId,
            frequency: item.frequency,
            assigneeId: item.assigneeId,
            startDate: toDate(first),
            nextPeriodStart: toDate(first),
            endDate: input.endDate === null ? null : toDate(input.endDate),
          };
        }),
      });
    }
    return { before, after: [...input.services] };
  }

  /** The setup's dates moved: every service follows (its first period is worked out again). */
  async moveDatesWithin(
    tx: Pick<Prisma.TransactionClient, 'clientService'>,
    companyId: string,
    engagementId: string,
    dates: { startDate: string; endDate: string | null },
  ): Promise<void> {
    const endDate = dates.endDate === null ? null : toDate(dates.endDate);
    const oneTime = defaultFirstPeriodStart(dates.startDate, 'ONE_TIME');
    const recurring = defaultFirstPeriodStart(dates.startDate, 'MONTHLY');
    await tx.clientService.updateMany({
      where: { companyId, engagementId, frequency: 'ONE_TIME' },
      data: {
        startDate: toDate(oneTime),
        nextPeriodStart: toDate(oneTime),
        endDate,
      },
    });
    await tx.clientService.updateMany({
      where: { companyId, engagementId, frequency: { not: 'ONE_TIME' } },
      data: {
        startDate: toDate(recurring),
        nextPeriodStart: toDate(recurring),
        endDate,
      },
    });
  }

  // --- start (the payment transaction) --------------------------------------------

  /**
   * The first payment arrived: the engagement's services go WAITING to ACTIVE.
   * Called by `ActivationService` inside the payment transaction, which holds
   * the engagement lock. No audit row: the engagement's activation is the
   * event. Work is made after the commit.
   */
  async startWithin(
    tx: Pick<Prisma.TransactionClient, 'clientService'>,
    companyId: string,
    engagementId: string,
  ): Promise<number> {
    const started = await tx.clientService.updateMany({
      where: { companyId, engagementId, status: 'WAITING' },
      data: { status: 'ACTIVE' },
    });
    return started.count;
  }

  // --- whole-engagement hooks for the later pause / end flow -----------------------

  /** Pauses every ACTIVE recurring service of an engagement. Unused until that flow exists. */
  async pauseAllWithin(
    tx: Pick<Prisma.TransactionClient, 'clientService'>,
    companyId: string,
    engagementId: string,
  ): Promise<number> {
    const paused = await tx.clientService.updateMany({
      where: {
        companyId,
        engagementId,
        status: 'ACTIVE',
        frequency: { not: 'ONE_TIME' },
      },
      data: { status: 'PAUSED', pausedAt: new Date() },
    });
    return paused.count;
  }

  /**
   * Ends every live service of an engagement on `endDate`: untouched work after
   * it is removed, started work stays; services whose end date is today or past
   * (`today`, company calendar) are ENDED now. Unused until that flow exists.
   */
  async endAllWithin(
    tx: Prisma.TransactionClient,
    companyId: string,
    engagementId: string,
    endDate: string,
    today: string,
  ): Promise<number> {
    // The client service rows first, in id order, then their work rows.
    const locked = await tx.$queryRaw<{ id: string }[]>`
      SELECT "id"::text AS "id" FROM "ClientService"
      WHERE "companyId" = ${companyId}::uuid
        AND "engagementId" = ${engagementId}::uuid
        AND "status" IN ('ACTIVE', 'PAUSED')
      ORDER BY "id" FOR UPDATE`;
    if (locked.length === 0) return 0;
    const rows = await tx.clientService.findMany({
      where: { companyId, id: { in: locked.map((row) => row.id) } },
      select: { id: true, frequency: true },
      orderBy: { id: 'asc' },
    });
    for (const row of rows) {
      await this.removeUntouchedWithin(
        tx,
        companyId,
        row.id,
        row.frequency === 'ONE_TIME' ? 'ALL' : { after: endDate },
      );
    }
    const now = endDate <= today;
    await tx.clientService.updateMany({
      where: { companyId, id: { in: rows.map((row) => row.id) } },
      data: {
        endDate: toDate(endDate),
        ...(now
          ? { status: 'ENDED', endedAt: new Date(), nextPeriodStart: null }
          : {}),
      },
    });
    return rows.length;
  }

  /**
   * Deletes the untouched work of one client service that reaches a day
   * (`reaching`: its last day, or first for one-time work, is on or after it),
   * that starts after a day (`after`), or all of it. Locks the rows first, in id
   * order, and checks "untouched" again under the lock. Returns how many went.
   */
  async removeUntouchedWithin(
    tx: Prisma.TransactionClient,
    companyId: string,
    clientServiceId: string,
    range: { reaching: string } | { after: string } | 'ALL',
  ): Promise<number> {
    const when =
      range === 'ALL'
        ? Prisma.empty
        : 'reaching' in range
          ? Prisma.sql`AND COALESCE("periodEnd", "periodStart") >= ${range.reaching}::date`
          : Prisma.sql`AND "periodStart" > ${range.after}::date`;
    const rows = await tx.$queryRaw<{ id: string }[]>`
      SELECT "id"::text AS "id" FROM "ServiceCycle"
      WHERE "companyId" = ${companyId}::uuid
        AND "clientServiceId" = ${clientServiceId}::uuid
        AND ${UNTOUCHED} ${when}
      ORDER BY "id" FOR UPDATE`;
    if (rows.length === 0) return 0;
    const removed = await tx.serviceCycle.deleteMany({
      where: {
        companyId,
        clientServiceId,
        id: { in: rows.map((row) => row.id) },
        // A file added while this waited for the row lock: the row is kept.
        attachments: { none: {} },
        documentRequests: { none: {} },
      },
    });
    return removed.count;
  }

  // --- generation ------------------------------------------------------------------

  /** A client service's work; never throws. Returns how many pieces were made. */
  async generateFor(clientServiceId: string): Promise<number> {
    try {
      const run = (): Promise<number> =>
        this.prisma.$transaction(
          (tx) => this.generateWithin(tx, clientServiceId),
          DEFAULT_TX_OPTIONS,
        );
      try {
        return await run();
      } catch (error) {
        if (!isDeadlock(error)) throw error;
        return await run();
      }
    } catch (error) {
      this.logger.error(
        `[client-services:generate] service=${clientServiceId} ${describeSafeError(error)}`,
      );
      return 0;
    }
  }

  /** Every ACTIVE, assigned service of an engagement (after the first payment); never throws. */
  async generateForEngagement(engagementId: string): Promise<number> {
    try {
      const rows = await this.prisma.clientService.findMany({
        where: {
          engagementId,
          status: 'ACTIVE',
          assigneeId: { not: null },
        },
        orderBy: { id: 'asc' },
        select: { id: true },
      });
      let made = 0;
      for (const row of rows) made += await this.generateFor(row.id);
      return made;
    } catch (error) {
      this.logger.error(
        `[client-services:generate] engagement=${engagementId} ${describeSafeError(error)}`,
      );
      return 0;
    }
  }

  /**
   * The services the job should look at: ACTIVE with someone assigned and a next
   * period within the lead window, and any ACTIVE or PAUSED service (assigned
   * or not) whose end date has passed, after the cursor, at most one batch, ordered by next period then id.
   */
  async dueServices(
    after: DueClientService | null,
  ): Promise<DueClientService[]> {
    const cursor =
      after === null
        ? Prisma.empty
        : Prisma.sql`AND (COALESCE(cs."nextPeriodStart", DATE '1900-01-01'), cs."id")
            > (${after.key}::date, ${after.id}::uuid)`;
    const rows = await this.prisma.$queryRaw<DueClientService[]>`
      SELECT cs."id"::text AS "id",
        to_char(COALESCE(cs."nextPeriodStart", DATE '1900-01-01'), 'YYYY-MM-DD') AS "key"
      FROM "ClientService" cs
      WHERE (
          (cs."status" = 'ACTIVE' AND cs."assigneeId" IS NOT NULL
            AND cs."nextPeriodStart" IS NOT NULL
            AND (cs."nextPeriodStart" <= CURRENT_DATE + ${SERVICE_CYCLE_LEAD_DAYS + 1}::int
              OR cs."endDate" < CURRENT_DATE))
          OR (cs."status" IN ('ACTIVE', 'PAUSED') AND cs."endDate" < CURRENT_DATE)
        )
        ${cursor}
      ORDER BY COALESCE(cs."nextPeriodStart", DATE '1900-01-01'), cs."id"
      LIMIT ${SERVICE_JOB_BATCH}::int`;
    return rows;
  }

  /**
   * One transaction per client service: lock the row, work out the missing
   * periods, insert them (`skipDuplicates` on both unique keys, so a second
   * run, a second server or a retry inserts nothing), move `nextPeriodStart`,
   * and end the service when its end date has passed. It never rewrites or
   * removes work. No audit row; the log has ids and counts only.
   */
  private async generateWithin(
    tx: Prisma.TransactionClient,
    clientServiceId: string,
  ): Promise<number> {
    const probe = await tx.clientService.findFirst({
      where: { id: clientServiceId },
      select: { companyId: true },
    });
    if (probe === null) return 0;
    const { companyId } = probe;
    await tx.$queryRaw`
      SELECT "id" FROM "ClientService"
      WHERE "id" = ${clientServiceId}::uuid AND "companyId" = ${companyId}::uuid
      FOR UPDATE`;
    const row = await tx.clientService.findFirst({
      where: { id: clientServiceId, companyId },
      select: {
        status: true,
        assigneeId: true,
        accountId: true,
        serviceId: true,
        frequency: true,
        nextPeriodStart: true,
        endDate: true,
        dueMonthsAfter: true,
        dueDaysAfter: true,
        service: { select: { dueMonthsAfter: true, dueDaysAfter: true } },
        company: { select: { timezone: true } },
        cycles: {
          orderBy: { sequence: 'desc' },
          take: 1,
          select: { sequence: true },
        },
      },
    });
    if (row === null) return 0;
    const today = companyDay(new Date(), row.company.timezone);
    const endDate = row.endDate === null ? null : dateOnly(row.endDate);
    // A paused or unassigned service makes no work, but its end date still ends it.
    if (row.assigneeId === null || row.status === 'PAUSED') {
      if (!endedByDate(row.status, endDate, today)) return 0;
      await tx.clientService.updateMany({
        where: { id: clientServiceId, companyId },
        data: { status: 'ENDED', endedAt: new Date(), nextPeriodStart: null },
      });
      this.logger.log(
        `[client-services:generate] service=${clientServiceId} created=0 ended=true`,
      );
      return 0;
    }
    const assigneeId = row.assigneeId;
    const own = row.dueMonthsAfter !== null && row.dueDaysAfter !== null;
    const plan = planWork({
      status: row.status,
      assigned: true,
      frequency: row.frequency,
      nextPeriodStart:
        row.nextPeriodStart === null ? null : dateOnly(row.nextPeriodStart),
      latestSequence: row.cycles[0]?.sequence ?? 0,
      endDate,
      today,
      leadDays: SERVICE_CYCLE_LEAD_DAYS,
      cap: SERVICE_CYCLES_PER_RUN_MAX,
      dueMonthsAfter: own
        ? (row.dueMonthsAfter ?? 0)
        : row.service.dueMonthsAfter,
      dueDaysAfter: own ? (row.dueDaysAfter ?? 0) : row.service.dueDaysAfter,
    });
    if (plan.planned.length === 0 && !plan.ended) return 0;
    let created = 0;
    if (plan.planned.length > 0) {
      const made = await tx.serviceCycle.createMany({
        data: plan.planned.map((work) => ({
          companyId,
          clientServiceId,
          accountId: row.accountId,
          serviceId: row.serviceId,
          assigneeId,
          sequence: work.sequence,
          periodStart: toDate(work.periodStart),
          periodEnd: work.periodEnd === null ? null : toDate(work.periodEnd),
          dueDate: toDate(work.dueDate),
        })),
        skipDuplicates: true,
      });
      created = made.count;
    }
    await tx.clientService.updateMany({
      where: { id: clientServiceId, companyId },
      data: plan.ended
        ? { status: 'ENDED', endedAt: new Date(), nextPeriodStart: null }
        : {
            nextPeriodStart:
              plan.nextPeriodStart === null
                ? null
                : toDate(plan.nextPeriodStart),
          },
    });
    this.logger.log(
      `[client-services:generate] service=${clientServiceId} created=${created}${plan.ended ? ' ended=true' : ''}`,
    );
    return created;
  }
}
