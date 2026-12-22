import { Injectable, type OnModuleInit } from '@nestjs/common';
import {
  CatalogUsageRegistry,
  type CatalogUsageCounts,
  type CatalogUsageIds,
} from '../catalog/catalog-usage.registry';
import type {
  BillingInterval,
  ClientServiceStatus,
  Prisma,
} from '../generated/prisma/client';
import { toDate } from '../sales-documents/dates';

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
 * Client services (plan 21, 5.1). The billing module calls `replaceWithin`
 * inside its setup transaction; this class never opens one and never checks
 * who may do what (the caller has).
 */
@Injectable()
export class ClientServicesService implements OnModuleInit {
  constructor(private readonly usage: CatalogUsageRegistry) {}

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
   * the others are removed or added. Every row carries the engagement's start
   * and end date. The caller holds the engagement lock.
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
      if (
        row !== undefined &&
        (row.frequency !== item.frequency || row.assigneeId !== item.assigneeId)
      ) {
        await tx.clientService.updateMany({
          where: { id: row.id, companyId, engagementId },
          data: { frequency: item.frequency, assigneeId: item.assigneeId },
        });
      }
    }
    const added = input.services.filter((item) => !kept.has(item.serviceId));
    if (added.length > 0) {
      await tx.clientService.createMany({
        data: added.map((item) => ({
          companyId,
          engagementId,
          accountId: input.accountId,
          serviceId: item.serviceId,
          frequency: item.frequency,
          assigneeId: item.assigneeId,
          startDate: toDate(input.startDate),
          endDate: input.endDate === null ? null : toDate(input.endDate),
        })),
      });
    }
    return { before, after: [...input.services] };
  }

  /** The setup's dates moved: every service follows. */
  async moveDatesWithin(
    tx: Pick<Prisma.TransactionClient, 'clientService'>,
    companyId: string,
    engagementId: string,
    dates: { startDate: string; endDate: string | null },
  ): Promise<void> {
    await tx.clientService.updateMany({
      where: { companyId, engagementId },
      data: {
        startDate: toDate(dates.startDate),
        endDate: dates.endDate === null ? null : toDate(dates.endDate),
      },
    });
  }
}
