import { PERSON_REF_SELECT } from '../common/person-ref';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import { diffFields, diffTagsById } from '../audit/audit-diff';
import { AUDIT_FIELD_ALLOW_LIST, type Via } from '../audit/audit.types';
import {
  classifySkipped,
  type MovedRecord,
  type OwnedRecords,
  type RecordMove,
  type RecordOwner,
} from '../ownership/ownership.types';
import { hasPermission } from '../common/authorization/has-permission';
import {
  isInScope,
  ownerScope,
  scopeUserIds,
} from '../common/authorization/owner-scope';
import {
  ACCOUNT_CHILDREN_MAX,
  ACCOUNT_DUPLICATES_MAX,
  ACCOUNT_PARENT_MAX_DEPTH,
  DEFAULT_TX_OPTIONS,
  SEARCH_CANDIDATES,
} from '../common/constants';
import { mergeById, type SearchCandidate } from '../common/types/search';
import { FORBIDDEN_MESSAGE } from '../common/guards/permission.guard';
import { describeError } from '../common/errors/describe-error';
import { fieldError } from '../common/errors/field-error';
import {
  normalizeCompanyName,
  normalizeDomain,
  normalizePhone,
  normalizeTrn,
  uniqueDomainOf,
} from '../common/normalize';
import type { AuthUser } from '../common/types/auth-user';
import type { RecordAccess } from '../common/types/record-access';
import {
  MSG_UNDO_GONE,
  notFromLead,
  type AccountUndoFacts,
  type UndoContext,
} from '../common/undo';
import type { Paginated } from '../common/types/paginated';
import type { ConversionRef } from '../leads/leads.types';
import {
  AccountStatus,
  Prisma,
  PermissionModule,
} from '../generated/prisma/client';
import { sortInWords } from '../common/export/export-about';
import type { ExportCount, ExportFile } from '../common/export/export-columns';
import {
  assertCanExport,
  countExport,
  runExport,
} from '../common/export/export-runner';
import { UsersService } from '../users/users.service';
import {
  ACCOUNT_EXPORT_SPEC,
  describeAccountFilters,
} from './account-export.columns';
import type { ExportAccountsDto } from './dto/export-accounts.dto';
import { PrismaService } from '../prisma/prisma.service';
import { TagsService } from '../tags/tags.service';
import {
  hasCode,
  isDeadlock,
  lockCompany,
  p2002Targets,
} from '../common/db-helpers';
import { toTagRef } from '../tags/tag-color';
import { AccountArchiveGuardRegistry } from './account-archive-guard.registry';
import type { AccountOptionsDto } from './dto/account-options.dto';
import type { CheckAccountDuplicatesDto } from './dto/check-account-duplicates.dto';
import type {
  CreateAccountDto,
  UpdateAccountDto,
} from './dto/account-fields.dto';
import type { AccountSort, ListAccountsDto } from './dto/list-accounts.dto';
import type {
  AccountDetail,
  AccountDuplicateMatch,
  AccountDuplicates,
  AccountOption,
  AccountRef,
  AccountSummary,
  DuplicateReason,
} from './accounts.types';

const MODULE = PermissionModule.ACCOUNTS;

const MSG_NOT_FOUND = 'Company not found';
const MSG_ARCHIVED_READONLY = 'Unarchive this company before editing it';
const MSG_ALREADY_ARCHIVED = 'This company is already archived';
const MSG_NOT_ARCHIVED = 'This company is not archived';
const MSG_DOMAIN_TAKEN = 'Another company already uses this domain';
const MSG_BAD_PHONE = 'Enter a valid phone number';
const MSG_BAD_WEBSITE = 'Enter a valid website or domain';
const MSG_PARENT_INVALID = 'Choose a parent company you can see';
const MSG_PARENT_LOOP = 'This would create a loop of parent companies';
const MSG_DUP_EMPTY = 'Provide a name, website or TRN';
const MSG_LINK_INVALID = 'Choose an active company you can see';
const MSG_SAVE_FAILED = 'Failed to save company';
const MSG_CHANGED =
  'This company was just changed by someone else. Reload and try again';
const UPDATE_FIELDS = AUDIT_FIELD_ALLOW_LIST['account.updated'] ?? [];
const MSG_LOAD_FAILED = 'Failed to load companies';

const USER_REF_SELECT = { id: true, name: true, isActive: true } as const;

const LIST_INCLUDE = {
  owner: { select: PERSON_REF_SELECT },
  tags: {
    select: { tag: { select: { id: true, name: true, color: true } } },
    orderBy: { tag: { name: 'asc' } },
  },
} satisfies Prisma.AccountInclude;

const DETAIL_INCLUDE = {
  ...LIST_INCLUDE,
  createdBy: { select: USER_REF_SELECT },
  parent: {
    select: {
      id: true,
      companyId: true,
      ownerId: true,
      name: true,
      status: true,
      archivedAt: true,
    },
  },
} satisfies Prisma.AccountInclude;

type ListRecord = Prisma.AccountGetPayload<{ include: typeof LIST_INCLUDE }>;
type DetailRecord = Prisma.AccountGetPayload<{
  include: typeof DETAIL_INCLUDE;
}>;
type AccountDb = Pick<Prisma.TransactionClient, 'account'>;

const SORT_MAP: Record<AccountSort, Prisma.AccountOrderByWithRelationInput> = {
  name: { name: 'asc' },
  '-name': { name: 'desc' },
  updatedAt: { updatedAt: 'asc' },
  '-updatedAt': { updatedAt: 'desc' },
  createdAt: { createdAt: 'asc' },
  '-createdAt': { createdAt: 'desc' },
};

/** Plain optional text columns copied from the DTO as they are. */
const PLAIN_FIELDS = [
  'trn',
  'tradeLicenseNumber',
  'industry',
  'size',
  'addressLine1',
  'addressLine2',
  'city',
  'region',
  'postalCode',
] as const;

const DEFAULT_COUNTRY = 'AE';

function toRef(record: {
  id: string;
  name: string;
  status: AccountStatus;
  archivedAt: Date | null;
}): AccountRef {
  return {
    id: record.id,
    name: record.name,
    status: record.status,
    archived: record.archivedAt !== null,
  };
}

@Injectable()
export class AccountsService implements OwnedRecords, RecordAccess {
  private readonly logger = new Logger(AccountsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly tags: TagsService,
    private readonly users: UsersService,
    private readonly audit: AuditService,
    private readonly archiveGuards: AccountArchiveGuardRegistry,
  ) {}

  async reassign(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    records: RecordOwner[],
    newOwnerId: string,
    via: Via,
  ): Promise<RecordMove> {
    const candidates = records.filter(
      (record) => record.ownerId !== newOwnerId,
    );
    const written =
      candidates.length === 0
        ? []
        : await tx.account.updateManyAndReturn({
            where: { ...this.scopeWhere(user), OR: candidates },
            data: { ownerId: newOwnerId, updatedAt: new Date() },
            select: { id: true },
          });
    const movedIds = new Set(written.map((row) => row.id));
    const moved = records
      .filter(({ id }) => movedIds.has(id))
      .map(({ id, ownerId }) => ({ id, fromOwnerId: ownerId }));
    const missed = records.filter(({ id }) => !movedIds.has(id));
    const visible =
      missed.length === 0
        ? []
        : await tx.account.findMany({
            where: {
              ...this.scopeWhere(user),
              id: { in: missed.map(({ id }) => id) },
            },
            select: { id: true, ownerId: true },
          });
    await this.recordMoves(tx, user, moved, newOwnerId, via);
    return { moved, skipped: classifySkipped(missed, visible, newOwnerId) };
  }

  async ownedIds(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    ownerId: string,
    limit: number,
  ): Promise<string[]> {
    const rows = await tx.account.findMany({
      where: { ...this.scopeWhere(user), AND: { ownerId } },
      orderBy: { id: 'asc' },
      take: limit,
      select: { id: true },
    });
    return rows.map(({ id }) => id);
  }

  countOwned(
    db: Prisma.TransactionClient,
    user: AuthUser,
    ownerId: string,
  ): Promise<number> {
    return db.account.count({
      where: { ...this.scopeWhere(user), AND: { ownerId } },
    });
  }

  private recordMoves(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    moved: MovedRecord[],
    newOwnerId: string,
    via: Via,
  ): Promise<void> {
    return this.audit.record(
      tx,
      user,
      moved.map(({ id, fromOwnerId }) => ({
        action: 'account.reassigned',
        entityId: id,
        before: { ownerId: fromOwnerId },
        after: { ownerId: newOwnerId, via },
      })),
    );
  }

  /**
   * Locks the company row inside the user's tenant and scope; 404 otherwise.
   * `update` (FOR UPDATE) is for writes to the company; `change` (FOR NO KEY
   * UPDATE) is for things that hang on it, such as activities.
   */
  private async lockForAudit(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    id: string,
    mode: 'update' | 'change' = 'update',
  ): Promise<{ archivedAt: Date | null }> {
    const owners = scopeUserIds(user, MODULE);
    if (owners?.length === 0) throw new NotFoundException(MSG_NOT_FOUND);
    const scope =
      owners === null
        ? Prisma.empty
        : Prisma.sql`AND "ownerId" IN (${Prisma.join(owners.map((owner) => Prisma.sql`${owner}::uuid`))})`;
    const lock =
      mode === 'update'
        ? Prisma.sql`FOR UPDATE`
        : Prisma.sql`FOR NO KEY UPDATE`;
    const [found] = await tx.$queryRaw<{ archivedAt: Date | null }[]>`
      SELECT "archivedAt" FROM "Account" WHERE "id" = ${id}::uuid
        AND "companyId" = ${user.companyId}::uuid ${scope} ${lock}`;
    if (!found) throw new NotFoundException(MSG_NOT_FOUND);
    return found;
  }

  // --- RecordAccess (activities hang on companies through this) --------------

  /** Where-fragment of the companies the reader may see; null without view. */
  viewWhere(user: AuthUser): Prisma.AccountWhereInput | null {
    return hasPermission(user, MODULE, 'view') ? this.scopeWhere(user) : null;
  }

  /**
   * Global search (plan 27): the list's scope, archived rule and search
   * clause. Null without ACCOUNTS view, so the group is left out.
   */
  async searchCandidates(
    user: AuthUser,
    q: string,
    take: number,
  ): Promise<SearchCandidate[] | null> {
    if (!hasPermission(user, MODULE, 'view')) return null;
    const base: Prisma.AccountWhereInput = {
      ...this.scopeWhere(user),
      archivedAt: null,
    };
    const select = {
      id: true,
      name: true,
      normalizedDomain: true,
      city: true,
      country: true,
      status: true,
      updatedAt: true,
    } satisfies Prisma.AccountSelect;
    const [prefix, matches] = await Promise.all([
      this.prisma.account.findMany({
        where: {
          AND: [base, { name: { startsWith: q, mode: 'insensitive' } }],
        },
        orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
        take,
        select,
      }),
      this.prisma.account.findMany({
        where: { AND: [base, this.searchClause(q)] },
        orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
        take: SEARCH_CANDIDATES,
        select,
      }),
    ]);
    return mergeById(prefix, matches).map((row) => ({
      hit: {
        kind: 'ACCOUNT',
        id: row.id,
        title: row.name,
        subtitle: row.normalizedDomain,
        detail:
          [row.city, row.country]
            .filter((part): part is string => part !== null && part !== '')
            .join(', ') || null,
        status: row.status,
        archived: false,
      },
      matchText: [row.name, row.normalizedDomain]
        .filter((text): text is string => text !== null)
        .map((text) => text.toLowerCase()),
      updatedAt: row.updatedAt,
    }));
  }

  async assertCanView(
    user: AuthUser,
    id: string,
  ): Promise<{ readOnly: boolean; ownerId: string }> {
    if (!hasPermission(user, MODULE, 'view')) {
      throw new ForbiddenException(FORBIDDEN_MESSAGE);
    }
    try {
      const row = await this.prisma.account.findFirst({
        where: { id, ...this.scopeWhere(user) },
        select: { archivedAt: true, ownerId: true },
      });
      if (!row) throw new NotFoundException(MSG_NOT_FOUND);
      return { readOnly: row.archivedAt !== null, ownerId: row.ownerId };
    } catch (error) {
      throw this.fail('assertCanView', error, MSG_LOAD_FAILED);
    }
  }

  async lockForChange(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    id: string,
  ): Promise<void> {
    if (!hasPermission(user, MODULE, 'edit')) {
      throw new ForbiddenException(FORBIDDEN_MESSAGE);
    }
    const row = await this.lockForAudit(tx, user, id, 'change');
    if (row.archivedAt !== null) {
      throw new ConflictException(MSG_ARCHIVED_READONLY);
    }
  }

  /** See `RecordAccess.lockForFollowUp`: no permission check. */
  async lockForFollowUp(
    tx: Prisma.TransactionClient,
    companyId: string,
    id: string,
  ): Promise<{ ownerId: string; readOnly: boolean } | null> {
    const [row] = await tx.$queryRaw<
      { ownerId: string; archivedAt: Date | null }[]
    >`
      SELECT "ownerId"::text AS "ownerId", "archivedAt" FROM "Account"
      WHERE "id" = ${id}::uuid AND "companyId" = ${companyId}::uuid
      FOR NO KEY UPDATE`;
    return row
      ? { ownerId: row.ownerId, readOnly: row.archivedAt !== null }
      : null;
  }

  async resolveHistoryNames(
    user: AuthUser,
    ids: string[],
  ): Promise<Map<string, string>> {
    if (!hasPermission(user, MODULE, 'view')) return new Map();
    const rows = await this.prisma.account.findMany({
      where: { ...this.scopeWhere(user), id: { in: ids } },
      select: { id: true, name: true },
    });
    return new Map(rows.map(({ id, name }) => [id, name]));
  }

  // --- reads ---------------------------------------------------------------

  /** The list's scope, archived rule, filters and search: one code path for the list and its export. */
  private listWhere(
    user: AuthUser,
    query: ListAccountsDto,
  ): Prisma.AccountWhereInput {
    const and: Prisma.AccountWhereInput[] = [];
    and.push(
      query.archived ? { archivedAt: { not: null } } : { archivedAt: null },
    );
    if (query.statuses?.length) and.push({ status: { in: query.statuses } });
    if (query.ownerIds?.length) and.push({ ownerId: { in: query.ownerIds } });
    if (query.tagIds?.length) {
      and.push({ tags: { some: { tagId: { in: query.tagIds } } } });
    }
    if (query.industries?.length) {
      and.push({ industry: { in: query.industries } });
    }
    if (query.search) and.push(this.searchClause(query.search));
    return {
      companyId: user.companyId,
      ...ownerScope(user, MODULE, 'ownerId'),
      AND: and,
    };
  }

  async list(
    user: AuthUser,
    query: ListAccountsDto,
  ): Promise<Paginated<AccountSummary>> {
    const where = this.listWhere(user, query);
    try {
      const [total, rows] = await Promise.all([
        this.prisma.account.count({ where }),
        this.prisma.account.findMany({
          where,
          orderBy: [SORT_MAP[query.sort], { id: 'asc' }],
          skip: (query.page - 1) * query.limit,
          take: query.limit,
          include: LIST_INCLUDE,
        }),
      ]);
      return {
        items: rows.map((row) => this.toSummary(user, row)),
        total,
        page: query.page,
        limit: query.limit,
      };
    } catch (error) {
      throw this.fail('list', error, MSG_LOAD_FAILED);
    }
  }

  /**
   * Names of the companies the reader may see among `ids`, for another
   * module's export About sheet. A company outside the reader's scope is
   * simply absent.
   */
  async namesByIds(
    user: AuthUser,
    ids: readonly string[],
  ): Promise<Map<string, string>> {
    if (ids.length === 0 || !hasPermission(user, MODULE, 'view')) {
      return new Map();
    }
    const rows = await this.prisma.account.findMany({
      where: {
        companyId: user.companyId,
        ...ownerScope(user, MODULE, 'ownerId'),
        id: { in: [...ids] },
      },
      select: { id: true, name: true },
    });
    return new Map(rows.map(({ id, name }) => [id, name]));
  }

  // --- export (plan 27, B2) ---------------------------------------------------

  /** The list's where-clause with the selected ids ANDed on; ids only narrow. */
  private exportWhere(
    user: AuthUser,
    query: ExportAccountsDto,
  ): Prisma.AccountWhereInput {
    const where = this.listWhere(user, query);
    return query.ids === undefined
      ? where
      : { AND: [where, { id: { in: query.ids } }] };
  }

  async exportCount(
    user: AuthUser,
    query: ExportAccountsDto,
  ): Promise<ExportCount> {
    assertCanExport(user, MODULE);
    const where = this.exportWhere(user, query);
    return countExport({ logger: this.logger }, user, ACCOUNT_EXPORT_SPEC, () =>
      this.prisma.account.count({ where }),
    );
  }

  async exportFile(
    user: AuthUser,
    query: ExportAccountsDto,
  ): Promise<ExportFile> {
    assertCanExport(user, MODULE);
    const where = this.exportWhere(user, query);
    return runExport(
      { prisma: this.prisma, audit: this.audit, logger: this.logger },
      {
        user,
        spec: ACCOUNT_EXPORT_SPEC,
        query,
        reader: {
          count: (db) => db.account.count({ where }),
          page: async (db, skip, take) => {
            const rows = await db.account.findMany({
              where,
              orderBy: [SORT_MAP[query.sort], { id: 'asc' }],
              skip,
              take,
              include: LIST_INCLUDE,
            });
            return rows.map((row) => ({
              ...this.toSummary(user, row),
              trn: row.trn,
              tradeLicenseNumber: row.tradeLicenseNumber,
              phone: row.phone,
              addressLine1: row.addressLine1,
              addressLine2: row.addressLine2,
              region: row.region,
              postalCode: row.postalCode,
            }));
          },
        },
        describeFilters: () =>
          describeAccountFilters(query, {
            users: (ids) => this.users.namesByIds(user, MODULE, ids),
            tags: (ids) => this.tags.namesByIds(user, ids),
          }),
        search: query.search ?? null,
        sortedBy: sortInWords(query.sort),
      },
    );
  }

  async get(user: AuthUser, id: string): Promise<AccountDetail> {
    try {
      return await this.loadDetail(this.prisma, user, id);
    } catch (error) {
      throw this.fail('get', error, MSG_LOAD_FAILED);
    }
  }

  async options(
    user: AuthUser,
    query: AccountOptionsDto,
  ): Promise<Paginated<AccountOption>> {
    const where: Prisma.AccountWhereInput = {
      companyId: user.companyId,
      ...ownerScope(user, MODULE, 'ownerId'),
      archivedAt: null,
      ...(query.excludeId ? { id: { not: query.excludeId } } : {}),
      ...(query.search
        ? {
            OR: [
              { name: { contains: query.search, mode: 'insensitive' } },
              {
                normalizedDomain: {
                  contains: query.search.toLowerCase(),
                  mode: 'insensitive',
                },
              },
            ],
          }
        : {}),
    };
    try {
      const [total, rows] = await Promise.all([
        this.prisma.account.count({ where }),
        this.prisma.account.findMany({
          where,
          orderBy: [{ name: 'asc' }, { id: 'asc' }],
          take: query.limit,
          select: { id: true, name: true, normalizedDomain: true },
        }),
      ]);
      return {
        items: rows.map((row) => ({
          id: row.id,
          name: row.name,
          domain: row.normalizedDomain,
        })),
        total,
        page: 1,
        limit: query.limit,
      };
    } catch (error) {
      throw this.fail('options', error, MSG_LOAD_FAILED);
    }
  }

  async duplicates(
    user: AuthUser,
    query: CheckAccountDuplicatesDto,
  ): Promise<AccountDuplicates> {
    if (!query.name && !query.website && !query.trn) {
      throw new BadRequestException(MSG_DUP_EMPTY);
    }
    const name = query.name ? normalizeCompanyName(query.name) : '';
    const rawDomain = query.website ? normalizeDomain(query.website) : null;
    const domain = rawDomain === null ? null : uniqueDomainOf(rawDomain);
    const trn = query.trn ? normalizeTrn(query.trn) : null;

    const or: Prisma.AccountWhereInput[] = [];
    if (name !== '') or.push({ normalizedName: name });
    if (domain !== null) or.push({ normalizedDomain: domain });
    if (trn !== null) or.push({ trn });
    if (or.length === 0) return { matches: [], hiddenCount: 0 };

    const base: Prisma.AccountWhereInput = {
      companyId: user.companyId,
      ...(query.excludeId ? { id: { not: query.excludeId } } : {}),
      OR: or,
    };
    const visibleIds = scopeUserIds(user, MODULE);

    try {
      const [rows, hiddenCount] = await Promise.all([
        this.prisma.account.findMany({
          where: { ...base, ...ownerScope(user, MODULE, 'ownerId') },
          orderBy: [{ name: 'asc' }, { id: 'asc' }],
          take: ACCOUNT_DUPLICATES_MAX,
          select: {
            id: true,
            name: true,
            status: true,
            archivedAt: true,
            normalizedName: true,
            normalizedDomain: true,
            trn: true,
            owner: { select: USER_REF_SELECT },
          },
        }),
        visibleIds === null
          ? Promise.resolve(0)
          : this.prisma.account.count({
              where: { ...base, ownerId: { notIn: visibleIds } },
            }),
      ]);
      const matches: AccountDuplicateMatch[] = rows.map((row) => {
        const reasons: DuplicateReason[] = [];
        if (name !== '' && row.normalizedName === name) reasons.push('NAME');
        if (domain !== null && row.normalizedDomain === domain) {
          reasons.push('DOMAIN');
        }
        if (trn !== null && row.trn === trn) reasons.push('TRN');
        return {
          ...toRef(row),
          domain: row.normalizedDomain,
          owner: row.owner,
          reasons,
        };
      });
      return { matches, hiddenCount };
    } catch (error) {
      throw this.fail('duplicates', error, MSG_LOAD_FAILED);
    }
  }

  // --- writes --------------------------------------------------------------

  async create(user: AuthUser, dto: CreateAccountDto): Promise<AccountDetail> {
    try {
      const detail = await this.prisma.$transaction(
        (tx) => this.createWithin(tx, user, dto, user.id),
        DEFAULT_TX_OPTIONS,
      );
      this.logger.log(
        `[accounts:create] actor=${user.id} account=${detail.id} changes=${this.providedFields(dto).join(',')}`,
      );
      return detail;
    } catch (error) {
      throw this.fail('create', error, MSG_SAVE_FAILED);
    }
  }

  /** Caller holds a transaction and has checked the supplied assignee. */
  async createWithin(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    dto: CreateAccountDto,
    ownerId: string,
  ): Promise<AccountDetail> {
    const id = await this.insertWithin(tx, user, dto, ownerId);
    return this.loadDetail(tx, user, id);
  }

  /**
   * One company from an import file (plan 27, 5.6): the same checks, row and
   * `account.created` audit row as the create form, with the import's id on
   * the audit row. Always a Prospect. The caller holds the batch transaction
   * and has checked the importer's Create right and the assignee.
   */
  async importWithin(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    dto: CreateAccountDto,
    ownerId: string,
    importJobId: string,
  ): Promise<void> {
    await this.insertWithin(tx, user, dto, ownerId, importJobId);
  }

  private async insertWithin(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    dto: CreateAccountDto,
    ownerId: string,
    importJobId?: string,
  ): Promise<string> {
    const website = this.resolveWebsite(dto.website);
    const phone = this.resolvePhone(dto.phone);
    if (dto.parentAccountId) {
      await this.lockParents(tx, user.companyId);
      await this.assertParent(tx, user, dto.parentAccountId, null);
    }
    const data: Prisma.AccountUncheckedCreateInput = {
      companyId: user.companyId,
      ownerId,
      createdById: user.id,
      parentAccountId: dto.parentAccountId ?? null,
      name: dto.name,
      normalizedName: normalizeCompanyName(dto.name),
      website: website.website,
      normalizedDomain: website.normalizedDomain,
      status: AccountStatus.PROSPECT,
      country: dto.country ?? DEFAULT_COUNTRY,
    };
    for (const field of PLAIN_FIELDS) data[field] = dto[field] ?? null;
    data.phone = phone;

    const created = await tx.account.create({
      data,
      select: { id: true },
    });
    if (dto.tagIds !== undefined || dto.tagNames !== undefined) {
      await this.tags.replaceLinks(
        tx,
        user,
        { accountId: created.id },
        { tagIds: dto.tagIds, tagNames: dto.tagNames },
      );
    }
    await this.audit.record(tx, user, [
      {
        action: 'account.created',
        entityId: created.id,
        after:
          importJobId === undefined ? { ownerId } : { ownerId, importJobId },
      },
    ]);
    return created.id;
  }

  async conversionRef(
    db: AccountDb,
    user: AuthUser,
    id: string,
  ): Promise<ConversionRef | null> {
    if (!hasPermission(user, MODULE, 'view')) return null;
    return db.account.findFirst({
      where: { id, ...this.scopeWhere(user) },
      select: { id: true, name: true },
    });
  }

  async update(
    user: AuthUser,
    id: string,
    dto: UpdateAccountDto,
  ): Promise<AccountDetail> {
    const tagsSent = dto.tagIds !== undefined || dto.tagNames !== undefined;
    try {
      return await this.prisma.$transaction(async (tx) => {
        if (dto.parentAccountId) await this.lockParents(tx, user.companyId);
        await this.lockForAudit(tx, user, id);
        const existing = await tx.account.findFirst({
          where: { id, ...this.scopeWhere(user) },
          include: LIST_INCLUDE,
        });
        if (!existing) throw new NotFoundException(MSG_NOT_FOUND);
        if (existing.archivedAt !== null) {
          throw new ConflictException(MSG_ARCHIVED_READONLY);
        }

        const data: Prisma.AccountUncheckedUpdateInput = {};
        const changes: string[] = [];

        if (dto.name !== undefined) {
          data.name = dto.name;
          data.normalizedName = normalizeCompanyName(dto.name);
          changes.push('name');
        }
        if (dto.website !== undefined) {
          const website = this.resolveWebsite(dto.website);
          data.website = website.website;
          data.normalizedDomain = website.normalizedDomain;
          changes.push('website');
        }
        if (dto.phone !== undefined) {
          data.phone = this.resolvePhone(dto.phone);
          changes.push('phone');
        }
        for (const field of PLAIN_FIELDS) {
          const value = dto[field];
          if (value !== undefined) {
            data[field] = value;
            changes.push(field);
          }
        }
        if (
          dto.parentAccountId !== undefined &&
          dto.parentAccountId !== existing.parentAccountId
        ) {
          if (dto.parentAccountId !== null) {
            await this.assertParent(tx, user, dto.parentAccountId, existing.id);
          }
          data.parentAccountId = dto.parentAccountId;
          changes.push('parentAccountId');
        }

        // Country is never null: explicit null or a stored null becomes AE.
        if (dto.country !== undefined) {
          const country = dto.country ?? DEFAULT_COUNTRY;
          if (country !== existing.country) {
            data.country = country;
            changes.push('country');
          }
        } else if (
          existing.country === null &&
          (changes.length > 0 || tagsSent)
        ) {
          data.country = DEFAULT_COUNTRY;
          changes.push('country');
        }

        // Guarded write, always run (also locks the row for tags-only edits):
        // fails when the account was archived since it was read.
        const written = await tx.account.updateMany({
          where: {
            id: existing.id,
            ...this.scopeWhere(user),
            archivedAt: null,
          },
          data: { ...data, updatedAt: new Date() },
        });
        if (written.count === 0) {
          const now = await tx.account.findFirst({
            where: { id, ...this.scopeWhere(user) },
            select: { archivedAt: true },
          });
          if (!now) throw new NotFoundException(MSG_NOT_FOUND);
          throw new ConflictException(
            now.archivedAt === null ? MSG_CHANGED : MSG_ARCHIVED_READONLY,
          );
        }
        if (tagsSent) {
          await this.tags.replaceLinks(
            tx,
            user,
            { accountId: existing.id },
            { tagIds: dto.tagIds, tagNames: dto.tagNames },
          );
          changes.push('tags');
        }

        const detail = await this.loadDetail(tx, user, id);
        const tagChange = tagsSent
          ? diffTagsById(
              existing.tags.map(({ tag }) => tag),
              detail.tags,
            )
          : null;
        const auditChange = diffFields(
          UPDATE_FIELDS,
          { ...existing, tags: tagChange?.before },
          { ...data, tags: tagChange?.after },
        );
        if (auditChange)
          await this.audit.record(tx, user, [
            { action: 'account.updated', entityId: id, ...auditChange },
          ]);
        if (changes.length > 0) {
          this.logger.log(
            `[accounts:update] actor=${user.id} account=${existing.id} changes=${changes.join(',')}`,
          );
        }
        return detail;
      }, DEFAULT_TX_OPTIONS);
    } catch (error) {
      throw this.fail('update', error, MSG_SAVE_FAILED);
    }
  }

  async archive(user: AuthUser, id: string): Promise<AccountDetail> {
    return this.setArchived(user, id, true);
  }

  async unarchive(user: AuthUser, id: string): Promise<AccountDetail> {
    return this.setArchived(user, id, false);
  }

  /**
   * Companies a contact import may link to (plan 27, 5.7): the ones the
   * reader can see (ACCOUNTS scope, not archived) with one of these exact
   * names (ignoring case) or website domains. Empty without ACCOUNTS view.
   */
  async importLookup(
    user: AuthUser,
    names: readonly string[],
    domains: readonly string[],
  ): Promise<{ id: string; name: string; domain: string | null }[]> {
    if (!hasPermission(user, MODULE, 'view')) return [];
    const found = new Map<
      string,
      { id: string; name: string; domain: string | null }
    >();
    const CHUNK = 100;
    const select = { id: true, name: true, normalizedDomain: true } as const;
    const list = [...new Set(names)];
    for (let i = 0; i < list.length; i += CHUNK) {
      const rows = await this.prisma.account.findMany({
        where: {
          ...this.scopeWhere(user),
          archivedAt: null,
          OR: list
            .slice(i, i + CHUNK)
            .map((name) => ({ name: { equals: name, mode: 'insensitive' } })),
        },
        select,
      });
      for (const row of rows) {
        found.set(row.id, {
          id: row.id,
          name: row.name,
          domain: row.normalizedDomain,
        });
      }
    }
    const hosts = [...new Set(domains)];
    for (let i = 0; i < hosts.length; i += 500) {
      const rows = await this.prisma.account.findMany({
        where: {
          ...this.scopeWhere(user),
          archivedAt: null,
          normalizedDomain: { in: hosts.slice(i, i + 500) },
        },
        select,
      });
      for (const row of rows) {
        found.set(row.id, {
          id: row.id,
          name: row.name,
          domain: row.normalizedDomain,
        });
      }
    }
    return [...found.values()];
  }

  /**
   * For other modules (contacts) that link a record to a company. Locks the
   * accounts in id order (`alsoLock` is the company being left), so the lock
   * conflicts with the archive update and nobody is linked to a company at the
   * moment it is archived. Then returns the target if the user may link to it;
   * else 400 on accountId with one message, so nothing leaks.
   */
  async lockForLink(
    tx: Pick<Prisma.TransactionClient, '$queryRaw' | 'account'>,
    user: AuthUser,
    accountId: string,
    alsoLock: readonly string[] = [],
  ): Promise<{ id: string; ownerId: string; ownerActive: boolean }> {
    const ids = [...new Set([accountId, ...alsoLock])].sort();
    await tx.$queryRaw`SELECT "id" FROM "Account" WHERE "companyId" = ${user.companyId}::uuid AND "id" IN (${Prisma.join(ids.map((id) => Prisma.sql`${id}::uuid`))}) ORDER BY "id" FOR NO KEY UPDATE`;
    const target = hasPermission(user, MODULE, 'view')
      ? await tx.account.findFirst({
          where: { id: accountId, ...this.scopeWhere(user), archivedAt: null },
          select: {
            id: true,
            ownerId: true,
            owner: { select: { isActive: true } },
          },
        })
      : null;
    if (!target) throw fieldError('accountId', MSG_LINK_INVALID);
    return {
      id: target.id,
      ownerId: target.ownerId,
      ownerActive: target.owner.isActive,
    };
  }

  // --- client setup (plan 21) ---------------------------------------------

  /**
   * The company behind a deal, for the setup sheet: whether it is archived
   * (known even when the reader may not see it) and, when the reader has
   * ACCOUNTS view and scope, its details and whether they may edit it.
   */
  async setupFacts(
    db: AccountDb,
    user: AuthUser,
    accountId: string,
  ): Promise<{
    archived: boolean;
    details: {
      trn: string | null;
      tradeLicenseNumber: string | null;
      phone: string | null;
      website: string | null;
      addressLine1: string | null;
      addressLine2: string | null;
      city: string | null;
      region: string | null;
      postalCode: string | null;
      country: string | null;
    } | null;
    canEdit: boolean;
  } | null> {
    const row = await db.account.findFirst({
      where: { id: accountId, companyId: user.companyId },
      select: {
        ownerId: true,
        archivedAt: true,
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
      },
    });
    if (row === null) return null;
    const visible =
      hasPermission(user, MODULE, 'view') &&
      isInScope(user, MODULE, row.ownerId);
    return {
      archived: row.archivedAt !== null,
      details: visible
        ? {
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
          }
        : null,
      canEdit: visible && hasPermission(user, MODULE, 'edit'),
    };
  }

  /**
   * Inside the setup transaction: locks the company row FOR NO KEY UPDATE, so
   * an archive (whose update takes the same lock) waits for the setup and
   * sees it. Returns whether the company is archived; null when it is gone.
   */
  async lockForSetup(
    tx: Pick<Prisma.TransactionClient, '$queryRaw'>,
    companyId: string,
    accountId: string,
  ): Promise<{ archived: boolean } | null> {
    const [row] = await tx.$queryRaw<{ archivedAt: Date | null }[]>`
      SELECT "archivedAt" FROM "Account"
      WHERE "id" = ${accountId}::uuid AND "companyId" = ${companyId}::uuid
      FOR NO KEY UPDATE`;
    return row === undefined ? null : { archived: row.archivedAt !== null };
  }

  /**
   * The first money of a client's deal makes its company an active client
   * (plan 22, 5.2). Only a prospect changes; any other status is left alone.
   * The caller holds the company lock (`lockForSetup`). The audit row names
   * the status before and after, no personal data.
   */
  async becomeClientWithin(
    tx: Prisma.TransactionClient,
    companyId: string,
    actorId: string | null,
    accountId: string,
  ): Promise<boolean> {
    const written = await tx.account.updateMany({
      where: { id: accountId, companyId, status: 'PROSPECT' },
      data: { status: 'ACTIVE' },
    });
    if (written.count !== 1) return false;
    await this.audit.record(tx, { companyId, id: actorId }, [
      {
        action: 'account.updated',
        entityId: accountId,
        before: { status: 'PROSPECT' },
        after: { status: 'ACTIVE' },
      },
    ]);
    return true;
  }

  // --- undo of a lead conversion (plan 11a) ----------------------------------

  /**
   * What this company holds, for the undo plan. With `lock`, the row is locked
   * FOR UPDATE by tenant first (so no contact, deal or note can be added to it
   * until the transaction ends), then the facts are read in a second query.
   * Other modules' links are counted through Prisma relation filters only. The
   * name is returned only to a reader who can see the company.
   */
  async undoFacts(
    db: Pick<Prisma.TransactionClient, '$queryRaw' | 'account'>,
    user: AuthUser,
    ctx: UndoContext,
    lock: boolean,
  ): Promise<AccountUndoFacts> {
    const id = ctx.accountId;
    if (lock) {
      const locked = await db.$queryRaw<{ id: string }[]>`
        SELECT "id" FROM "Account" WHERE "id" = ${id}::uuid
          AND "companyId" = ${user.companyId}::uuid FOR UPDATE`;
      if (locked.length === 0) throw new ConflictException(MSG_UNDO_GONE);
    }
    const row = await db.account.findFirst({
      where: { id, companyId: user.companyId },
      select: {
        name: true,
        ownerId: true,
        status: true,
        archivedAt: true,
        updatedAt: true,
        tags: {
          where: { createdAt: { gt: ctx.convertedAt } },
          take: 1,
          select: { id: true },
        },
        _count: {
          select: {
            contacts: { where: { id: { not: ctx.contactId } } },
            deals: {
              where: ctx.dealId === null ? {} : { id: { not: ctx.dealId } },
            },
            children: true,
            convertedLeads: { where: { id: { not: ctx.leadId } } },
            activities: { where: notFromLead(ctx.leadId) },
            attachments: { where: notFromLead(ctx.leadId) },
            followUps: true,
            engagements: true,
            clientServices: true,
            serviceCycles: true,
          },
        },
      },
    });
    if (!row) throw new ConflictException(MSG_UNDO_GONE);
    const visible =
      hasPermission(user, MODULE, 'view') &&
      isInScope(user, MODULE, row.ownerId);
    const counts = row._count;
    return {
      id,
      visible,
      name: visible ? row.name : null,
      archived: row.archivedAt !== null,
      changed: row.updatedAt > ctx.convertedAt || row.tags.length > 0,
      isProspect: row.status === AccountStatus.PROSPECT,
      otherContacts: counts.contacts > 0,
      otherDeals: counts.deals > 0,
      otherLeads: counts.convertedLeads > 0,
      childCompanies: counts.children > 0,
      otherRecords:
        counts.activities > 0 ||
        counts.attachments > 0 ||
        counts.followUps > 0 ||
        counts.engagements > 0 ||
        counts.clientServices > 0 ||
        counts.serviceCycles > 0,
    };
  }

  /**
   * Permanently deletes the company a conversion created. The caller has run
   * `planUndo` on facts read under the lock; this still checks Delete, scope
   * and that exactly one row went. Tag links go by the existing cascade.
   */
  async deleteForUndo(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    id: string,
    leadId: string,
  ): Promise<void> {
    if (!hasPermission(user, MODULE, 'delete')) {
      throw new ForbiddenException(FORBIDDEN_MESSAGE);
    }
    const row = await tx.account.findFirst({
      where: { id, ...this.scopeWhere(user) },
      select: { name: true, ownerId: true },
    });
    if (!row) throw new ConflictException(MSG_UNDO_GONE);
    const result = await tx.account.deleteMany({
      where: { id, ...this.scopeWhere(user) },
    });
    if (result.count !== 1) throw new ConflictException(MSG_UNDO_GONE);
    await this.audit.record(tx, user, [
      {
        action: 'account.deleted',
        entityId: id,
        before: { name: row.name, ownerId: row.ownerId, leadId },
      },
    ]);
  }

  // --- helpers -------------------------------------------------------------

  private async setArchived(
    user: AuthUser,
    id: string,
    archive: boolean,
  ): Promise<AccountDetail> {
    const method = archive ? 'archive' : 'unarchive';
    try {
      return await this.prisma.$transaction(async (tx) => {
        const result = await tx.account.updateMany({
          where: {
            id,
            ...this.scopeWhere(user),
            archivedAt: archive ? null : { not: null },
          },
          data: { archivedAt: archive ? new Date() : null },
        });
        if (result.count === 0) {
          const exists = await tx.account.findFirst({
            where: { id, ...this.scopeWhere(user) },
            select: { id: true },
          });
          if (!exists) throw new NotFoundException(MSG_NOT_FOUND);
          throw new ConflictException(
            archive ? MSG_ALREADY_ARCHIVED : MSG_NOT_ARCHIVED,
          );
        }
        // The update above holds the row lock, so a setup cannot start now.
        if (archive) {
          await this.archiveGuards.assertCanArchive(tx, {
            companyId: user.companyId,
            accountId: id,
          });
        }
        await this.audit.record(tx, user, [
          {
            action: archive ? 'account.archived' : 'account.unarchived',
            entityId: id,
          },
        ]);
        this.logger.log(
          `[accounts:${method}] actor=${user.id} account=${id} changes=archivedAt`,
        );
        return this.loadDetail(tx, user, id);
      }, DEFAULT_TX_OPTIONS);
    } catch (error) {
      throw this.fail(method, error, MSG_SAVE_FAILED);
    }
  }

  /** The list's search: name or domain; digits also match the TRN start. */
  private searchClause(search: string): Prisma.AccountWhereInput {
    const or: Prisma.AccountWhereInput[] = [
      { name: { contains: search, mode: 'insensitive' } },
      {
        normalizedDomain: {
          contains: search.toLowerCase(),
          mode: 'insensitive',
        },
      },
    ];
    if (/^\d+$/.test(search)) or.push({ trn: { startsWith: search } });
    return { OR: or };
  }

  private scopeWhere(user: AuthUser): Prisma.AccountWhereInput {
    return {
      companyId: user.companyId,
      ...ownerScope(user, MODULE, 'ownerId'),
    };
  }

  /** Null for no phone; E.164 for a valid one; throws 400 otherwise. */
  private resolvePhone(input: string | null | undefined): string | null {
    if (input == null) return null;
    const result = normalizePhone(input);
    if (!result.valid) throw fieldError('phone', MSG_BAD_PHONE);
    return result.e164;
  }

  /** Throws 400 on a website that is not a usable domain. */
  private resolveWebsite(input: string | null | undefined): {
    website: string | null;
    normalizedDomain: string | null;
  } {
    if (input === null || input === undefined) {
      return { website: null, normalizedDomain: null };
    }
    const domain = normalizeDomain(input);
    if (domain === null) throw fieldError('website', MSG_BAD_WEBSITE);
    return { website: input, normalizedDomain: uniqueDomainOf(domain) };
  }

  private providedFields(dto: CreateAccountDto): string[] {
    return Object.entries(dto)
      .filter(([, value]) => value !== undefined && value !== null)
      .map(([key]) => key);
  }

  private async lockParents(
    tx: Pick<Prisma.TransactionClient, '$executeRaw'>,
    companyId: string,
  ): Promise<void> {
    // Same advisory-lock pattern as the reporting chain, with its own key.
    await lockCompany(tx, `${companyId}:account-parent`);
  }

  /**
   * Parent must be in the company, in scope, not archived, not the account
   * itself and not one of its descendants. Walks up at most the max depth.
   */
  private async assertParent(
    db: AccountDb,
    user: AuthUser,
    parentId: string,
    selfId: string | null,
  ): Promise<void> {
    const parent = await db.account.findFirst({
      where: { id: parentId, ...this.scopeWhere(user), archivedAt: null },
      select: { id: true, parentAccountId: true },
    });
    if (!parent) throw fieldError('parentAccountId', MSG_PARENT_INVALID);
    if (selfId !== null && parent.id === selfId) {
      throw fieldError('parentAccountId', MSG_PARENT_LOOP);
    }
    let currentId: string | null = parent.parentAccountId;
    for (let depth = 0; depth < ACCOUNT_PARENT_MAX_DEPTH; depth += 1) {
      if (currentId === null) return;
      if (selfId !== null && currentId === selfId) {
        throw fieldError('parentAccountId', MSG_PARENT_LOOP);
      }
      const row: { parentAccountId: string | null } | null =
        await db.account.findFirst({
          where: { id: currentId, companyId: user.companyId },
          select: { parentAccountId: true },
        });
      if (!row) return;
      currentId = row.parentAccountId;
    }
    if (currentId !== null) {
      throw fieldError('parentAccountId', MSG_PARENT_LOOP);
    }
  }

  private async loadDetail(
    db: AccountDb,
    user: AuthUser,
    id: string,
  ): Promise<AccountDetail> {
    const record = await db.account.findFirst({
      where: { id, ...this.scopeWhere(user) },
      include: DETAIL_INCLUDE,
    });
    if (!record) throw new NotFoundException(MSG_NOT_FOUND);
    const children = await db.account.findMany({
      where: {
        parentAccountId: record.id,
        ...this.scopeWhere(user),
        archivedAt: null,
      },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
      take: ACCOUNT_CHILDREN_MAX,
      select: { id: true, name: true, status: true, archivedAt: true },
    });
    return this.toDetail(user, record, children.map(toRef));
  }

  private toSummary(user: AuthUser, record: ListRecord): AccountSummary {
    const archived = record.archivedAt !== null;
    const canDelete = hasPermission(user, MODULE, 'delete');
    return {
      id: record.id,
      name: record.name,
      website: record.website,
      domain: record.normalizedDomain,
      status: record.status,
      industry: record.industry,
      size: record.size,
      city: record.city,
      country: record.country,
      owner: record.owner,
      tags: record.tags.map((row) => toTagRef(row.tag)),
      archivedAt: record.archivedAt?.toISOString() ?? null,
      createdAt: record.createdAt.toISOString(),
      updatedAt: record.updatedAt.toISOString(),
      actions: {
        edit: hasPermission(user, MODULE, 'edit') && !archived,
        reassign:
          hasPermission(user, MODULE, 'assign') &&
          (scopeUserIds(user, MODULE)?.length ?? 2) > 1,
        archive: canDelete && !archived,
        unarchive: canDelete && archived,
      },
    };
  }

  private toDetail(
    user: AuthUser,
    record: DetailRecord,
    children: AccountRef[],
  ): AccountDetail {
    const parent = record.parent;
    const parentVisible =
      parent !== null &&
      parent.companyId === user.companyId &&
      this.isVisible(user, parent.ownerId);
    return {
      ...this.toSummary(user, record),
      trn: record.trn,
      tradeLicenseNumber: record.tradeLicenseNumber,
      phone: record.phone,
      addressLine1: record.addressLine1,
      addressLine2: record.addressLine2,
      region: record.region,
      postalCode: record.postalCode,
      createdBy: record.createdBy,
      parent: parent !== null && parentVisible ? toRef(parent) : null,
      parentHidden: parent !== null && !parentVisible,
      children,
    };
  }

  private isVisible(user: AuthUser, ownerId: string): boolean {
    const ids = scopeUserIds(user, MODULE);
    return ids === null || ids.includes(ownerId);
  }

  private fail(
    method: string,
    error: unknown,
    fallbackMessage: string,
  ): HttpException {
    if (error instanceof HttpException) return error;
    if (hasCode(error, 'P2002')) {
      const targets = p2002Targets(error);
      if (targets.some((t) => t.includes('normalizedDomain'))) {
        return new ConflictException(MSG_DOMAIN_TAKEN);
      }
      this.logger.warn(
        `[accounts:${method}] unique conflict on ${targets.join(',')}`,
      );
      return new ConflictException(fallbackMessage);
    }
    // P2003: a linked company was deleted meanwhile (undoing a lead conversion).
    if (hasCode(error, 'P2003') || isDeadlock(error))
      return new ConflictException(MSG_CHANGED);
    this.logger.error(`[accounts:${method}] ${describeError(error)}`);
    return new InternalServerErrorException(fallbackMessage);
  }
}
