import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CatalogService } from '../catalog/catalog.service';
import type { CatalogSnapshots } from '../catalog/catalog.types';
import { hasPermission } from '../common/authorization/has-permission';
import { fieldError } from '../common/errors/field-error';
import type { AuthUser } from '../common/types/auth-user';
import { PermissionModule, type Prisma } from '../generated/prisma/client';
import type { QuotationLineDto } from '../quotations/dto/quotation-fields.dto';
import type { QuotationLine } from '../quotations/quotations.types';
import { currencyDecimals } from '../settings/currencies';
import { kindOf, readIncludes, type DraftLine } from './sales-lines';

const MSG_DEAL_NOT_FOUND = 'Deal not found';
const MSG_NO_CATALOG = "You can't pick from the catalog";
const MSG_LINE_GONE = 'This line no longer exists. Reload and try again';
const MSG_BOTH_CATALOG = 'Choose a service or a package, not both';
const MSG_NAME_FROM_CATALOG = 'The name comes from the catalog';
const MSG_NEEDS_NAME = 'Enter a name for every custom line';
const MSG_CATALOG_ON_OLD_LINE = 'A catalog item can only be set on a new line';

/** A stored line a replacement list may keep by id. */
export type KeptLine = {
  id: string;
  serviceId: string | null;
  packageId: string | null;
  name: string;
  description: string | null;
  includes: Prisma.JsonValue | null;
};

/** What the first line of a document is built from. */
export type FirstLineDeal = {
  title: string;
  amount: string | null;
  vatMode: DraftLine['vatMode'];
  serviceId: string | null;
  packageId: string | null;
};

/**
 * The line rules quotations and proformas share (plan 20, 5.1): the whole
 * replacement list of a draft, the catalog picks (share-locked, services then
 * packages in id order) and the first line of a new document. Moved out of
 * `QuotationsService` unchanged; both work on plain lines, never on a table.
 */
@Injectable()
export class SalesLinesService {
  constructor(private readonly catalog: CatalogService) {}

  /** Stored lines as staff read them, with the catalog item's archived flag. */
  async lineViews(
    db: Pick<Prisma.TransactionClient, 'service' | 'servicePackage'>,
    companyId: string,
    items: readonly (KeptLine & {
      quantity: Prisma.Decimal;
      unitPrice: Prisma.Decimal;
      vatMode: DraftLine['vatMode'];
      discount: Prisma.Decimal;
      netAmount: Prisma.Decimal;
      vatAmount: Prisma.Decimal;
      totalAmount: Prisma.Decimal;
    })[],
    currency: string,
  ): Promise<QuotationLine[]> {
    const places = currencyDecimals(currency) ?? 2;
    const refs = await this.catalog.refs(
      companyId,
      {
        serviceIds: items.flatMap((i) => (i.serviceId ? [i.serviceId] : [])),
        packageIds: items.flatMap((i) => (i.packageId ? [i.packageId] : [])),
      },
      db,
    );
    return items.map((item): QuotationLine => {
      const ref =
        item.serviceId !== null
          ? refs.services.get(item.serviceId)
          : item.packageId !== null
            ? refs.packages.get(item.packageId)
            : undefined;
      return {
        id: item.id,
        kind: kindOf(item),
        catalogId: item.serviceId ?? item.packageId,
        catalogArchived: ref?.archived ?? false,
        name: item.name,
        description: item.description,
        includes: readIncludes(item.includes),
        quantity: item.quantity.toFixed(2),
        unitPrice: item.unitPrice.toFixed(places),
        vatMode: item.vatMode,
        discount: item.discount.toFixed(places),
        totals: {
          gross: item.quantity.mul(item.unitPrice).toFixed(places),
          net: item.netAmount.toFixed(places),
          vat: item.vatAmount.toFixed(places),
          total: item.totalAmount.toFixed(places),
        },
      };
    });
  }

  /** One line from the deal's catalog link, or a custom line named after the deal. */
  async firstLines(
    tx: Prisma.TransactionClient,
    companyId: string,
    deal: FirstLineDeal,
  ): Promise<DraftLine[]> {
    const base = {
      quantity: '1',
      unitPrice: deal.amount ?? '0',
      vatMode: deal.vatMode,
      discount: '0',
    };
    const link =
      deal.serviceId !== null
        ? ({ kind: 'SERVICE', id: deal.serviceId } as const)
        : deal.packageId !== null
          ? ({ kind: 'PACKAGE', id: deal.packageId } as const)
          : null;
    if (link === null) {
      return [
        {
          ...base,
          serviceId: null,
          packageId: null,
          name: deal.title.slice(0, 200),
          description: null,
          includes: null,
        },
      ];
    }
    // The deal already links to it, so an archived item may stay.
    await this.catalog.lockPickable(tx, companyId, link, link);
    const snapshots = await this.catalog.snapshot(tx, companyId, {
      serviceIds: link.kind === 'SERVICE' ? [link.id] : [],
      packageIds: link.kind === 'PACKAGE' ? [link.id] : [],
    });
    const snap =
      link.kind === 'SERVICE'
        ? snapshots.services.get(link.id)
        : snapshots.packages.get(link.id);
    if (snap === undefined) throw new NotFoundException(MSG_DEAL_NOT_FOUND);
    return [
      {
        ...base,
        serviceId: link.kind === 'SERVICE' ? link.id : null,
        packageId: link.kind === 'PACKAGE' ? link.id : null,
        name: snap.name,
        description: snap.description,
        includes: snap.includes,
      },
    ];
  }

  /** The whole replacement line list of a draft: kept lines, new catalog lines, custom lines. */
  async resolveLines(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    storedLines: readonly KeptLine[],
    items: QuotationLineDto[],
  ): Promise<DraftLine[]> {
    const stored = new Map(storedLines.map((item) => [item.id, item]));
    const newServices = new Set<string>();
    const newPackages = new Set<string>();
    for (const line of items) {
      if (line.serviceId !== undefined && line.packageId !== undefined) {
        throw fieldError('items', MSG_BOTH_CATALOG);
      }
      if (line.id !== undefined) {
        if (!stored.has(line.id)) throw fieldError('items', MSG_LINE_GONE);
        if (line.serviceId !== undefined || line.packageId !== undefined) {
          throw fieldError('items', MSG_CATALOG_ON_OLD_LINE);
        }
      } else if (line.serviceId !== undefined) {
        newServices.add(line.serviceId);
      } else if (line.packageId !== undefined) {
        newPackages.add(line.packageId);
      }
    }
    const snapshots = await this.pickCatalog(
      tx,
      user,
      newServices,
      newPackages,
    );

    return items.map((line): DraftLine => {
      const amounts = {
        quantity: line.quantity,
        unitPrice: line.unitPrice,
        vatMode: line.vatMode,
        discount: line.discount ?? '0',
      };
      if (line.id !== undefined) {
        const kept = stored.get(line.id);
        if (kept === undefined) throw fieldError('items', MSG_LINE_GONE);
        const linked = kept.serviceId !== null || kept.packageId !== null;
        if (linked && line.name !== undefined) {
          throw fieldError('items', MSG_NAME_FROM_CATALOG);
        }
        return {
          ...amounts,
          serviceId: kept.serviceId,
          packageId: kept.packageId,
          name: linked ? kept.name : (line.name ?? kept.name),
          description:
            line.description === undefined
              ? kept.description
              : line.description,
          includes: readIncludes(kept.includes),
        };
      }
      if (line.serviceId !== undefined || line.packageId !== undefined) {
        if (line.name !== undefined) {
          throw fieldError('items', MSG_NAME_FROM_CATALOG);
        }
        const snap =
          line.serviceId !== undefined
            ? snapshots.services.get(line.serviceId)
            : snapshots.packages.get(line.packageId ?? '');
        if (snap === undefined) throw fieldError('items', MSG_LINE_GONE);
        return {
          ...amounts,
          serviceId: line.serviceId ?? null,
          packageId: line.packageId ?? null,
          name: snap.name,
          description:
            line.description === undefined
              ? snap.description
              : line.description,
          includes: snap.includes,
        };
      }
      if (line.name === undefined) throw fieldError('items', MSG_NEEDS_NAME);
      return {
        ...amounts,
        serviceId: null,
        packageId: null,
        name: line.name,
        description: line.description ?? null,
        includes: null,
      };
    });
  }

  /** Share-locks newly picked catalog items (services, then packages, in id order). */
  async pickCatalog(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    serviceIds: Set<string>,
    packageIds: Set<string>,
  ): Promise<CatalogSnapshots> {
    if (serviceIds.size + packageIds.size === 0) {
      return { services: new Map(), packages: new Map() };
    }
    if (!hasPermission(user, PermissionModule.CATALOG, 'view')) {
      throw new ForbiddenException(MSG_NO_CATALOG);
    }
    const lock = async (
      kind: 'SERVICE' | 'PACKAGE',
      ids: Set<string>,
    ): Promise<void> => {
      for (const id of [...ids].sort()) {
        try {
          await this.catalog.lockPickable(
            tx,
            user.companyId,
            { kind, id },
            null,
          );
        } catch (error) {
          if (error instanceof BadRequestException) {
            throw fieldError('items', error.message);
          }
          throw error;
        }
      }
    };
    await lock('SERVICE', serviceIds);
    await lock('PACKAGE', packageIds);
    return this.catalog.snapshot(tx, user.companyId, {
      serviceIds: [...serviceIds],
      packageIds: [...packageIds],
    });
  }
}
