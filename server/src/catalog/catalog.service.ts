import {
  BadRequestException,
  ConflictException,
  HttpException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import type {
  CatalogPriceValues,
  PackageLineValues,
  ServicePackageValues,
  ServiceValues,
} from '../audit/audit.types';
import {
  CATALOG_PACKAGES_MAX,
  CATALOG_SERVICES_MAX,
  DEFAULT_TX_OPTIONS,
} from '../common/constants';
import {
  hasCode,
  isDeadlock,
  isForeignKeyViolation,
  lockCompany,
  p2002Targets,
} from '../common/db-helpers';
import { describeError } from '../common/errors/describe-error';
import { fieldError } from '../common/errors/field-error';
import { assertAmountFits, normalizeAmount } from '../common/money';
import { normalizeTagName } from '../common/normalize';
import type { AuthUser } from '../common/types/auth-user';
import type { Paginated } from '../common/types/paginated';
import { splitVat } from '../common/vat';
import { Prisma, type BillingInterval } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { money } from '../document-html/format';
import type { PackageSnapshot } from '../document-html/content';
import { currencyDecimals, type CurrencyOptions } from '../settings/currencies';
import { SettingsService } from '../settings/settings.service';
import { catalogActions } from './catalog-actions';
import { assertPickable, type CatalogLink } from './catalog-pick';
import {
  MSG_LINE_SERVICE_GONE,
  buildPrices,
  checkLines,
  diffPrices,
  hasPriceChanges,
  listNames,
  sameLines,
  separatePrices,
  sortPrices,
  type LineInput,
  type PriceDiff,
  type StoredPrice,
} from './catalog-prices';
import {
  CatalogUsageRegistry,
  type CatalogUsageIds,
  type CatalogUsageResult,
} from './catalog-usage.registry';
import type {
  CatalogKind,
  ClientServiceSuggestion,
  CatalogOption,
  CatalogOptions,
  CatalogPrice,
  CatalogRefs,
  CatalogSnapshots,
  PackageLine,
  ServiceItem,
  ServicePackageItem,
  VatSplitResult,
} from './catalog.types';
import type {
  CatalogVatSplitDto,
  CreatePackageDto,
  CreateServiceDto,
  ListCatalogDto,
  OrderPackagesDto,
  OrderServicesDto,
  UpdatePackageDto,
  UpdateServiceDto,
} from './dto/catalog.dto';

const MSG_NOT_FOUND: Record<CatalogKind, string> = {
  SERVICE: 'Service not found',
  PACKAGE: 'Package not found',
};
const MSG_CHANGED: Record<CatalogKind, string> = {
  SERVICE: 'This service was just changed. Reload and try again',
  PACKAGE: 'This package was just changed. Reload and try again',
};
const MSG_LIMIT: Record<CatalogKind, string> = {
  SERVICE: `You can have up to ${CATALOG_SERVICES_MAX} services`,
  PACKAGE: `You can have up to ${CATALOG_PACKAGES_MAX} packages`,
};
const MSG_NAME_TAKEN: Record<CatalogKind, string> = {
  SERVICE: 'A service with this name already exists',
  PACKAGE: 'A package with this name already exists',
};
const MSG_CODE_TAKEN = 'Another service uses this code';
const MSG_ARCHIVED_EDIT = 'Unarchive it first';
const MSG_ORDER_STALE = 'The list was just changed. Reload and try again';
const MSG_IN_USE = 'This is now in use. Archive it instead';
const MSG_BUSY = 'This is being changed right now. Try again';
const MSG_EMPTY_UPDATE = 'Change at least one field';
const MSG_CURRENCY_INACTIVE = 'Choose one of the active currencies';
const MSG_LOAD_FAILED = 'Failed to load the catalog';
const MSG_SAVE_FAILED = 'Failed to save the catalog';
const MSG_CLIENT_SERVICE_GONE = 'A chosen service is no longer offered';

const PRICE_SELECT = {
  interval: true,
  currency: true,
  amount: true,
  vatMode: true,
} as const;

const SERVICE_SELECT = {
  id: true,
  name: true,
  code: true,
  description: true,
  defaultFrequency: true,
  dueMonthsAfter: true,
  dueDaysAfter: true,
  archivedAt: true,
  version: true,
  updatedAt: true,
  prices: { select: PRICE_SELECT },
} satisfies Prisma.ServiceSelect;

const PACKAGE_SELECT = {
  id: true,
  name: true,
  tagline: true,
  archivedAt: true,
  version: true,
  updatedAt: true,
  prices: { select: PRICE_SELECT },
  services: {
    orderBy: { position: 'asc' },
    select: {
      serviceId: true,
      included: true,
      note: true,
      service: {
        select: {
          name: true,
          defaultFrequency: true,
          archivedAt: true,
          prices: { select: PRICE_SELECT },
        },
      },
    },
  },
} satisfies Prisma.ServicePackageSelect;

type ServiceRow = Prisma.ServiceGetPayload<{ select: typeof SERVICE_SELECT }>;
type PackageRow = Prisma.ServicePackageGetPayload<{
  select: typeof PACKAGE_SELECT;
}>;
type PriceRow = ServiceRow['prices'][number];
type Db = Prisma.TransactionClient;
type Context = { rate: string; options: CurrencyOptions };

/** What a failure needs to be worded: the tenant, the kind and the name tried. */
type FailContext = {
  kind: CatalogKind;
  companyId: string;
  normalizedName?: string | undefined;
  /** What a foreign key refusal means for this operation. */
  foreignKey: 'in-use' | 'lines';
};

function toStoredPrices(rows: readonly PriceRow[]): StoredPrice[] {
  return sortPrices(
    rows.map((row) => ({
      interval: row.interval,
      currency: row.currency,
      amount: row.amount.toFixed(2),
      vatMode: row.vatMode,
    })),
  );
}

function priceValues(prices: readonly StoredPrice[]): CatalogPriceValues[] {
  return prices.map(({ interval, currency, amount, vatMode }) => ({
    interval,
    currency,
    amount,
    vatMode,
  }));
}

function plural(count: number, word: string): string {
  return `${count} ${word}${count === 1 ? '' : 's'}`;
}

@Injectable()
export class CatalogService {
  private readonly logger = new Logger(CatalogService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly settings: SettingsService,
    private readonly usage: CatalogUsageRegistry,
  ) {}

  // --- reads -----------------------------------------------------------------

  async listServices(
    user: AuthUser,
    query: ListCatalogDto,
  ): Promise<Paginated<ServiceItem>> {
    try {
      return await this.servicePage(this.prisma, user, query.archived);
    } catch (error) {
      throw await this.fail(
        'listServices',
        error,
        MSG_LOAD_FAILED,
        this.ctx(user, 'SERVICE'),
      );
    }
  }

  async listPackages(
    user: AuthUser,
    query: ListCatalogDto,
  ): Promise<Paginated<ServicePackageItem>> {
    try {
      return await this.packagePage(this.prisma, user, query.archived);
    } catch (error) {
      throw await this.fail(
        'listPackages',
        error,
        MSG_LOAD_FAILED,
        this.ctx(user, 'PACKAGE'),
      );
    }
  }

  async currencies(user: AuthUser): Promise<CurrencyOptions> {
    try {
      return await this.settings.currencies(user.companyId);
    } catch (error) {
      throw await this.fail(
        'currencies',
        error,
        MSG_LOAD_FAILED,
        this.ctx(user, 'SERVICE'),
      );
    }
  }

  /** The deal picker: active services and packages only, in list order. */
  async options(companyId: string): Promise<CatalogOptions> {
    try {
      const ctx = await this.context(this.prisma, companyId);
      const [services, packages] = await Promise.all([
        this.prisma.service.findMany({
          where: { companyId, archivedAt: null },
          orderBy: [{ position: 'asc' }, { name: 'asc' }, { id: 'asc' }],
          select: SERVICE_SELECT,
        }),
        this.prisma.servicePackage.findMany({
          where: { companyId, archivedAt: null },
          orderBy: [{ position: 'asc' }, { name: 'asc' }, { id: 'asc' }],
          select: PACKAGE_SELECT,
        }),
      ]);
      return {
        vatRate: ctx.rate,
        services: services.map((row): CatalogOption => ({
          kind: 'SERVICE',
          id: row.id,
          name: row.name,
          code: row.code,
          defaultFrequency: row.defaultFrequency,
          currency: this.currencyOf(row.prices, ctx),
          prices: this.toPrices(toStoredPrices(row.prices), ctx),
          description: row.description,
          lines: null,
        })),
        packages: packages.map((row): CatalogOption => ({
          kind: 'PACKAGE',
          id: row.id,
          name: row.name,
          code: null,
          defaultFrequency: null,
          currency: this.currencyOf(row.prices, ctx),
          prices: this.toPrices(toStoredPrices(row.prices), ctx),
          description: null,
          lines: row.services.map((line) => ({
            name: line.service.name,
            included: line.included,
            note: line.note,
          })),
        })),
      };
    } catch (error) {
      throw await this.fail('options', error, MSG_LOAD_FAILED, {
        kind: 'SERVICE',
        companyId,
        foreignKey: 'in-use',
      });
    }
  }

  /**
   * Current names and archived flags of linked items, for deal reads: one
   * query per kind for a whole page. Filters on the company, so another
   * tenant's item is never returned.
   */
  async refs(
    companyId: string,
    ids: { serviceIds: readonly string[]; packageIds: readonly string[] },
    db: Pick<Db, 'service' | 'servicePackage'> = this.prisma,
  ): Promise<CatalogRefs> {
    const [services, packages] = await Promise.all([
      ids.serviceIds.length === 0
        ? []
        : db.service.findMany({
            where: { companyId, id: { in: [...ids.serviceIds] } },
            select: { id: true, name: true, archivedAt: true },
          }),
      ids.packageIds.length === 0
        ? []
        : db.servicePackage.findMany({
            where: { companyId, id: { in: [...ids.packageIds] } },
            select: { id: true, name: true, archivedAt: true },
          }),
    ]);
    return {
      services: new Map(
        services.map((row) => [
          row.id,
          {
            kind: 'SERVICE' as const,
            name: row.name,
            archived: row.archivedAt !== null,
          },
        ]),
      ),
      packages: new Map(
        packages.map((row) => [
          row.id,
          {
            kind: 'PACKAGE' as const,
            name: row.name,
            archived: row.archivedAt !== null,
          },
        ]),
      ),
    };
  }

  /**
   * For a deal write, inside its transaction after the deal's own lock:
   * share-locks the item so a delete or archive cannot slip in. 400 on the
   * deal field when it is missing (or another company's) or newly picked while
   * archived; an item the deal already links to may stay archived.
   */
  async lockPickable(
    tx: Pick<Db, '$queryRaw'>,
    companyId: string,
    target: CatalogLink,
    current: CatalogLink | null,
  ): Promise<{ name: string }> {
    const table = Prisma.raw(
      target.kind === 'SERVICE' ? '"Service"' : '"ServicePackage"',
    );
    const [row] = await tx.$queryRaw<
      { archivedAt: Date | null; name: string }[]
    >`
      SELECT "archivedAt", "name" FROM ${table}
      WHERE "id" = ${target.id}::uuid AND "companyId" = ${companyId}::uuid
      FOR SHARE`;
    assertPickable(row ?? null, target, current);
    // assertPickable throws on a missing row, so it exists here.
    return { name: row?.name ?? '' };
  }

  /**
   * Onboarding (plan 21, 5.4): the services a client setup suggests from an
   * accepted quotation's lines. A service line gives that service; a package
   * line gives the package's included services. Archived services are left
   * out. Order follows the lines, duplicates are dropped (a service chosen on
   * its own line wins over the same service inside a package).
   */
  async suggestServices(
    db: Pick<Db, 'service' | 'servicePackage'>,
    companyId: string,
    lines: readonly {
      serviceId: string | null;
      packageId: string | null;
    }[],
  ): Promise<ClientServiceSuggestion[]> {
    const serviceIds = [
      ...new Set(
        lines.flatMap((line) => (line.serviceId ? [line.serviceId] : [])),
      ),
    ];
    const packageIds = [
      ...new Set(
        lines.flatMap((line) => (line.packageId ? [line.packageId] : [])),
      ),
    ];
    const [services, packages] = await Promise.all([
      serviceIds.length === 0
        ? []
        : db.service.findMany({
            where: { companyId, id: { in: serviceIds }, archivedAt: null },
            select: { id: true, name: true, defaultFrequency: true },
          }),
      packageIds.length === 0
        ? []
        : db.servicePackage.findMany({
            where: { companyId, id: { in: packageIds } },
            select: {
              id: true,
              name: true,
              services: {
                where: { included: true },
                orderBy: { position: 'asc' },
                select: {
                  service: {
                    select: {
                      id: true,
                      name: true,
                      defaultFrequency: true,
                      archivedAt: true,
                    },
                  },
                },
              },
            },
          }),
    ]);
    const byService = new Map(services.map((row) => [row.id, row]));
    const byPackage = new Map(packages.map((row) => [row.id, row]));
    const out = new Map<string, ClientServiceSuggestion>();
    for (const line of lines) {
      if (line.serviceId === null) continue;
      const row = byService.get(line.serviceId);
      if (row === undefined) continue;
      out.set(row.id, {
        serviceId: row.id,
        name: row.name,
        frequency: row.defaultFrequency,
        fromPackage: null,
      });
    }
    for (const line of lines) {
      if (line.packageId === null) continue;
      const pack = byPackage.get(line.packageId);
      if (pack === undefined) continue;
      for (const entry of pack.services) {
        const service = entry.service;
        if (service.archivedAt !== null || out.has(service.id)) continue;
        out.set(service.id, {
          serviceId: service.id,
          name: service.name,
          frequency: service.defaultFrequency,
          fromPackage: pack.name,
        });
      }
    }
    return [...out.values()];
  }

  /**
   * Onboarding (plan 21, 5.6), inside the setup transaction: share-locks the
   * chosen services in id order, so a delete or archive cannot slip in. 400 on
   * `services` when one is missing, belongs to another company or is newly
   * chosen while archived; a service the setup already has may stay archived.
   */
  async lockForClient(
    tx: Pick<Db, '$queryRaw'>,
    companyId: string,
    serviceIds: readonly string[],
    current: readonly string[],
  ): Promise<void> {
    if (serviceIds.length === 0) return;
    const ids = [...new Set(serviceIds)].sort();
    const rows = await tx.$queryRaw<{ id: string; archivedAt: Date | null }[]>`
      SELECT "id"::text AS "id", "archivedAt" FROM "Service"
      WHERE "companyId" = ${companyId}::uuid
        AND "id" IN (${Prisma.join(ids.map((id) => Prisma.sql`${id}::uuid`))})
      ORDER BY "id" FOR SHARE`;
    const found = new Map(rows.map((row) => [row.id, row]));
    for (const id of ids) {
      const row = found.get(id);
      if (
        row === undefined ||
        (row.archivedAt !== null && !current.includes(id))
      ) {
        throw fieldError('services', MSG_CLIENT_SERVICE_GONE);
      }
    }
  }

  /**
   * Adding a service to an active client (plan 24, 5.8): share-locks the
   * service so it cannot be archived meanwhile; 400 on `serviceId` when it is
   * gone or archived.
   */
  async lockServiceForAdd(
    tx: Pick<Db, '$queryRaw'>,
    companyId: string,
    serviceId: string,
  ): Promise<void> {
    const [row] = await tx.$queryRaw<{ archivedAt: Date | null }[]>`
      SELECT "archivedAt" FROM "Service"
      WHERE "id" = ${serviceId}::uuid AND "companyId" = ${companyId}::uuid
      FOR SHARE`;
    if (row === undefined || row.archivedAt !== null) {
      throw fieldError('serviceId', 'This service is no longer offered');
    }
  }

  /** Current names of the given services in the caller's company (export About sheet). */
  async namesByIds(
    user: AuthUser,
    ids: readonly string[],
  ): Promise<Map<string, string>> {
    return this.serviceNames(this.prisma, user.companyId, ids);
  }

  /** Names for the services of a setup, one query. */
  async serviceNames(
    db: Pick<Db, 'service'>,
    companyId: string,
    ids: readonly string[],
  ): Promise<Map<string, string>> {
    if (ids.length === 0) return new Map();
    const rows = await db.service.findMany({
      where: { companyId, id: { in: [...ids] } },
      select: { id: true, name: true },
    });
    return new Map(rows.map((row) => [row.id, row.name]));
  }

  /**
   * Inside the quotation transaction, after `lockPickable`: the name,
   * description and package contents a new quotation line copies (plan 19,
   * 4.4). One query per kind, filtered on the company. Quotations never read
   * catalog tables.
   */
  async snapshot(
    tx: Pick<Db, 'service' | 'servicePackage'>,
    companyId: string,
    links: { serviceIds: readonly string[]; packageIds: readonly string[] },
  ): Promise<CatalogSnapshots> {
    const [services, packages] = await Promise.all([
      links.serviceIds.length === 0
        ? []
        : tx.service.findMany({
            where: { companyId, id: { in: [...links.serviceIds] } },
            select: { id: true, name: true, description: true },
          }),
      links.packageIds.length === 0
        ? []
        : tx.servicePackage.findMany({
            where: { companyId, id: { in: [...links.packageIds] } },
            select: {
              id: true,
              name: true,
              services: {
                orderBy: { position: 'asc' },
                select: {
                  included: true,
                  note: true,
                  service: { select: { name: true } },
                },
              },
            },
          }),
    ]);
    return {
      services: new Map(
        services.map((row) => [
          row.id,
          { name: row.name, description: row.description, includes: null },
        ]),
      ),
      packages: new Map(
        packages.map((row) => [
          row.id,
          {
            name: row.name,
            description: null,
            includes: row.services.map((line) => ({
              name: line.service.name,
              included: line.included,
              note: line.note,
            })),
          },
        ]),
      ),
    };
  }

  /**
   * Active packages in the order given, for a quotation's Packages section
   * (plan 19a, 5.1): name, tagline, included lines and the price for the
   * interval and currency (null when there is none). Archived and unknown
   * ones are left out.
   */
  async packageSnapshots(
    tx: Pick<Db, 'servicePackage'>,
    companyId: string,
    packageIds: readonly string[],
    interval: BillingInterval,
    currency: string,
  ): Promise<PackageSnapshot[]> {
    if (packageIds.length === 0) return [];
    const rows = await tx.servicePackage.findMany({
      where: { companyId, id: { in: [...packageIds] }, archivedAt: null },
      select: {
        id: true,
        name: true,
        tagline: true,
        prices: {
          where: { interval, currency },
          select: { amount: true },
        },
        services: {
          orderBy: { position: 'asc' },
          select: {
            included: true,
            note: true,
            service: { select: { name: true } },
          },
        },
      },
    });
    const byId = new Map(rows.map((row) => [row.id, row]));
    const places = currencyDecimals(currency) ?? 2;
    return packageIds.flatMap((id): PackageSnapshot[] => {
      const row = byId.get(id);
      if (row === undefined) return [];
      const price = row.prices[0];
      return [
        {
          id: row.id,
          name: row.name,
          tagline: row.tagline,
          lines: row.services.map((line) => ({
            name: line.service.name,
            included: line.included,
            note: line.note,
          })),
          price:
            price === undefined
              ? null
              : money(price.amount.toFixed(places), currency),
        },
      ];
    });
  }

  /** Pure preview for the price form: reads no catalog row, writes nothing. */
  async previewVat(
    user: AuthUser,
    dto: CatalogVatSplitDto,
  ): Promise<VatSplitResult> {
    try {
      const rate = await this.settings.vatRate(user.companyId);
      const lines = dto.lines.map((line) => {
        const amount = normalizeAmount(line.amount);
        assertAmountFits(amount, dto.currency, 'lines');
        return splitVat(amount, line.vatMode, rate, dto.currency);
      });
      return { vatRate: rate, lines };
    } catch (error) {
      throw await this.fail(
        'previewVat',
        error,
        MSG_LOAD_FAILED,
        this.ctx(user, 'SERVICE'),
      );
    }
  }

  // --- services: writes ------------------------------------------------------

  async createService(
    user: AuthUser,
    dto: CreateServiceDto,
  ): Promise<ServiceItem> {
    try {
      const item = await this.write(user, true, async (tx) => {
        const options = await this.settings.currencies(user.companyId, tx);
        const currency = dto.currency ?? options.default;
        if (!options.active.includes(currency)) {
          throw fieldError('currency', MSG_CURRENCY_INACTIVE);
        }
        const prices = buildPrices(dto.prices ?? [], currency);
        const where = { companyId: user.companyId, archivedAt: null };
        if ((await tx.service.count({ where })) >= CATALOG_SERVICES_MAX) {
          throw new ConflictException(MSG_LIMIT.SERVICE);
        }
        const last = await tx.service.aggregate({
          where,
          _max: { position: true },
        });
        const row = await tx.service.create({
          data: {
            companyId: user.companyId,
            name: dto.name,
            normalizedName: normalizeTagName(dto.name),
            code: dto.code ?? null,
            description: dto.description ?? null,
            defaultFrequency: dto.defaultFrequency,
            dueMonthsAfter: dto.dueMonthsAfter ?? 0,
            dueDaysAfter: dto.dueDaysAfter ?? 0,
            position: (last._max.position ?? -1) + 1,
            createdById: user.id,
            prices: {
              create: prices.map((price) => ({
                companyId: user.companyId,
                ...price,
              })),
            },
          },
          select: SERVICE_SELECT,
        });
        await this.audit.record(tx, user, [
          {
            action: 'service.created',
            entityId: row.id,
            after: this.serviceValues(row),
          },
        ]);
        return this.readService(tx, user, row.id);
      });
      this.logger.log(
        `[catalog:createService] actor=${user.id} service=${item.id}`,
      );
      return item;
    } catch (error) {
      throw await this.fail(
        'createService',
        error,
        MSG_SAVE_FAILED,
        this.ctx(user, 'SERVICE', 'in-use', dto.name),
      );
    }
  }

  async updateService(
    user: AuthUser,
    id: string,
    dto: UpdateServiceDto,
  ): Promise<ServiceItem> {
    const { version, ...fields } = dto;
    if (Object.values(fields).every((value) => value === undefined)) {
      throw new BadRequestException(MSG_EMPTY_UPDATE);
    }
    try {
      const result = await this.write(user, false, async (tx) => {
        await this.lockRow(tx, user, 'SERVICE', id);
        const existing = await tx.service.findFirst({
          where: { id, companyId: user.companyId },
          select: SERVICE_SELECT,
        });
        if (!existing) throw new NotFoundException(MSG_NOT_FOUND.SERVICE);
        if (existing.version !== version) {
          throw new ConflictException(MSG_CHANGED.SERVICE);
        }
        if (existing.archivedAt !== null) {
          throw new ConflictException(MSG_ARCHIVED_EDIT);
        }

        const options = await this.settings.currencies(user.companyId, tx);
        const stored = toStoredPrices(existing.prices);
        const storedCurrency = stored[0]?.currency ?? options.default;
        const currency = dto.currency ?? storedCurrency;
        if (
          dto.currency !== undefined &&
          dto.currency !== storedCurrency &&
          !options.active.includes(dto.currency)
        ) {
          throw fieldError('currency', MSG_CURRENCY_INACTIVE);
        }
        // Prices sent replace all; otherwise the stored ones move to the new currency.
        const wanted = buildPrices(
          dto.prices ?? stored.map((price) => ({ ...price })),
          currency,
        );
        const diff = diffPrices(stored, wanted);

        const before: Partial<ServiceValues> = {};
        const after: Partial<ServiceValues> = {};
        const data: Prisma.ServiceUpdateInput = {};
        if (dto.name !== undefined && dto.name !== existing.name) {
          data.name = dto.name;
          data.normalizedName = normalizeTagName(dto.name);
          before.name = existing.name;
          after.name = dto.name;
        }
        if (dto.code !== undefined && dto.code !== existing.code) {
          data.code = dto.code;
          before.code = existing.code;
          after.code = dto.code;
        }
        if (
          dto.description !== undefined &&
          dto.description !== existing.description
        ) {
          data.description = dto.description;
          before.description = existing.description;
          after.description = dto.description;
        }
        if (
          dto.defaultFrequency !== undefined &&
          dto.defaultFrequency !== existing.defaultFrequency
        ) {
          data.defaultFrequency = dto.defaultFrequency;
          before.defaultFrequency = existing.defaultFrequency;
          after.defaultFrequency = dto.defaultFrequency;
        }
        // Plan 24: the due rule is kept as a pair in the audit row.
        const months = dto.dueMonthsAfter ?? existing.dueMonthsAfter;
        const days = dto.dueDaysAfter ?? existing.dueDaysAfter;
        if (
          months !== existing.dueMonthsAfter ||
          days !== existing.dueDaysAfter
        ) {
          data.dueMonthsAfter = months;
          data.dueDaysAfter = days;
          before.dueMonthsAfter = existing.dueMonthsAfter;
          before.dueDaysAfter = existing.dueDaysAfter;
          after.dueMonthsAfter = months;
          after.dueDaysAfter = days;
        }
        const pricesChanged = hasPriceChanges(diff);
        if (pricesChanged) {
          before.prices = priceValues(stored);
          after.prices = priceValues(wanted);
        }
        const changed = Object.keys(after);
        if (changed.length === 0)
          throw new BadRequestException(MSG_EMPTY_UPDATE);

        await tx.service.update({
          where: { id, companyId: user.companyId },
          data: { ...data, version: { increment: 1 } },
          select: { id: true },
        });
        if (pricesChanged) {
          await this.writeServicePrices(tx, user, id, diff);
        }
        await this.audit.record(tx, user, [
          { action: 'service.updated', entityId: id, before, after },
        ]);
        return changed;
      });
      if (result.length > 0) {
        this.logger.log(
          `[catalog:updateService] actor=${user.id} service=${id} changes=${result.join(',')}`,
        );
      }
      return await this.readService(this.prisma, user, id);
    } catch (error) {
      throw await this.fail(
        'updateService',
        error,
        MSG_SAVE_FAILED,
        this.ctx(user, 'SERVICE', 'in-use', dto.name),
      );
    }
  }

  archiveService(user: AuthUser, id: string): Promise<ServiceItem> {
    return this.setServiceArchived(user, id, true);
  }

  unarchiveService(user: AuthUser, id: string): Promise<ServiceItem> {
    return this.setServiceArchived(user, id, false);
  }

  async orderServices(
    user: AuthUser,
    dto: OrderServicesDto,
  ): Promise<Paginated<ServiceItem>> {
    const ids = dto.ids.map((id) => id.toLowerCase());
    try {
      const page = await this.write(user, true, async (tx) => {
        const stored = await tx.service.findMany({
          where: { companyId: user.companyId, archivedAt: null },
          select: { id: true },
        });
        this.assertSameIds(stored, ids);
        await tx.$executeRaw`
          UPDATE "Service" AS s SET "position" = o."ord" - 1, "updatedAt" = now()
          FROM unnest(ARRAY[${Prisma.join(ids.map((id) => Prisma.sql`${id}::uuid`))}]::uuid[])
            WITH ORDINALITY AS o("id", "ord")
          WHERE s."id" = o."id" AND s."companyId" = ${user.companyId}::uuid
            AND s."position" IS DISTINCT FROM (o."ord" - 1)`;
        return this.servicePage(tx, user, false);
      });
      this.logger.log(
        `[catalog:orderServices] actor=${user.id} count=${ids.length}`,
      );
      return page;
    } catch (error) {
      throw await this.fail(
        'orderServices',
        error,
        MSG_SAVE_FAILED,
        this.ctx(user, 'SERVICE'),
      );
    }
  }

  async deleteService(user: AuthUser, id: string): Promise<{ id: string }> {
    try {
      await this.write(user, false, async (tx) => {
        await this.lockRow(tx, user, 'SERVICE', id);
        const existing = await tx.service.findFirst({
          where: { id, companyId: user.companyId },
          select: SERVICE_SELECT,
        });
        if (!existing) throw new NotFoundException(MSG_NOT_FOUND.SERVICE);

        const lines = await tx.packageService.findMany({
          where: { serviceId: id, companyId: user.companyId },
          select: { package: { select: { name: true } } },
        });
        if (lines.length > 0) {
          const names = lines
            .map((line) => line.package.name)
            .sort((a, b) => a.localeCompare(b));
          throw new ConflictException(
            `This service is in ${listNames(names)}. Remove it from them first, or archive it`,
          );
        }
        await this.assertUnused(
          tx,
          user.companyId,
          { serviceIds: [id], packageIds: [] },
          'SERVICE',
          id,
        );
        await tx.service.delete({ where: { id, companyId: user.companyId } });
        await this.audit.record(tx, user, [
          {
            action: 'service.deleted',
            entityId: id,
            before: this.serviceValues(existing),
          },
        ]);
      });
      this.logger.log(`[catalog:deleteService] actor=${user.id} service=${id}`);
      return { id };
    } catch (error) {
      throw await this.fail(
        'deleteService',
        error,
        MSG_SAVE_FAILED,
        this.ctx(user, 'SERVICE'),
      );
    }
  }

  // --- packages: writes ------------------------------------------------------

  async createPackage(
    user: AuthUser,
    dto: CreatePackageDto,
  ): Promise<ServicePackageItem> {
    try {
      const item = await this.write(user, true, async (tx) => {
        const options = await this.settings.currencies(user.companyId, tx);
        const currency = dto.currency ?? options.default;
        if (!options.active.includes(currency)) {
          throw fieldError('currency', MSG_CURRENCY_INACTIVE);
        }
        const prices = buildPrices(dto.prices ?? [], currency);
        const lines = this.linesOf(dto);
        const where = { companyId: user.companyId, archivedAt: null };
        if (
          (await tx.servicePackage.count({ where })) >= CATALOG_PACKAGES_MAX
        ) {
          throw new ConflictException(MSG_LIMIT.PACKAGE);
        }
        await this.checkLinesLocked(tx, user, lines, new Set());
        const last = await tx.servicePackage.aggregate({
          where,
          _max: { position: true },
        });
        const row = await tx.servicePackage.create({
          data: {
            companyId: user.companyId,
            name: dto.name,
            normalizedName: normalizeTagName(dto.name),
            tagline: dto.tagline ?? null,
            position: (last._max.position ?? -1) + 1,
            createdById: user.id,
            prices: {
              create: prices.map((price) => ({
                companyId: user.companyId,
                ...price,
              })),
            },
            services: {
              create: lines.map((line, index) => ({
                companyId: user.companyId,
                serviceId: line.serviceId,
                included: line.included,
                note: line.note,
                position: index,
              })),
            },
          },
          select: PACKAGE_SELECT,
        });
        await this.audit.record(tx, user, [
          {
            action: 'servicepackage.created',
            entityId: row.id,
            after: this.packageValues(row),
          },
        ]);
        return this.readPackage(tx, user, row.id);
      });
      this.logger.log(
        `[catalog:createPackage] actor=${user.id} package=${item.id}`,
      );
      return item;
    } catch (error) {
      throw await this.fail(
        'createPackage',
        error,
        MSG_SAVE_FAILED,
        this.ctx(user, 'PACKAGE', 'lines', dto.name),
      );
    }
  }

  async updatePackage(
    user: AuthUser,
    id: string,
    dto: UpdatePackageDto,
  ): Promise<ServicePackageItem> {
    const { version, ...fields } = dto;
    if (Object.values(fields).every((value) => value === undefined)) {
      throw new BadRequestException(MSG_EMPTY_UPDATE);
    }
    try {
      const result = await this.write(user, false, async (tx) => {
        await this.lockRow(tx, user, 'PACKAGE', id);
        const existing = await tx.servicePackage.findFirst({
          where: { id, companyId: user.companyId },
          select: PACKAGE_SELECT,
        });
        if (!existing) throw new NotFoundException(MSG_NOT_FOUND.PACKAGE);
        if (existing.version !== version) {
          throw new ConflictException(MSG_CHANGED.PACKAGE);
        }
        if (existing.archivedAt !== null) {
          throw new ConflictException(MSG_ARCHIVED_EDIT);
        }

        const options = await this.settings.currencies(user.companyId, tx);
        const stored = toStoredPrices(existing.prices);
        const storedCurrency = stored[0]?.currency ?? options.default;
        const currency = dto.currency ?? storedCurrency;
        if (
          dto.currency !== undefined &&
          dto.currency !== storedCurrency &&
          !options.active.includes(dto.currency)
        ) {
          throw fieldError('currency', MSG_CURRENCY_INACTIVE);
        }
        const wanted = buildPrices(
          dto.prices ?? stored.map((price) => ({ ...price })),
          currency,
        );
        const diff = diffPrices(stored, wanted);

        const storedLines = this.storedLines(existing);
        const wantedLines =
          dto.services === undefined ? storedLines : this.linesOf(dto);
        const linesChanged = !sameLines(storedLines, wantedLines);
        if (linesChanged) {
          await this.checkLinesLocked(
            tx,
            user,
            wantedLines,
            new Set(storedLines.map((line) => line.serviceId)),
          );
        }

        const before: Partial<ServicePackageValues> = {};
        const after: Partial<ServicePackageValues> = {};
        const data: Prisma.ServicePackageUpdateInput = {};
        if (dto.name !== undefined && dto.name !== existing.name) {
          data.name = dto.name;
          data.normalizedName = normalizeTagName(dto.name);
          before.name = existing.name;
          after.name = dto.name;
        }
        if (dto.tagline !== undefined && dto.tagline !== existing.tagline) {
          data.tagline = dto.tagline;
          before.tagline = existing.tagline;
          after.tagline = dto.tagline;
        }
        const pricesChanged = hasPriceChanges(diff);
        if (pricesChanged) {
          before.prices = priceValues(stored);
          after.prices = priceValues(wanted);
        }
        if (linesChanged) {
          before.lines = this.lineValues(storedLines);
          after.lines = this.lineValues(wantedLines);
        }
        const changed = Object.keys(after);
        if (changed.length === 0)
          throw new BadRequestException(MSG_EMPTY_UPDATE);

        await tx.servicePackage.update({
          where: { id, companyId: user.companyId },
          data: { ...data, version: { increment: 1 } },
          select: { id: true },
        });
        if (pricesChanged) await this.writePackagePrices(tx, user, id, diff);
        if (linesChanged) {
          await this.writePackageLines(tx, user, id, wantedLines);
        }
        await this.audit.record(tx, user, [
          { action: 'servicepackage.updated', entityId: id, before, after },
        ]);
        return changed;
      });
      if (result.length > 0) {
        this.logger.log(
          `[catalog:updatePackage] actor=${user.id} package=${id} changes=${result.join(',')}`,
        );
      }
      return await this.readPackage(this.prisma, user, id);
    } catch (error) {
      throw await this.fail(
        'updatePackage',
        error,
        MSG_SAVE_FAILED,
        this.ctx(user, 'PACKAGE', 'lines', dto.name),
      );
    }
  }

  archivePackage(user: AuthUser, id: string): Promise<ServicePackageItem> {
    return this.setPackageArchived(user, id, true);
  }

  unarchivePackage(user: AuthUser, id: string): Promise<ServicePackageItem> {
    return this.setPackageArchived(user, id, false);
  }

  async orderPackages(
    user: AuthUser,
    dto: OrderPackagesDto,
  ): Promise<Paginated<ServicePackageItem>> {
    const ids = dto.ids.map((id) => id.toLowerCase());
    try {
      const page = await this.write(user, true, async (tx) => {
        const stored = await tx.servicePackage.findMany({
          where: { companyId: user.companyId, archivedAt: null },
          select: { id: true },
        });
        this.assertSameIds(stored, ids);
        await tx.$executeRaw`
          UPDATE "ServicePackage" AS s SET "position" = o."ord" - 1, "updatedAt" = now()
          FROM unnest(ARRAY[${Prisma.join(ids.map((id) => Prisma.sql`${id}::uuid`))}]::uuid[])
            WITH ORDINALITY AS o("id", "ord")
          WHERE s."id" = o."id" AND s."companyId" = ${user.companyId}::uuid
            AND s."position" IS DISTINCT FROM (o."ord" - 1)`;
        return this.packagePage(tx, user, false);
      });
      this.logger.log(
        `[catalog:orderPackages] actor=${user.id} count=${ids.length}`,
      );
      return page;
    } catch (error) {
      throw await this.fail(
        'orderPackages',
        error,
        MSG_SAVE_FAILED,
        this.ctx(user, 'PACKAGE'),
      );
    }
  }

  async deletePackage(user: AuthUser, id: string): Promise<{ id: string }> {
    try {
      await this.write(user, false, async (tx) => {
        await this.lockRow(tx, user, 'PACKAGE', id);
        const existing = await tx.servicePackage.findFirst({
          where: { id, companyId: user.companyId },
          select: PACKAGE_SELECT,
        });
        if (!existing) throw new NotFoundException(MSG_NOT_FOUND.PACKAGE);
        await this.assertUnused(
          tx,
          user.companyId,
          { serviceIds: [], packageIds: [id] },
          'PACKAGE',
          id,
        );
        await tx.servicePackage.delete({
          where: { id, companyId: user.companyId },
        });
        await this.audit.record(tx, user, [
          {
            action: 'servicepackage.deleted',
            entityId: id,
            before: this.packageValues(existing),
          },
        ]);
      });
      this.logger.log(`[catalog:deletePackage] actor=${user.id} package=${id}`);
      return { id };
    } catch (error) {
      throw await this.fail(
        'deletePackage',
        error,
        MSG_SAVE_FAILED,
        this.ctx(user, 'PACKAGE'),
      );
    }
  }

  // --- archive ---------------------------------------------------------------

  private async setServiceArchived(
    user: AuthUser,
    id: string,
    archive: boolean,
  ): Promise<ServiceItem> {
    const method = archive ? 'archiveService' : 'unarchiveService';
    try {
      const changed = await this.write(user, !archive, async (tx) => {
        await this.lockRow(tx, user, 'SERVICE', id);
        const existing = await tx.service.findFirst({
          where: { id, companyId: user.companyId },
          select: { archivedAt: true },
        });
        if (!existing) throw new NotFoundException(MSG_NOT_FOUND.SERVICE);
        if ((existing.archivedAt !== null) === archive) return false;
        const data: Prisma.ServiceUpdateInput = {
          archivedAt: archive ? new Date() : null,
          version: { increment: 1 },
        };
        if (!archive) {
          const where = { companyId: user.companyId, archivedAt: null };
          if ((await tx.service.count({ where })) >= CATALOG_SERVICES_MAX) {
            throw new ConflictException(MSG_LIMIT.SERVICE);
          }
          const last = await tx.service.aggregate({
            where,
            _max: { position: true },
          });
          data.position = (last._max.position ?? -1) + 1;
        }
        await tx.service.update({
          where: { id, companyId: user.companyId },
          data,
          select: { id: true },
        });
        await this.audit.record(tx, user, [
          {
            action: archive ? 'service.archived' : 'service.unarchived',
            entityId: id,
          },
        ]);
        return true;
      });
      if (changed) {
        this.logger.log(`[catalog:${method}] actor=${user.id} service=${id}`);
      }
      return await this.readService(this.prisma, user, id);
    } catch (error) {
      throw await this.fail(
        method,
        error,
        MSG_SAVE_FAILED,
        this.ctx(user, 'SERVICE'),
      );
    }
  }

  private async setPackageArchived(
    user: AuthUser,
    id: string,
    archive: boolean,
  ): Promise<ServicePackageItem> {
    const method = archive ? 'archivePackage' : 'unarchivePackage';
    try {
      const changed = await this.write(user, !archive, async (tx) => {
        await this.lockRow(tx, user, 'PACKAGE', id);
        const existing = await tx.servicePackage.findFirst({
          where: { id, companyId: user.companyId },
          select: { archivedAt: true },
        });
        if (!existing) throw new NotFoundException(MSG_NOT_FOUND.PACKAGE);
        if ((existing.archivedAt !== null) === archive) return false;
        const data: Prisma.ServicePackageUpdateInput = {
          archivedAt: archive ? new Date() : null,
          version: { increment: 1 },
        };
        if (!archive) {
          const where = { companyId: user.companyId, archivedAt: null };
          if (
            (await tx.servicePackage.count({ where })) >= CATALOG_PACKAGES_MAX
          ) {
            throw new ConflictException(MSG_LIMIT.PACKAGE);
          }
          const last = await tx.servicePackage.aggregate({
            where,
            _max: { position: true },
          });
          data.position = (last._max.position ?? -1) + 1;
        }
        await tx.servicePackage.update({
          where: { id, companyId: user.companyId },
          data,
          select: { id: true },
        });
        await this.audit.record(tx, user, [
          {
            action: archive
              ? 'servicepackage.archived'
              : 'servicepackage.unarchived',
            entityId: id,
          },
        ]);
        return true;
      });
      if (changed) {
        this.logger.log(`[catalog:${method}] actor=${user.id} package=${id}`);
      }
      return await this.readPackage(this.prisma, user, id);
    } catch (error) {
      throw await this.fail(
        method,
        error,
        MSG_SAVE_FAILED,
        this.ctx(user, 'PACKAGE'),
      );
    }
  }

  // --- helpers: transactions and locks ---------------------------------------

  /**
   * One transaction with the audit row inside it; one retry after a deadlock.
   * `companyLock` takes the per-company advisory lock first (create, reorder,
   * unarchive), which comes before every row lock.
   */
  private async write<T>(
    user: AuthUser,
    companyLock: boolean,
    operation: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    const run = (): Promise<T> =>
      this.prisma.$transaction(async (tx) => {
        if (companyLock) {
          await lockCompany(tx, `${user.companyId}:catalog`);
        }
        return operation(tx);
      }, DEFAULT_TX_OPTIONS);
    try {
      return await run();
    } catch (error) {
      if (!isDeadlock(error)) throw error;
      return await run();
    }
  }

  /** FOR UPDATE on one item of the user's company; 404 otherwise. */
  private async lockRow(
    tx: Db,
    user: AuthUser,
    kind: CatalogKind,
    id: string,
  ): Promise<void> {
    const table = Prisma.raw(
      kind === 'SERVICE' ? '"Service"' : '"ServicePackage"',
    );
    const rows = await tx.$queryRaw<{ id: string }[]>`
      SELECT "id"::text AS "id" FROM ${table}
      WHERE "id" = ${id}::uuid AND "companyId" = ${user.companyId}::uuid
      FOR UPDATE`;
    if (rows.length === 0) throw new NotFoundException(MSG_NOT_FOUND[kind]);
  }

  private assertSameIds(
    stored: readonly { id: string }[],
    ids: readonly string[],
  ): void {
    const storedIds = new Set(stored.map((row) => row.id));
    if (
      new Set(ids).size !== ids.length ||
      storedIds.size !== ids.length ||
      ids.some((id) => !storedIds.has(id))
    ) {
      throw new ConflictException(MSG_ORDER_STALE);
    }
  }

  /** Counts every registered use; refuses with the plan's messages when any. */
  private async assertUnused(
    tx: Db,
    companyId: string,
    ids: CatalogUsageIds,
    kind: CatalogKind,
    id: string,
  ): Promise<void> {
    const result = await this.usage.countAll(tx, companyId, ids);
    const deals = this.usageOf(result, 'deals', kind, id);
    if (deals > 0) {
      throw new ConflictException(
        `This ${kind === 'SERVICE' ? 'service' : 'package'} is on ${plural(deals, 'deal')}. Archive it instead`,
      );
    }
    const quotations = this.usageOf(result, 'quotations', kind, id);
    if (quotations > 0) {
      throw new ConflictException(
        `This ${kind === 'SERVICE' ? 'service' : 'package'} is on ${plural(quotations, 'quotation')}. Archive it instead`,
      );
    }
    const proformas = this.usageOf(result, 'proformas', kind, id);
    if (proformas > 0) {
      throw new ConflictException(
        `This ${kind === 'SERVICE' ? 'service' : 'package'} is on ${plural(proformas, 'proforma')}. Archive it instead`,
      );
    }
    const clients = this.usageOf(result, 'clientServices', kind, id);
    if (clients > 0) {
      throw new ConflictException(
        `This service is on ${plural(clients, 'client')}. Archive it instead`,
      );
    }
    if (this.otherUses(result, kind, id) > 0) {
      throw new ConflictException(MSG_IN_USE);
    }
  }

  private usageOf(
    result: CatalogUsageResult,
    key: string,
    kind: CatalogKind,
    id: string,
  ): number {
    const counts = result.get(key);
    if (!counts) return 0;
    return (
      (kind === 'SERVICE' ? counts.services : counts.packages).get(id) ?? 0
    );
  }

  /** Uses by every registered counter except deals, quotations, proformas and client services, which have their own words (rules later). */
  private otherUses(
    result: CatalogUsageResult,
    kind: CatalogKind,
    id: string,
  ): number {
    let total = 0;
    for (const key of result.keys()) {
      if (
        key !== 'deals' &&
        key !== 'quotations' &&
        key !== 'proformas' &&
        key !== 'clientServices'
      ) {
        total += this.usageOf(result, key, kind, id);
      }
    }
    return total;
  }

  // --- helpers: prices and lines ---------------------------------------------

  private async writeServicePrices(
    tx: Db,
    user: AuthUser,
    serviceId: string,
    diff: PriceDiff,
  ): Promise<void> {
    const base = { companyId: user.companyId, serviceId };
    if (diff.remove.length > 0) {
      await tx.servicePrice.deleteMany({
        where: { ...base, interval: { in: diff.remove } },
      });
    }
    for (const price of diff.update) {
      await tx.servicePrice.updateMany({
        where: { ...base, interval: price.interval },
        data: {
          currency: price.currency,
          amount: price.amount,
          vatMode: price.vatMode,
        },
      });
    }
    if (diff.insert.length > 0) {
      await tx.servicePrice.createMany({
        data: diff.insert.map((price) => ({ ...base, ...price })),
      });
    }
  }

  private async writePackagePrices(
    tx: Db,
    user: AuthUser,
    packageId: string,
    diff: PriceDiff,
  ): Promise<void> {
    const base = { companyId: user.companyId, packageId };
    if (diff.remove.length > 0) {
      await tx.servicePackagePrice.deleteMany({
        where: { ...base, interval: { in: diff.remove } },
      });
    }
    for (const price of diff.update) {
      await tx.servicePackagePrice.updateMany({
        where: { ...base, interval: price.interval },
        data: {
          currency: price.currency,
          amount: price.amount,
          vatMode: price.vatMode,
        },
      });
    }
    if (diff.insert.length > 0) {
      await tx.servicePackagePrice.createMany({
        data: diff.insert.map((price) => ({ ...base, ...price })),
      });
    }
  }

  private linesOf(dto: {
    services?: { serviceId: string; included: boolean; note?: string | null }[];
  }): LineInput[] {
    return (dto.services ?? []).map((line) => ({
      serviceId: line.serviceId,
      included: line.included,
      note: line.note ?? null,
    }));
  }

  private storedLines(row: PackageRow): LineInput[] {
    return row.services.map((line) => ({
      serviceId: line.serviceId,
      included: line.included,
      note: line.note,
    }));
  }

  private lineValues(lines: readonly LineInput[]): PackageLineValues[] {
    return lines.map(({ serviceId, included, note }) => ({
      serviceId,
      included,
      note,
    }));
  }

  /**
   * Reads the named services of this company under FOR SHARE, in id order, so
   * none can be deleted or archived before the lines are saved, then runs the
   * pure line checks.
   */
  private async checkLinesLocked(
    tx: Db,
    user: AuthUser,
    lines: readonly LineInput[],
    current: ReadonlySet<string>,
  ): Promise<void> {
    const ids = [...new Set(lines.map((line) => line.serviceId))].sort();
    const known = new Map<string, { archived: boolean }>();
    if (ids.length > 0) {
      const rows = await tx.$queryRaw<
        { id: string; archivedAt: Date | null }[]
      >`
        SELECT "id"::text AS "id", "archivedAt" FROM "Service"
        WHERE "companyId" = ${user.companyId}::uuid
          AND "id" IN (${Prisma.join(ids.map((id) => Prisma.sql`${id}::uuid`))})
        ORDER BY "id" FOR SHARE`;
      for (const row of rows) {
        known.set(row.id, { archived: row.archivedAt !== null });
      }
    }
    checkLines(lines, known, current);
  }

  private async writePackageLines(
    tx: Db,
    user: AuthUser,
    packageId: string,
    lines: readonly LineInput[],
  ): Promise<void> {
    const base = { companyId: user.companyId, packageId };
    const existing = await tx.packageService.findMany({
      where: base,
      select: { serviceId: true },
    });
    const have = new Set(existing.map((row) => row.serviceId));
    await tx.packageService.deleteMany({
      where: { ...base, serviceId: { notIn: lines.map((l) => l.serviceId) } },
    });
    for (const [index, line] of lines.entries()) {
      if (!have.has(line.serviceId)) continue;
      await tx.packageService.updateMany({
        where: { ...base, serviceId: line.serviceId },
        data: { included: line.included, note: line.note, position: index },
      });
    }
    const fresh = lines
      .map((line, index) => ({ line, index }))
      .filter(({ line }) => !have.has(line.serviceId));
    if (fresh.length > 0) {
      await tx.packageService.createMany({
        data: fresh.map(({ line, index }) => ({
          ...base,
          serviceId: line.serviceId,
          included: line.included,
          note: line.note,
          position: index,
        })),
      });
    }
  }

  // --- helpers: audit values -------------------------------------------------

  private serviceValues(row: ServiceRow): ServiceValues {
    return {
      name: row.name,
      code: row.code,
      description: row.description,
      defaultFrequency: row.defaultFrequency,
      dueMonthsAfter: row.dueMonthsAfter,
      dueDaysAfter: row.dueDaysAfter,
      prices: priceValues(toStoredPrices(row.prices)),
    };
  }

  private packageValues(row: PackageRow): ServicePackageValues {
    return {
      name: row.name,
      tagline: row.tagline,
      prices: priceValues(toStoredPrices(row.prices)),
      lines: this.lineValues(this.storedLines(row)),
    };
  }

  // --- helpers: reads --------------------------------------------------------

  private async context(db: Db, companyId: string): Promise<Context> {
    const [rate, options] = await Promise.all([
      this.settings.vatRate(companyId, db),
      this.settings.currencies(companyId, db),
    ]);
    return { rate, options };
  }

  private currencyOf(prices: readonly PriceRow[], ctx: Context): string {
    return prices[0]?.currency ?? ctx.options.default;
  }

  private toPrices(
    prices: readonly StoredPrice[],
    ctx: Context,
  ): CatalogPrice[] {
    return prices.map((price) => ({
      ...price,
      split: splitVat(price.amount, price.vatMode, ctx.rate, price.currency),
    }));
  }

  private async countLines(
    db: Db,
    companyId: string,
    serviceIds: readonly string[],
  ): Promise<Map<string, number>> {
    if (serviceIds.length === 0) return new Map();
    const rows = await db.packageService.groupBy({
      by: ['serviceId'],
      where: { companyId, serviceId: { in: [...serviceIds] } },
      _count: { _all: true },
    });
    return new Map(
      rows.map((row) => [
        row.serviceId,
        typeof row._count === 'object' ? (row._count._all ?? 0) : 0,
      ]),
    );
  }

  private async servicePage(
    db: Db,
    user: AuthUser,
    archived: boolean,
  ): Promise<Paginated<ServiceItem>> {
    const rows = await db.service.findMany({
      where: {
        companyId: user.companyId,
        archivedAt: archived ? { not: null } : null,
      },
      orderBy: archived
        ? [{ name: 'asc' }, { id: 'asc' }]
        : [{ position: 'asc' }, { name: 'asc' }, { id: 'asc' }],
      select: SERVICE_SELECT,
    });
    const items = await this.toServiceItems(db, user, rows);
    return {
      items,
      total: items.length,
      page: 1,
      limit: CATALOG_SERVICES_MAX,
    };
  }

  private async packagePage(
    db: Db,
    user: AuthUser,
    archived: boolean,
  ): Promise<Paginated<ServicePackageItem>> {
    const rows = await db.servicePackage.findMany({
      where: {
        companyId: user.companyId,
        archivedAt: archived ? { not: null } : null,
      },
      orderBy: archived
        ? [{ name: 'asc' }, { id: 'asc' }]
        : [{ position: 'asc' }, { name: 'asc' }, { id: 'asc' }],
      select: PACKAGE_SELECT,
    });
    const items = await this.toPackageItems(db, user, rows);
    return {
      items,
      total: items.length,
      page: 1,
      limit: CATALOG_PACKAGES_MAX,
    };
  }

  private async readService(
    db: Db,
    user: AuthUser,
    id: string,
  ): Promise<ServiceItem> {
    const row = await db.service.findFirst({
      where: { id, companyId: user.companyId },
      select: SERVICE_SELECT,
    });
    if (!row) throw new NotFoundException(MSG_NOT_FOUND.SERVICE);
    const [item] = await this.toServiceItems(db, user, [row]);
    if (!item) throw new NotFoundException(MSG_NOT_FOUND.SERVICE);
    return item;
  }

  private async readPackage(
    db: Db,
    user: AuthUser,
    id: string,
  ): Promise<ServicePackageItem> {
    const row = await db.servicePackage.findFirst({
      where: { id, companyId: user.companyId },
      select: PACKAGE_SELECT,
    });
    if (!row) throw new NotFoundException(MSG_NOT_FOUND.PACKAGE);
    const [item] = await this.toPackageItems(db, user, [row]);
    if (!item) throw new NotFoundException(MSG_NOT_FOUND.PACKAGE);
    return item;
  }

  /** One batched usage lookup per list, never per row. */
  private async toServiceItems(
    db: Db,
    user: AuthUser,
    rows: readonly ServiceRow[],
  ): Promise<ServiceItem[]> {
    if (rows.length === 0) return [];
    const ids = rows.map((row) => row.id);
    const [ctx, lines, counted] = await Promise.all([
      this.context(db, user.companyId),
      this.countLines(db, user.companyId, ids),
      this.usage.countAll(db, user.companyId, {
        serviceIds: ids,
        packageIds: [],
      }),
    ]);
    return rows.map((row): ServiceItem => {
      const packages = lines.get(row.id) ?? 0;
      const deals = this.usageOf(counted, 'deals', 'SERVICE', row.id);
      const quotations = this.usageOf(counted, 'quotations', 'SERVICE', row.id);
      const proformas = this.usageOf(counted, 'proformas', 'SERVICE', row.id);
      const clients = this.usageOf(
        counted,
        'clientServices',
        'SERVICE',
        row.id,
      );
      const elsewhere = this.otherUses(counted, 'SERVICE', row.id);
      return {
        id: row.id,
        name: row.name,
        code: row.code,
        description: row.description,
        defaultFrequency: row.defaultFrequency,
        dueMonthsAfter: row.dueMonthsAfter,
        dueDaysAfter: row.dueDaysAfter,
        currency: this.currencyOf(row.prices, ctx),
        prices: this.toPrices(toStoredPrices(row.prices), ctx),
        archivedAt: row.archivedAt?.toISOString() ?? null,
        version: row.version,
        updatedAt: row.updatedAt.toISOString(),
        usage: { packages, deals, quotations, proformas, clients },
        actions: catalogActions(
          user,
          packages + deals + quotations + proformas + clients + elsewhere,
        ),
      };
    });
  }

  private async toPackageItems(
    db: Db,
    user: AuthUser,
    rows: readonly PackageRow[],
  ): Promise<ServicePackageItem[]> {
    if (rows.length === 0) return [];
    const ids = rows.map((row) => row.id);
    const [ctx, counted] = await Promise.all([
      this.context(db, user.companyId),
      this.usage.countAll(db, user.companyId, {
        serviceIds: [],
        packageIds: ids,
      }),
    ]);
    return rows.map((row): ServicePackageItem => {
      const currency = this.currencyOf(row.prices, ctx);
      const deals = this.usageOf(counted, 'deals', 'PACKAGE', row.id);
      const quotations = this.usageOf(counted, 'quotations', 'PACKAGE', row.id);
      const proformas = this.usageOf(counted, 'proformas', 'PACKAGE', row.id);
      const elsewhere = this.otherUses(counted, 'PACKAGE', row.id);
      const services: PackageLine[] = row.services.map((line) => ({
        serviceId: line.serviceId,
        name: line.service.name,
        defaultFrequency: line.service.defaultFrequency,
        archived: line.service.archivedAt !== null,
        included: line.included,
        note: line.note,
      }));
      return {
        id: row.id,
        name: row.name,
        tagline: row.tagline,
        currency,
        prices: this.toPrices(toStoredPrices(row.prices), ctx),
        services,
        separatePrices: separatePrices(
          row.services.map((line) => ({
            included: line.included,
            prices: toStoredPrices(line.service.prices),
          })),
          currency,
          ctx.rate,
        ),
        archivedAt: row.archivedAt?.toISOString() ?? null,
        version: row.version,
        updatedAt: row.updatedAt.toISOString(),
        usage: { deals, quotations, proformas },
        actions: catalogActions(
          user,
          deals + quotations + proformas + elsewhere,
        ),
      };
    });
  }

  // --- helpers: errors -------------------------------------------------------

  private ctx(
    user: AuthUser,
    kind: CatalogKind,
    foreignKey: FailContext['foreignKey'] = 'in-use',
    name?: string,
  ): FailContext {
    return {
      kind,
      companyId: user.companyId,
      normalizedName: name ? normalizeTagName(name) : undefined,
      foreignKey,
    };
  }

  private async fail(
    method: string,
    error: unknown,
    fallbackMessage: string,
    ctx: FailContext,
  ): Promise<HttpException> {
    if (error instanceof HttpException) return error;
    if (hasCode(error, 'P2002')) {
      return this.uniqueConflict(method, error, ctx);
    }
    if (isForeignKeyViolation(error)) {
      if (ctx.foreignKey === 'lines') {
        return fieldError('services', MSG_LINE_SERVICE_GONE);
      }
      return new ConflictException(MSG_IN_USE);
    }
    if (isDeadlock(error)) return new ConflictException(MSG_BUSY);
    this.logger.error(`[catalog:${method}] ${describeError(error)}`);
    return new InternalServerErrorException(fallbackMessage);
  }

  private async uniqueConflict(
    method: string,
    error: unknown,
    ctx: FailContext,
  ): Promise<HttpException> {
    const targets = p2002Targets(error);
    this.logger.warn(
      `[catalog:${method}] unique conflict on ${targets.join(',') || 'unknown'}`,
    );
    if (targets.length === 0) {
      return new ConflictException(MSG_CHANGED[ctx.kind]);
    }
    if (ctx.kind === 'SERVICE' && targets.some((t) => /code/i.test(t))) {
      return new ConflictException({
        message: MSG_CODE_TAKEN,
        fieldErrors: { code: [MSG_CODE_TAKEN] },
      });
    }
    let archived = false;
    if (ctx.normalizedName !== undefined) {
      try {
        archived = await this.archivedNameTaken(ctx, ctx.normalizedName);
      } catch (lookup) {
        // Only the wording depends on it: say "taken" without "(archived)".
        this.logger.warn(
          `[catalog:${method}] archived name check failed: ${describeError(lookup)}`,
        );
      }
    }
    const message = archived
      ? `${MSG_NAME_TAKEN[ctx.kind]} (archived)`
      : MSG_NAME_TAKEN[ctx.kind];
    return new ConflictException({ message, fieldErrors: { name: [message] } });
  }

  /** Only used to word the message: the transaction is over, so a plain read sees the holder. */
  private async archivedNameTaken(
    ctx: FailContext,
    normalizedName: string,
  ): Promise<boolean> {
    const where = {
      companyId: ctx.companyId,
      normalizedName,
      archivedAt: { not: null },
    };
    const row =
      ctx.kind === 'SERVICE'
        ? await this.prisma.service.findFirst({ where, select: { id: true } })
        : await this.prisma.servicePackage.findFirst({
            where,
            select: { id: true },
          });
    return row !== null;
  }
}
