import { Injectable } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client';

export type CatalogUsageIds = {
  serviceIds: readonly string[];
  packageIds: readonly string[];
};

/** Rows that use each item, by id. Items nobody uses may be missing from the maps. */
export type CatalogUsageCounts = {
  services: Map<string, number>;
  packages: Map<string, number>;
};

/**
 * Who uses a catalog item (plan 18, 5.4). Each feature that points at a service
 * or package registers one counter and adds a Restrict foreign key. A
 * counter reads its own tables only; the catalog never reads them.
 */
export type CatalogUsageCounter = {
  key: string;
  count(
    db: Prisma.TransactionClient,
    companyId: string,
    ids: CatalogUsageIds,
  ): Promise<CatalogUsageCounts>;
};

/** Counts per registered key. */
export type CatalogUsageResult = Map<string, CatalogUsageCounts>;

@Injectable()
export class CatalogUsageRegistry {
  private readonly counters = new Map<string, CatalogUsageCounter>();

  /** Registering a key again replaces the counter (module reload). */
  register(counter: CatalogUsageCounter): void {
    this.counters.set(counter.key, counter);
  }

  /** One batched call per counter. */
  async countAll(
    db: Prisma.TransactionClient,
    companyId: string,
    ids: CatalogUsageIds,
  ): Promise<CatalogUsageResult> {
    const result: CatalogUsageResult = new Map();
    if (ids.serviceIds.length === 0 && ids.packageIds.length === 0) {
      return result;
    }
    for (const counter of this.counters.values()) {
      result.set(counter.key, await counter.count(db, companyId, ids));
    }
    return result;
  }
}
