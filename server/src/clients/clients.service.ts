import {
  HttpException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { EngagementsService } from '../billing/engagements.service';
import type { EngagementDetail } from '../billing/engagements.types';
import { hasPermission } from '../common/authorization/has-permission';
import { isInScope, ownerScope } from '../common/authorization/owner-scope';
import { describeError } from '../common/errors/describe-error';
import type { AuthUser } from '../common/types/auth-user';
import type { Paginated } from '../common/types/paginated';
import { PermissionModule, type Prisma } from '../generated/prisma/client';
import { AuditService } from '../audit/audit.service';
import { sortInWords } from '../common/export/export-about';
import type { ExportCount, ExportFile } from '../common/export/export-columns';
import {
  assertCanExport,
  countExport,
  runExport,
} from '../common/export/export-runner';
import { UsersService } from '../users/users.service';
import {
  CLIENT_EXPORT_SPEC,
  describeClientFilters,
} from './client-export.columns';
import type { ExportClientsDto } from './dto/export-clients.dto';
import { PrismaService } from '../prisma/prisma.service';
import { dateOnly } from '../sales-documents/dates';
import { currencyDecimals } from '../settings/currencies';
import { clientStatus, type ClientStatus } from './client-status';
import type { ListClientsDto } from './dto/list-clients.dto';
import type {
  ClientDashboardCounts,
  ClientDetail,
  ClientListItem,
} from './clients.types';

const ACCOUNTS = PermissionModule.ACCOUNTS;
const BILLING = PermissionModule.BILLING;
const DEALS = PermissionModule.DEALS;
const CONTACTS = PermissionModule.CONTACTS;

const MSG_NOT_FOUND = 'Client not found';
const MSG_LOAD_FAILED = 'Failed to load clients';
const SORT_ROWS_MAX = 5000;

const LIVE = ['PENDING', 'ACTIVE', 'PAUSED'] as const;

const ROW_SELECT = {
  id: true,
  name: true,
  status: true,
  createdAt: true,
  owner: { select: { id: true, name: true } },
  engagements: {
    select: {
      status: true,
      billingInterval: true,
      startDate: true,
      currency: true,
      amount: true,
      createdAt: true,
      deal: { select: { ownerId: true } },
    },
  },
} satisfies Prisma.AccountSelect;

type ListRow = Prisma.AccountGetPayload<{ select: typeof ROW_SELECT }>;

function fullName(first: string, last: string | null): string {
  return last ? `${first} ${last}` : first;
}

/** Start date and set-up date order, in memory; companies with no date go last either way. */
export function sortByDates(
  items: ClientListItem[],
  query: Pick<ListClientsDto, 'sort' | 'order'>,
): void {
  const key = (item: ClientListItem): string =>
    query.sort === 'startDate' ? (item.startDate ?? '') : item.createdAt;
  const sign = query.order === 'asc' ? 1 : -1;
  items.sort((a, b) => {
    const left = key(a);
    const right = key(b);
    if (left === '' && right !== '') return 1;
    if (right === '' && left !== '') return -1;
    return sign * left.localeCompare(right) || a.name.localeCompare(b.name);
  });
}

/**
 * Clients (plan 21, 5.8): read-only. A company is a client when it is not
 * archived, is in the reader's ACCOUNTS scope, and either is Active, Paused or
 * Churned or has at least one setup. Prices and dates come only from setups
 * the reader may see (DEALS and BILLING scope), so the list never reveals a
 * price the reader may not see.
 */
@Injectable()
export class ClientsService {
  private readonly logger = new Logger(ClientsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly engagementsService: EngagementsService,
    private readonly audit: AuditService,
    private readonly users: UsersService,
  ) {}

  async list(
    user: AuthUser,
    query: ListClientsDto,
  ): Promise<Paginated<ClientListItem>> {
    try {
      const where = this.listWhere(user, query);
      const canBilling = this.canSeeBilling(user);
      const direction = query.order;
      if (query.sort === 'name') {
        const [total, rows] = await Promise.all([
          this.prisma.account.count({ where }),
          this.prisma.account.findMany({
            where,
            orderBy: [{ name: direction }, { id: 'asc' }],
            skip: (query.page - 1) * query.limit,
            take: query.limit,
            select: ROW_SELECT,
          }),
        ]);
        return {
          items: rows.flatMap((row) => this.toItem(row, user, canBilling)),
          total,
          page: query.page,
          limit: query.limit,
        };
      }
      // Start date and set-up date come from the setups, so they sort here.
      // At most SORT_ROWS_MAX companies are sorted; `total` is the real count.
      const [count, all] = await Promise.all([
        this.prisma.account.count({ where }),
        this.prisma.account.findMany({
          where,
          orderBy: [{ name: 'asc' }, { id: 'asc' }],
          take: SORT_ROWS_MAX,
          select: ROW_SELECT,
        }),
      ]);
      const items = all.flatMap((row) => this.toItem(row, user, canBilling));
      sortByDates(items, query);
      const from = (query.page - 1) * query.limit;
      return {
        items: items.slice(from, from + query.limit),
        total: count,
        page: query.page,
        limit: query.limit,
      };
    } catch (error) {
      throw this.fail('list', error);
    }
  }

  // --- export (plan 27, B2) ---------------------------------------------------

  async exportCount(
    user: AuthUser,
    query: ExportClientsDto,
  ): Promise<ExportCount> {
    assertCanExport(user, ACCOUNTS);
    const where = this.listWhere(user, query);
    return countExport({ logger: this.logger }, user, CLIENT_EXPORT_SPEC, () =>
      this.prisma.account.count({ where }),
    );
  }

  async exportFile(
    user: AuthUser,
    query: ExportClientsDto,
  ): Promise<ExportFile> {
    assertCanExport(user, ACCOUNTS);
    const where = this.listWhere(user, query);
    const canBilling = this.canSeeBilling(user);
    let sorted: ClientListItem[] | null = null;
    return runExport(
      { prisma: this.prisma, audit: this.audit, logger: this.logger },
      {
        user,
        spec: CLIENT_EXPORT_SPEC,
        query,
        reader: {
          count: (db) => db.account.count({ where }),
          page: async (db, skip, take) => {
            if (query.sort === 'name') {
              const rows = await db.account.findMany({
                where,
                orderBy: [{ name: query.order }, { id: 'asc' }],
                skip,
                take,
                select: ROW_SELECT,
              });
              return rows.flatMap((row) => this.toItem(row, user, canBilling));
            }
            // Start date and set-up date come from the setups: sorted here,
            // over every matching company (at most the export cap).
            if (sorted === null) {
              const all = await db.account.findMany({
                where,
                orderBy: [{ name: 'asc' }, { id: 'asc' }],
                select: ROW_SELECT,
              });
              sorted = all.flatMap((row) => this.toItem(row, user, canBilling));
              sortByDates(sorted, query);
            }
            return sorted.slice(skip, skip + take);
          },
        },
        describeFilters: () =>
          describeClientFilters(query, {
            users: (ids) => this.users.namesByIds(user, ACCOUNTS, ids),
          }),
        search: query.search ?? null,
        sortedBy: sortInWords(
          query.order === 'desc' ? `-${query.sort}` : query.sort,
        ),
        filterDefaults: { order: 'asc' },
      },
    );
  }

  /**
   * The dashboard's client figures (plan 26): the same `clientWhere` as the
   * list, split by the list's own status rules, so `active` equals
   * `/clients?status=ACTIVE` and `settingUp` equals `SETTING_UP`.
   */
  async dashboardCounts(user: AuthUser): Promise<ClientDashboardCounts> {
    try {
      const base = this.clientWhere(user);
      const [active, settingUp] = await Promise.all([
        this.prisma.account.count({
          where: { AND: [base, this.statusWhere('ACTIVE')] },
        }),
        this.prisma.account.count({
          where: { AND: [base, this.statusWhere('SETTING_UP')] },
        }),
      ]);
      return { active, settingUp };
    } catch (error) {
      throw this.fail('dashboardCounts', error);
    }
  }

  async get(user: AuthUser, id: string): Promise<ClientDetail> {
    try {
      const row = await this.prisma.account.findFirst({
        where: { id, ...this.clientWhere(user) },
        select: {
          id: true,
          name: true,
          status: true,
          trn: true,
          tradeLicenseNumber: true,
          phone: true,
          website: true,
          addressLine1: true,
          addressLine2: true,
          city: true,
          region: true,
          postalCode: true,
          country: true,
          owner: { select: { id: true, name: true } },
          _count: { select: { engagements: true } },
        },
      });
      if (row === null) throw new NotFoundException(MSG_NOT_FOUND);
      const status = clientStatus(row.status, row._count.engagements);
      if (status === null) throw new NotFoundException(MSG_NOT_FOUND);
      const canContacts = hasPermission(user, CONTACTS, 'view');
      const contactWhere: Prisma.ContactWhereInput = {
        companyId: user.companyId,
        accountId: id,
        archivedAt: null,
        ...ownerScope(user, CONTACTS, 'ownerId'),
      };
      const [primary, billing] = canContacts
        ? await Promise.all([
            this.prisma.contact.findFirst({
              where: { ...contactWhere, isPrimary: true },
              select: {
                id: true,
                firstName: true,
                lastName: true,
                email: true,
                phone: true,
              },
            }),
            this.prisma.contact.findMany({
              where: { ...contactWhere, isBillingContact: true },
              orderBy: [
                { firstName: 'asc' },
                { lastName: 'asc' },
                { id: 'asc' },
              ],
              take: 50,
              select: {
                id: true,
                firstName: true,
                lastName: true,
                email: true,
              },
            }),
          ])
        : [null, []];
      return {
        id: row.id,
        name: row.name,
        status,
        owner: row.owner,
        trn: row.trn,
        tradeLicenseNumber: row.tradeLicenseNumber,
        phone: row.phone,
        website: row.website,
        addressLine1: row.addressLine1,
        addressLine2: row.addressLine2,
        city: row.city,
        region: row.region,
        postalCode: row.postalCode,
        country: row.country,
        primaryContact:
          primary === null
            ? null
            : {
                id: primary.id,
                name: fullName(primary.firstName, primary.lastName),
                email: primary.email,
                phone: primary.phone,
              },
        billingContacts: billing.map((contact) => ({
          id: contact.id,
          name: fullName(contact.firstName, contact.lastName),
          email: contact.email,
        })),
        canViewEngagements: hasPermission(user, BILLING, 'view'),
      };
    } catch (error) {
      throw this.fail('get', error);
    }
  }

  /** The company's setups the reader may see; 404 when it is not a client. */
  async engagements(user: AuthUser, id: string): Promise<EngagementDetail[]> {
    try {
      const row = await this.prisma.account.findFirst({
        where: { id, ...this.clientWhere(user) },
        select: { status: true, _count: { select: { engagements: true } } },
      });
      if (
        row === null ||
        clientStatus(row.status, row._count.engagements) === null
      ) {
        throw new NotFoundException(MSG_NOT_FOUND);
      }
      return await this.engagementsService.forAccount(user, id);
    } catch (error) {
      throw this.fail('engagements', error);
    }
  }

  // --- helpers ---------------------------------------------------------------

  private canSeeBilling(user: AuthUser): boolean {
    return (
      hasPermission(user, BILLING, 'view') && hasPermission(user, DEALS, 'view')
    );
  }

  /** Company, scope, not archived, and a client. */
  private clientWhere(user: AuthUser): Prisma.AccountWhereInput {
    return {
      companyId: user.companyId,
      archivedAt: null,
      ...ownerScope(user, ACCOUNTS, 'ownerId'),
      OR: [{ status: { not: 'PROSPECT' } }, { engagements: { some: {} } }],
    };
  }

  /** The setups of a company the reader may see. */
  private engagementScope(user: AuthUser): Prisma.EngagementWhereInput {
    return {
      deal: {
        is: {
          AND: [
            ownerScope(user, DEALS, 'ownerId'),
            ownerScope(user, BILLING, 'ownerId'),
          ],
        },
      },
    };
  }

  /** The one definition of a client status filter, shared by the list and the dashboard. */
  private statusWhere(status: ClientStatus): Prisma.AccountWhereInput {
    return status === 'SETTING_UP'
      ? { status: 'PROSPECT', engagements: { some: {} } }
      : { status };
  }

  private listWhere(
    user: AuthUser,
    query: ListClientsDto,
  ): Prisma.AccountWhereInput {
    const and: Prisma.AccountWhereInput[] = [this.clientWhere(user)];
    if (query.search) {
      and.push({
        OR: [
          { name: { contains: query.search, mode: 'insensitive' } },
          { trn: { contains: query.search, mode: 'insensitive' } },
        ],
      });
    }
    if (query.statuses && query.statuses.length > 0) {
      and.push({
        OR: query.statuses.map((status) => this.statusWhere(status)),
      });
    }
    if (query.ownerIds && query.ownerIds.length > 0) {
      and.push({ ownerId: { in: query.ownerIds } });
    }
    if (
      query.intervals &&
      query.intervals.length > 0 &&
      this.canSeeBilling(user)
    ) {
      and.push({
        engagements: {
          some: {
            ...this.engagementScope(user),
            status: { in: [...LIVE] },
            billingInterval: { in: query.intervals },
          },
        },
      });
    }
    return { AND: and };
  }

  private toItem(
    row: ListRow,
    user: AuthUser,
    canBilling: boolean,
  ): ClientListItem[] {
    const status = clientStatus(row.status, row.engagements.length);
    if (status === null) return [];
    const first = row.engagements
      .map((engagement) => engagement.createdAt)
      .sort((a, b) => a.getTime() - b.getTime())[0];
    // Only live setups the reader may see give a price and a start date.
    const seen = canBilling
      ? row.engagements
          .filter(
            (engagement) =>
              engagement.status !== 'ENDED' &&
              isInScope(user, DEALS, engagement.deal.ownerId) &&
              isInScope(user, BILLING, engagement.deal.ownerId),
          )
          .sort((a, b) => a.startDate.getTime() - b.startDate.getTime())
      : [];
    const lead = seen[0];
    return [
      {
        id: row.id,
        name: row.name,
        status,
        owner: row.owner,
        billing:
          lead === undefined
            ? null
            : {
                billingInterval: lead.billingInterval,
                amount: lead.amount.toFixed(
                  currencyDecimals(lead.currency) ?? 2,
                ),
                currency: lead.currency,
                more: seen.length - 1,
              },
        startDate: lead === undefined ? null : dateOnly(lead.startDate),
        createdAt: (first ?? row.createdAt).toISOString(),
      },
    ];
  }

  private fail(method: string, error: unknown): HttpException {
    if (error instanceof HttpException) return error;
    this.logger.error(`[clients:${method}] ${describeError(error)}`);
    return new InternalServerErrorException(MSG_LOAD_FAILED);
  }
}
