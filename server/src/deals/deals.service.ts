import { PERSON_REF_SELECT } from '../common/person-ref';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  Injectable,
  InternalServerErrorException,
  Logger,
  OnModuleInit,
  NotFoundException,
  PreconditionFailedException,
} from '@nestjs/common';
import { AccountsService } from '../accounts/accounts.service';
import { diffFields, diffTagsById } from '../audit/audit-diff';
import { AuditService } from '../audit/audit.service';
import { AUDIT_FIELD_ALLOW_LIST, type Via } from '../audit/audit.types';
import type { HistoryQueryDto } from '../audit/dto/history-query.dto';
import {
  CatalogUsageRegistry,
  type CatalogUsageCounts,
  type CatalogUsageIds,
} from '../catalog/catalog-usage.registry';
import { CatalogService } from '../catalog/catalog.service';
import type { CatalogRefs } from '../catalog/catalog.types';
import { hasPermission } from '../common/authorization/has-permission';
import { mergeById, type SearchCandidate } from '../common/types/search';
import {
  narrowingClauses,
  type ReportNarrowing,
} from '../common/authorization/report-narrowing';
import {
  MSG_UNDO_GONE,
  notFromLead,
  type DealUndoFacts,
  type UndoContext,
} from '../common/undo';
import {
  isInScope,
  ownerScope,
  scopeUserIds,
} from '../common/authorization/owner-scope';
import {
  CONTACT_SEARCH_MAX_WORDS,
  SEARCH_CANDIDATES,
  DEFAULT_TX_OPTIONS,
} from '../common/constants';
import { hasCode, isDeadlock, p2002Targets } from '../common/db-helpers';
import { describeError } from '../common/errors/describe-error';
import { assertAmountFits, normalizeAmount } from '../common/money';
import { splitVat } from '../common/vat';
import { FORBIDDEN_MESSAGE } from '../common/guards/permission.guard';
import type { AuthUser } from '../common/types/auth-user';
import type { RecordAccess } from '../common/types/record-access';
import type { Paginated } from '../common/types/paginated';
import { ContactsService } from '../contacts/contacts.service';
import {
  PermissionModule,
  Prisma,
  type BillingInterval,
  type PipelineStageType,
  type VatMode,
} from '../generated/prisma/client';
import type { ConversionRef } from '../leads/leads.types';
import {
  classifySkipped,
  type MovedRecord,
  type OwnedRecords,
  type RecordMove,
  type RecordOwner,
} from '../ownership/ownership.types';
import {
  MSG_STAGE_GONE,
  PipelinesService,
} from '../pipelines/pipelines.service';
import type { PipelineStage } from '../pipelines/pipelines.types';
import { sortInWords } from '../common/export/export-about';
import type { ExportCount, ExportFile } from '../common/export/export-columns';
import {
  assertCanExport,
  countExport,
  runExport,
} from '../common/export/export-runner';
import { DEAL_EXPORT_SPEC, describeDealFilters } from './deal-export.columns';
import type { ExportDealsDto } from './dto/export-deals.dto';
import { PrismaService } from '../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import { currencyDecimals } from '../settings/currencies';
import { DEFAULT_VAT_RATE } from '../settings/vat';
import { toTagRef } from '../tags/tag-color';
import { TagsService } from '../tags/tags.service';
import { UsersService } from '../users/users.service';
import { DealCloseGuardRegistry } from './deal-close-guard.registry';
import { resolveStageMove } from './deal-stage';
import { createdAtRange, dateRangeOn } from '../common/created-range';
import {
  closedDeals,
  type ClosedDeals,
  type ClosedPerson,
} from './closed-deals';
import { moneyLines, stageLines, type StageGroup } from './pipeline-summary';
import {
  assertCanChangeLink,
  linkValue,
  resolveLink,
} from './deal-catalog-link';
import {
  resolveCreateMoney,
  resolveCreateVat,
  resolveUpdateMoney,
  resolveUpdateVat,
  type DealMoneyUpdate,
} from './deal-money';
import type {
  CreateDealDto,
  DealFieldsDto,
  DealVatSplitDto,
  MoveDealStageDto,
  UpdateDealDto,
} from './dto/deal-fields.dto';
import type {
  DealBoardDto,
  DealFiltersDto,
  DealSort,
  ListDealsDto,
} from './dto/list-deals.dto';
import type {
  DealBoard,
  DealCatalogItem,
  DealDetail,
  DealListItem,
  DealStageMove,
  PipelineSummary,
  QuotationDealFacts,
} from './deals.types';
import type { VatSplitResult } from '../catalog/catalog.types';

const MODULE = PermissionModule.DEALS;
const CONTACTS_MODULE = PermissionModule.CONTACTS;
const ACCOUNTS_MODULE = PermissionModule.ACCOUNTS;
const CATALOG_MODULE = PermissionModule.CATALOG;

const MSG_NOT_FOUND = 'Deal not found';
const MSG_ARCHIVED_CHANGES = 'Unarchive this deal before changing it';
const MSG_ALREADY_ARCHIVED = 'This deal is already archived';
const MSG_NOT_ARCHIVED = 'This deal is not archived';
const MSG_EMPTY_UPDATE = 'Change at least one field';
const MSG_VERSION =
  'This deal was changed by someone else, so nothing was changed.';
const MSG_CHANGED =
  'This deal was just changed by someone else. Reload and try again';
const MSG_PRICE_FROM_QUOTATION = 'The price comes from the accepted quotation';
/** The deal fields an accepted quotation owns (plan 22, 5.13). */
const BILLING_FIELDS = ['amount', 'currency', 'vatMode', 'billingInterval'];
const MSG_SAVE_FAILED = 'Failed to save deal';
const MSG_LOAD_FAILED = 'Failed to load deals';
const UPDATE_FIELDS = AUDIT_FIELD_ALLOW_LIST['deal.updated'] ?? [];

const USER_REF_SELECT = { id: true, name: true, isActive: true } as const;
const STAGE_REF_SELECT = {
  id: true,
  name: true,
  type: true,
  systemKey: true,
} as const;

const LIST_INCLUDE = {
  owner: { select: PERSON_REF_SELECT },
  account: {
    select: {
      id: true,
      name: true,
      status: true,
      archivedAt: true,
      ownerId: true,
    },
  },
  primaryContact: {
    select: {
      id: true,
      firstName: true,
      lastName: true,
      archivedAt: true,
      ownerId: true,
    },
  },
  stage: { select: STAGE_REF_SELECT },
  tags: {
    select: { tag: { select: { id: true, name: true, color: true } } },
    orderBy: { tag: { name: 'asc' } },
  },
} satisfies Prisma.DealInclude;

const DETAIL_INCLUDE = {
  ...LIST_INCLUDE,
  createdBy: { select: USER_REF_SELECT },
  /** The accepted quotation the deal's figures follow (plan 22, 5.13). */
  quotations: {
    where: { status: 'ACCEPTED' },
    orderBy: { version: 'desc' },
    take: 1,
    select: { id: true, number: true, version: true },
  },
} satisfies Prisma.DealInclude;

type ListRecord = Prisma.DealGetPayload<{ include: typeof LIST_INCLUDE }>;
type DetailRecord = Prisma.DealGetPayload<{ include: typeof DETAIL_INCLUDE }>;
type DealDb = Pick<
  Prisma.TransactionClient,
  'deal' | 'service' | 'servicePackage'
>;
type LockedDeal = {
  archivedAt: Date | null;
  accountId: string;
  primaryContactId: string | null;
  stageId: string;
  pipelineId: string;
  updatedAt: Date;
};

/** What a new deal needs. The caller has already locked and checked company, contact and assignee. */
export type NewDealInput = DealFieldsDto & {
  accountId: string;
  primaryContactId?: string | null | undefined;
  tagIds?: readonly string[] | undefined;
  tagNames?: readonly string[] | undefined;
};

const SORT_MAP: Record<DealSort, Prisma.DealOrderByWithRelationInput> = {
  title: { title: 'asc' },
  '-title': { title: 'desc' },
  expectedCloseDate: { expectedCloseDate: { sort: 'asc', nulls: 'last' } },
  '-expectedCloseDate': { expectedCloseDate: { sort: 'desc', nulls: 'last' } },
  createdAt: { createdAt: 'asc' },
  '-createdAt': { createdAt: 'desc' },
  updatedAt: { updatedAt: 'asc' },
  '-updatedAt': { updatedAt: 'desc' },
};

function fullName(firstName: string, lastName: string | null): string {
  return lastName ? `${firstName} ${lastName}` : firstName;
}

/**
 * Owner ids two scopes both allow. Null is "everyone"; an empty list allows
 * nobody.
 */
function intersect(a: string[] | null, b: string[] | null): string[] | null {
  if (a === null) return b;
  if (b === null) return a;
  return a.filter((id) => b.includes(id));
}

function dateOnly(value: Date | null): string | null {
  return value === null ? null : value.toISOString().slice(0, 10);
}

function toDate(value: string | null | undefined): Date | null {
  return value ? new Date(`${value}T00:00:00.000Z`) : null;
}

/** A write time that is always after the stored one: Undo compares it. */
function bump(previous: Date): Date {
  return new Date(Math.max(Date.now(), previous.getTime() + 1));
}

@Injectable()
export class DealsService implements OwnedRecords, RecordAccess, OnModuleInit {
  private readonly logger = new Logger(DealsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly accounts: AccountsService,
    private readonly contacts: ContactsService,
    private readonly tags: TagsService,
    private readonly users: UsersService,
    private readonly pipelines: PipelinesService,
    private readonly settings: SettingsService,
    private readonly audit: AuditService,
    private readonly catalog: CatalogService,
    private readonly catalogUsage: CatalogUsageRegistry,
    private readonly closeGuards: DealCloseGuardRegistry,
  ) {}

  /** Deals count as "in use" for the catalog's delete check (plan 18, 5.4). */
  onModuleInit(): void {
    this.catalogUsage.register({
      key: 'deals',
      count: (db, companyId, ids) => this.countCatalogLinks(db, companyId, ids),
    });
  }

  /** Grouped count of deals of the company by catalog link, archived deals included. */
  async countCatalogLinks(
    db: Pick<Prisma.TransactionClient, 'deal'>,
    companyId: string,
    ids: CatalogUsageIds,
  ): Promise<CatalogUsageCounts> {
    const count = async (
      by: 'serviceId' | 'packageId',
      list: readonly string[],
    ): Promise<Map<string, number>> => {
      if (list.length === 0) return new Map();
      const rows = await db.deal.groupBy({
        by: [by],
        where: { companyId, [by]: { in: [...list] } },
        _count: { _all: true },
      });
      return new Map(
        rows.flatMap((row) => {
          const id = row[by];
          const n = typeof row._count === 'object' ? (row._count._all ?? 0) : 0;
          return id === null ? [] : [[id, n] as const];
        }),
      );
    };
    const [services, packages] = await Promise.all([
      count('serviceId', ids.serviceIds),
      count('packageId', ids.packageIds),
    ]);
    return { services, packages };
  }

  /** Pure preview for the deal value fields: reads no deal, writes nothing. */
  async previewVat(
    user: AuthUser,
    dto: DealVatSplitDto,
  ): Promise<VatSplitResult> {
    try {
      const rate = await this.settings.vatRate(user.companyId);
      const amount = normalizeAmount(dto.amount);
      assertAmountFits(amount, dto.currency);
      return {
        vatRate: rate,
        lines: [splitVat(amount, dto.vatMode, rate, dto.currency)],
      };
    } catch (error) {
      throw this.fail('previewVat', error, MSG_LOAD_FAILED);
    }
  }

  // --- OwnedRecords (reassign and handover) ----------------------------------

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
        : await tx.deal.updateManyAndReturn({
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
        : await tx.deal.findMany({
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
    const rows = await tx.deal.findMany({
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
    return db.deal.count({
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
        action: 'deal.reassigned',
        entityId: id,
        before: { ownerId: fromOwnerId },
        after: { ownerId: newOwnerId, via },
      })),
    );
  }

  // --- conversion ------------------------------------------------------------

  /** The deal as a lead conversion shows it; null without DEALS view or scope. */
  async conversionRef(
    db: Pick<Prisma.TransactionClient, 'deal'>,
    user: AuthUser,
    id: string,
  ): Promise<ConversionRef | null> {
    if (!hasPermission(user, MODULE, 'view')) return null;
    const row = await db.deal.findFirst({
      where: { id, ...this.scopeWhere(user) },
      select: { id: true, title: true },
    });
    return row ? { id: row.id, name: row.title } : null;
  }

  // --- RecordAccess (activities hang on deals through this) ------------------

  /** Where-fragment of the deals the reader may see; null without view. */
  viewWhere(user: AuthUser): Prisma.DealWhereInput | null {
    return hasPermission(user, MODULE, 'view') ? this.scopeWhere(user) : null;
  }

  /**
   * Global search (plan 27): the list's scope, archived rule and search
   * clauses. The company name shows, and matches, only for a visible company.
   * Null without DEALS view, so the group is left out.
   */
  async searchCandidates(
    user: AuthUser,
    q: string,
    take: number,
  ): Promise<SearchCandidate[] | null> {
    if (!hasPermission(user, MODULE, 'view')) return null;
    const base: Prisma.DealWhereInput = {
      ...this.scopeWhere(user),
      archivedAt: null,
    };
    const select = {
      id: true,
      title: true,
      updatedAt: true,
      stage: { select: { name: true, type: true } },
      account: { select: { name: true, ownerId: true } },
    } satisfies Prisma.DealSelect;
    const [prefix, matches] = await Promise.all([
      this.prisma.deal.findMany({
        where: {
          AND: [base, { title: { startsWith: q, mode: 'insensitive' } }],
        },
        orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
        take,
        select,
      }),
      this.prisma.deal.findMany({
        where: { AND: [base, ...this.searchClauses(user, q)] },
        orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
        take: SEARCH_CANDIDATES,
        select,
      }),
    ]);
    return mergeById(prefix, matches).map((row) => {
      const company =
        this.canSeeAccounts(user) &&
        isInScope(user, ACCOUNTS_MODULE, row.account.ownerId)
          ? row.account.name
          : null;
      return {
        hit: {
          kind: 'DEAL',
          id: row.id,
          title: row.title,
          subtitle: company,
          detail: null,
          status: { name: row.stage.name, type: row.stage.type },
          archived: false,
        },
        matchText: [row.title, company]
          .filter((text): text is string => text !== null)
          .map((text) => text.toLowerCase()),
        updatedAt: row.updatedAt,
      };
    });
  }

  async assertCanView(
    user: AuthUser,
    id: string,
  ): Promise<{ readOnly: boolean; ownerId: string }> {
    if (!hasPermission(user, MODULE, 'view')) {
      throw new ForbiddenException(FORBIDDEN_MESSAGE);
    }
    try {
      const row = await this.prisma.deal.findFirst({
        where: { id, ...this.scopeWhere(user) },
        select: { archivedAt: true, ownerId: true },
      });
      if (!row) throw new NotFoundException(MSG_NOT_FOUND);
      return { readOnly: row.archivedAt !== null, ownerId: row.ownerId };
    } catch (error) {
      throw this.fail('assertCanView', error, MSG_LOAD_FAILED);
    }
  }

  /** A Won or Lost deal still takes activities; only an archived one refuses. */
  async lockForChange(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    id: string,
  ): Promise<void> {
    if (!hasPermission(user, MODULE, 'edit')) {
      throw new ForbiddenException(FORBIDDEN_MESSAGE);
    }
    const row = await this.lockRow(tx, user, id, 'change');
    if (row.archivedAt !== null) {
      throw new ConflictException(MSG_ARCHIVED_CHANGES);
    }
  }

  /**
   * For a new quotation: locks the deal FOR NO KEY UPDATE and returns what the
   * quotation copies. The deal must be visible under DEALS and its owner in
   * the reader's QUOTATIONS scope as well; 404 otherwise (plan 19, 5.2).
   * Proformas pass PROFORMAS as `module` (plan 20, 5.1).
   */
  async lockForQuotation(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    dealId: string,
    module: PermissionModule = PermissionModule.QUOTATIONS,
  ): Promise<QuotationDealFacts> {
    if (!hasPermission(user, MODULE, 'view')) {
      throw new NotFoundException(MSG_NOT_FOUND);
    }
    const dealOwners = scopeUserIds(user, MODULE);
    const quotationOwners = scopeUserIds(user, module);
    const allowed = intersect(dealOwners, quotationOwners);
    if (allowed?.length === 0) throw new NotFoundException(MSG_NOT_FOUND);
    const facts = await this.lockQuotationFacts(
      tx,
      user.companyId,
      dealId,
      allowed,
    );
    if (facts === null) throw new NotFoundException(MSG_NOT_FOUND);
    return facts;
  }

  /**
   * As `lockForQuotation`, for a write on an existing quotation: no DEALS
   * check, because the quotation's own scope (QUOTATIONS, on the deal's
   * owner) was checked by the caller. Null when the deal is missing.
   */
  lockForQuotationWrite(
    tx: Prisma.TransactionClient,
    companyId: string,
    dealId: string,
  ): Promise<QuotationDealFacts | null> {
    return this.lockQuotationFacts(tx, companyId, dealId, null);
  }

  /**
   * The same facts without a lock, for reading a deal's quotations: the deal's
   * owner must be in the reader's QUOTATIONS scope. Null when out of scope.
   */
  async quotationDealRead(
    user: AuthUser,
    dealId: string,
    module: PermissionModule = PermissionModule.QUOTATIONS,
  ): Promise<QuotationDealFacts | null> {
    const owners = scopeUserIds(user, module);
    if (owners?.length === 0) return null;
    return this.lockQuotationFacts(
      this.prisma,
      user.companyId,
      dealId,
      owners,
      false,
    );
  }

  private async lockQuotationFacts(
    tx: Pick<Prisma.TransactionClient, '$queryRaw'>,
    companyId: string,
    dealId: string,
    owners: string[] | null,
    lock = true,
  ): Promise<QuotationDealFacts | null> {
    const scope =
      owners === null
        ? Prisma.empty
        : Prisma.sql`AND d."ownerId" IN (${Prisma.join(owners.map((owner) => Prisma.sql`${owner}::uuid`))})`;
    const [row] = await tx.$queryRaw<
      {
        id: string;
        title: string;
        ownerId: string;
        ownerName: string;
        accountId: string;
        accountName: string;
        stageType: PipelineStageType;
        archivedAt: Date | null;
        currency: string;
        billingInterval: BillingInterval;
        amount: string | null;
        vatMode: VatMode;
        serviceId: string | null;
        packageId: string | null;
        primaryContactId: string | null;
      }[]
    >`
      SELECT d."id"::text AS "id", d."title", d."ownerId"::text AS "ownerId",
        u."name" AS "ownerName", d."accountId"::text AS "accountId",
        a."name" AS "accountName", s."type"::text AS "stageType",
        d."archivedAt", d."currency"::text AS "currency",
        d."billingInterval"::text AS "billingInterval",
        d."amount"::text AS "amount", d."vatMode"::text AS "vatMode",
        d."serviceId"::text AS "serviceId", d."packageId"::text AS "packageId",
        d."primaryContactId"::text AS "primaryContactId"
      FROM "Deal" d
      JOIN "Account" a ON a."id" = d."accountId"
      JOIN "User" u ON u."id" = d."ownerId"
      JOIN "PipelineStage" s ON s."id" = d."stageId" AND s."pipelineId" = d."pipelineId"
      WHERE d."id" = ${dealId}::uuid AND d."companyId" = ${companyId}::uuid
        ${scope}
      ${lock ? Prisma.sql`FOR NO KEY UPDATE OF d` : Prisma.empty}`;
    if (!row) return null;
    return {
      id: row.id,
      title: row.title,
      ownerId: row.ownerId,
      ownerName: row.ownerName,
      accountId: row.accountId,
      accountName: row.accountName,
      stageType: row.stageType,
      archived: row.archivedAt !== null,
      currency: row.currency,
      billingInterval: row.billingInterval,
      amount: row.amount,
      vatMode: row.vatMode,
      serviceId: row.serviceId,
      packageId: row.packageId,
      primaryContactId: row.primaryContactId,
    };
  }

  /**
   * An accepted quotation moves its deal to the pipeline's Awaiting Payment
   * stage inside the accepter's transaction (plan 19, 5.8, decision 3). It
   * asks for no DEALS permission: the move is a consequence of the acceptance,
   * which already needed QUOTATIONS edit and scope. The caller holds the deal
   * lock. A deal that is not open, or is already there, is left as it is.
   */
  async moveToAwaitingPayment(
    tx: Prisma.TransactionClient,
    companyId: string,
    actorId: string | null,
    dealId: string,
  ): Promise<void> {
    const deal = await tx.deal.findFirst({
      where: { id: dealId, companyId },
      select: {
        pipelineId: true,
        stageId: true,
        updatedAt: true,
        stage: { select: { name: true, type: true, systemKey: true } },
      },
    });
    if (!deal) throw new NotFoundException(MSG_NOT_FOUND);
    if (
      deal.stage.type !== 'OPEN' ||
      deal.stage.systemKey === 'AWAITING_PAYMENT'
    ) {
      return;
    }
    const target = await this.pipelines.lockAwaitingPaymentStage(
      tx,
      companyId,
      deal.pipelineId,
    );
    if (target === null) throw new ConflictException(MSG_STAGE_GONE);
    const written = await tx.deal.updateMany({
      where: { id: dealId, companyId, stageId: deal.stageId },
      data: { stageId: target.id, updatedAt: bump(deal.updatedAt) },
    });
    if (written.count !== 1) throw new ConflictException(MSG_CHANGED);
    await tx.dealStageHistory.create({
      data: {
        companyId,
        dealId,
        fromStageId: deal.stageId,
        toStageId: target.id,
        changedById: actorId,
        changedAt: new Date(),
      },
      select: { id: true },
    });
    const change = diffFields(
      UPDATE_FIELDS,
      { stage: deal.stage.name },
      { stage: target.name },
    );
    if (change) {
      await this.audit.record(tx, { companyId, id: actorId }, [
        { action: 'deal.updated', entityId: dealId, ...change },
      ]);
    }
    this.logger.log(
      `[deals:moveToAwaitingPayment] actor=${actorId} deal=${dealId}`,
    );
  }

  /**
   * The same lock for the system (the webhook, the billing job and the
   * catch-up have no user): the company only (plan 22, 5.9).
   */
  lockForSystem(
    tx: Prisma.TransactionClient,
    companyId: string,
    dealId: string,
  ): Promise<QuotationDealFacts | null> {
    return this.lockQuotationFacts(tx, companyId, dealId, null);
  }

  /**
   * The first money of a deal wins it (plan 22, 5.2): an open deal moves to
   * the pipeline's Won stage with `closedAt`, one stage-history row and one
   * audit row. The caller holds the deal lock, so two payments, a webhook and
   * a retry run one after the other and the second finds the deal Won and
   * writes nothing. Returns true only when this call moved the deal. A Lost
   * or archived deal is left as it is (the setup guards make it impossible).
   */
  async winByPaymentWithin(
    tx: Prisma.TransactionClient,
    companyId: string,
    actorId: string | null,
    dealId: string,
  ): Promise<boolean> {
    const deal = await tx.deal.findFirst({
      where: { id: dealId, companyId },
      select: {
        pipelineId: true,
        stageId: true,
        updatedAt: true,
        archivedAt: true,
        stage: { select: { name: true, type: true } },
      },
    });
    if (!deal) throw new NotFoundException(MSG_NOT_FOUND);
    if (deal.stage.type === 'WON') return false;
    if (deal.stage.type !== 'OPEN' || deal.archivedAt !== null) {
      this.logger.warn(`[deals:winByPayment] deal=${dealId} not open, left`);
      return false;
    }
    const target = await this.pipelines.lockWonStage(
      tx,
      companyId,
      deal.pipelineId,
    );
    if (target === null) {
      this.logger.warn(`[deals:winByPayment] deal=${dealId} no Won stage`);
      return false;
    }
    const at = new Date();
    const written = await tx.deal.updateMany({
      where: { id: dealId, companyId, stageId: deal.stageId },
      data: {
        stageId: target.id,
        closedAt: at,
        updatedAt: bump(deal.updatedAt),
      },
    });
    if (written.count !== 1) throw new ConflictException(MSG_CHANGED);
    await tx.dealStageHistory.create({
      data: {
        companyId,
        dealId,
        fromStageId: deal.stageId,
        toStageId: target.id,
        changedById: actorId,
        changedAt: at,
      },
      select: { id: true },
    });
    const change = diffFields(
      UPDATE_FIELDS,
      { stage: deal.stage.name },
      { stage: target.name },
    );
    if (change) {
      await this.audit.record(tx, { companyId, id: actorId }, [
        { action: 'deal.updated', entityId: dealId, ...change },
      ]);
    }
    this.logger.log(`[deals:winByPayment] actor=${actorId} deal=${dealId}`);
    return true;
  }

  /**
   * An accepted quotation sets the deal's billing (plan 22, 5.13): interval,
   * currency, VAT option and rate, and the price of one period, all copied
   * from the quotation. Runs in the accepting transaction under the deal lock;
   * only changed fields are audited.
   */
  async followAcceptedQuotation(
    tx: Prisma.TransactionClient,
    companyId: string,
    actorId: string | null,
    dealId: string,
    quotation: {
      billingInterval: BillingInterval;
      currency: string;
      vatRate: Prisma.Decimal;
      vatAmount: Prisma.Decimal;
      total: Prisma.Decimal;
    },
  ): Promise<void> {
    const deal = await tx.deal.findFirst({
      where: { id: dealId, companyId },
      select: {
        amount: true,
        currency: true,
        billingInterval: true,
        vatMode: true,
        updatedAt: true,
      },
    });
    if (!deal) throw new NotFoundException(MSG_NOT_FOUND);
    const net = quotation.total.minus(quotation.vatAmount);
    const written = await tx.deal.updateMany({
      where: { id: dealId, companyId },
      data: {
        billingInterval: quotation.billingInterval,
        currency: quotation.currency,
        vatMode: 'ADDED',
        vatRate: quotation.vatRate,
        netAmount: net,
        vatAmount: quotation.vatAmount,
        amount: net,
        updatedAt: bump(deal.updatedAt),
      },
    });
    if (written.count !== 1) throw new ConflictException(MSG_CHANGED);
    const change = diffFields(
      UPDATE_FIELDS,
      {
        amount: deal.amount?.toFixed(2) ?? null,
        currency: deal.currency,
        billingInterval: deal.billingInterval,
        vatMode: deal.vatMode,
      },
      {
        amount: net.toFixed(2),
        currency: quotation.currency,
        billingInterval: quotation.billingInterval,
        vatMode: 'ADDED',
      },
    );
    if (change) {
      await this.audit.record(tx, { companyId, id: actorId }, [
        { action: 'deal.updated', entityId: dealId, ...change },
      ]);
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
      SELECT "ownerId"::text AS "ownerId", "archivedAt" FROM "Deal"
      WHERE "id" = ${id}::uuid AND "companyId" = ${companyId}::uuid
      FOR NO KEY UPDATE`;
    return row
      ? { ownerId: row.ownerId, readOnly: row.archivedAt !== null }
      : null;
  }

  // --- undo of a lead conversion (plan 11a) ----------------------------------

  /**
   * As `AccountsService.undoFacts`, for the lead's own deal. The stage type
   * (never the name) is reported even for a hidden deal: a Won or Lost deal
   * blocks the undo whoever asks.
   */
  async undoFacts(
    db: Pick<Prisma.TransactionClient, '$queryRaw' | 'deal'>,
    user: AuthUser,
    ctx: UndoContext,
    lock: boolean,
  ): Promise<DealUndoFacts> {
    const id = ctx.dealId;
    if (id === null) throw new ConflictException(MSG_UNDO_GONE);
    if (lock) {
      const locked = await db.$queryRaw<{ id: string }[]>`
        SELECT "id" FROM "Deal" WHERE "id" = ${id}::uuid
          AND "companyId" = ${user.companyId}::uuid FOR UPDATE`;
      if (locked.length === 0) throw new ConflictException(MSG_UNDO_GONE);
    }
    const row = await db.deal.findFirst({
      where: { id, companyId: user.companyId },
      select: {
        title: true,
        ownerId: true,
        accountId: true,
        primaryContactId: true,
        archivedAt: true,
        updatedAt: true,
        stage: { select: { type: true } },
        sourceLead: { select: { id: true } },
        engagement: { select: { id: true } },
        tags: {
          where: { createdAt: { gt: ctx.convertedAt } },
          take: 1,
          select: { id: true },
        },
        // Activities logged on the deal. Lead activities never link to a deal
        // (one home), so the filter is the same as for companies and contacts.
        // Follow-ups the conversion moved here from this lead do not count.
        _count: {
          select: {
            activities: { where: notFromLead(ctx.leadId) },
            // Files added to the deal itself. A lead's files are never linked
            // to a deal (one home), so only the deal's own count.
            attachments: { where: notFromLead(ctx.leadId) },
            quotations: true,
            proformas: true,
            followUps: {
              where: {
                OR: [
                  { convertedFromLeadId: null },
                  { convertedFromLeadId: { not: ctx.leadId } },
                ],
              },
            },
          },
        },
      },
    });
    if (!row) throw new ConflictException(MSG_UNDO_GONE);
    const visible =
      hasPermission(user, MODULE, 'view') &&
      isInScope(user, MODULE, row.ownerId);
    return {
      id,
      visible,
      name: visible ? row.title : null,
      archived: row.archivedAt !== null,
      changed: row.updatedAt > ctx.convertedAt || row.tags.length > 0,
      accountId: row.accountId,
      contactId: row.primaryContactId,
      stage: row.stage.type,
      otherLeads: row.sourceLead !== null && row.sourceLead.id !== ctx.leadId,
      // Later modules (payments) add their relation here.
      otherRecords:
        row._count.activities > 0 ||
        row._count.attachments > 0 ||
        row._count.quotations > 0 ||
        row._count.proformas > 0 ||
        row.engagement !== null ||
        row._count.followUps > 0,
    };
  }

  /**
   * Permanently deletes the deal a conversion created, with its whole stage
   * history, which the append-only trigger allows only for the one deal named
   * by a transaction-local setting. This is the only code that sets it, and it
   * is reset right after the history rows go.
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
    const row = await tx.deal.findFirst({
      where: { id, ...this.scopeWhere(user) },
      select: {
        title: true,
        amount: true,
        currency: true,
        ownerId: true,
        stage: { select: { name: true, type: true } },
      },
    });
    if (!row || row.stage.type !== 'OPEN') {
      throw new ConflictException(MSG_UNDO_GONE);
    }
    // Third argument true: local to this transaction, so it is gone at commit
    // or rollback and can never reach a pooled connection.
    await tx.$queryRaw`SELECT set_config('vista.deleting_deal_id', ${id}, true)`;
    await tx.dealStageHistory.deleteMany({
      where: { dealId: id, companyId: user.companyId },
    });
    await tx.$queryRaw`SELECT set_config('vista.deleting_deal_id', '', true)`;
    const result = await tx.deal.deleteMany({
      where: { id, ...this.scopeWhere(user) },
    });
    if (result.count !== 1) throw new ConflictException(MSG_UNDO_GONE);
    await this.audit.record(tx, user, [
      {
        action: 'deal.deleted',
        entityId: id,
        before: {
          title: row.title,
          amount: row.amount === null ? null : row.amount.toFixed(2),
          currency: row.currency,
          stage: row.stage.name,
          ownerId: row.ownerId,
          leadId,
        },
      },
    ]);
  }

  // --- reads -----------------------------------------------------------------

  async list(
    user: AuthUser,
    query: ListDealsDto,
  ): Promise<Paginated<DealListItem>> {
    const where = this.listWhere(user, query);
    try {
      const [total, rows] = await Promise.all([
        this.prisma.deal.count({ where }),
        this.prisma.deal.findMany({
          where,
          orderBy: [SORT_MAP[query.sort], { id: 'asc' }],
          skip: (query.page - 1) * query.limit,
          take: query.limit,
          include: LIST_INCLUDE,
        }),
      ]);
      const refs = await this.catalogRefs(this.prisma, user, rows);
      return {
        items: rows.map((row) => this.toListItem(user, row, refs)),
        total,
        page: query.page,
        limit: query.limit,
      };
    } catch (error) {
      throw this.fail('list', error, MSG_LOAD_FAILED);
    }
  }

  // --- export (plan 27, B2) ---------------------------------------------------

  /** The list's where-clause with the selected ids ANDed on; ids only narrow. */
  private exportWhere(
    user: AuthUser,
    query: ExportDealsDto,
  ): Prisma.DealWhereInput {
    const where = this.listWhere(user, query);
    return query.ids === undefined
      ? where
      : { AND: [where, { id: { in: query.ids } }] };
  }

  async exportCount(
    user: AuthUser,
    query: ExportDealsDto,
  ): Promise<ExportCount> {
    assertCanExport(user, MODULE);
    const where = this.exportWhere(user, query);
    return countExport({ logger: this.logger }, user, DEAL_EXPORT_SPEC, () =>
      this.prisma.deal.count({ where }),
    );
  }

  async exportFile(user: AuthUser, query: ExportDealsDto): Promise<ExportFile> {
    assertCanExport(user, MODULE);
    const where = this.exportWhere(user, query);
    return runExport(
      { prisma: this.prisma, audit: this.audit, logger: this.logger },
      {
        user,
        spec: DEAL_EXPORT_SPEC,
        query,
        reader: {
          count: (db) => db.deal.count({ where }),
          page: async (db, skip, take) => {
            const rows = await db.deal.findMany({
              where,
              orderBy: [SORT_MAP[query.sort], { id: 'asc' }],
              skip,
              take,
              include: LIST_INCLUDE,
            });
            const refs = await this.catalogRefs(db, user, rows);
            return rows.map((row) => this.toListItem(user, row, refs));
          },
        },
        describeFilters: () =>
          describeDealFilters(query, {
            users: (ids) => this.users.namesByIds(user, MODULE, ids),
            tags: (ids) => this.tags.namesByIds(user, ids),
            accounts: (ids) => this.accounts.namesByIds(user, ids),
            stages: (ids) => this.pipelines.stageNamesByIds(user, ids),
          }),
        search: query.search ?? null,
        sortedBy: sortInWords(query.sort),
      },
    );
  }

  /**
   * Every column in a fixed number of queries: one count per stage in a single
   * group-by, one id query per column (the limit applies to each) and one
   * query for all the cards. Nothing runs per deal.
   */
  async board(user: AuthUser, query: DealBoardDto): Promise<DealBoard> {
    const where = this.listWhere(user, query);
    const orderBy = [SORT_MAP[query.sort], { id: 'asc' as const }];
    try {
      const { stages } = await this.pipelines.defaultStages(
        this.prisma,
        user.companyId,
      );
      const [totals, columnIds] = await Promise.all([
        this.prisma.deal.groupBy({
          by: ['stageId'],
          where,
          _count: { _all: true },
        }),
        Promise.all(
          stages.map((stage) =>
            this.prisma.deal.findMany({
              where: { AND: [where, { stageId: stage.id }] },
              orderBy,
              take: query.limit,
              select: { id: true },
            }),
          ),
        ),
      ]);
      const ids = columnIds.flatMap((rows) => rows.map((row) => row.id));
      const cards =
        ids.length === 0
          ? []
          : await this.prisma.deal.findMany({
              where: { ...this.scopeWhere(user), id: { in: ids } },
              include: LIST_INCLUDE,
            });
      const refs = await this.catalogRefs(this.prisma, user, cards);
      const byId = new Map(cards.map((row) => [row.id, row]));
      const totalOf = new Map(
        totals.map((row) => [
          row.stageId,
          typeof row._count === 'object' ? (row._count._all ?? 0) : 0,
        ]),
      );
      return {
        columns: stages.map((stage, index) => ({
          stage,
          items: (columnIds[index] ?? []).flatMap((row) => {
            const card = byId.get(row.id);
            return card ? [this.toListItem(user, card, refs)] : [];
          }),
          total: totalOf.get(stage.id) ?? 0,
        })),
      };
    } catch (error) {
      throw this.fail('board', error, MSG_LOAD_FAILED);
    }
  }

  /**
   * Deals created in two company-date windows (plan 26 A2.11): the deals
   * list's own scope, archived rule and `createdFrom/createdTo` filter, so
   * each count equals the list's total for the same filters.
   */
  async createdCounts(
    user: AuthUser,
    windows: {
      thisMonth: { from: string; to: string };
      lastMonthToDate: { from: string; to: string };
    },
  ): Promise<{ createdThisMonth: number; createdLastMonthToDate: number }> {
    try {
      const count = (window: { from: string; to: string }): Promise<number> =>
        this.prisma.deal.count({
          where: this.listWhere(user, {
            archived: false,
            sort: '-createdAt',
            createdFrom: window.from,
            createdTo: window.to,
          }),
        });
      const [createdThisMonth, createdLastMonthToDate] = await Promise.all([
        count(windows.thisMonth),
        count(windows.lastMonthToDate),
      ]);
      return { createdThisMonth, createdLastMonthToDate };
    } catch (error) {
      throw this.fail('createdCounts', error, MSG_LOAD_FAILED);
    }
  }

  /** The default pipeline's current stages, or null when there is none. */
  async defaultStages(user: AuthUser): Promise<PipelineStage[] | null> {
    try {
      return (await this.pipelines.getDefault(user)).stages;
    } catch (error) {
      if (error instanceof NotFoundException) return null;
      throw this.fail('defaultStages', error, MSG_LOAD_FAILED);
    }
  }

  /**
   * The dashboard's open-deal figures (plan 26). Same scope and not-archived
   * rule as the list, over every current OPEN stage, so `openDeals` equals the
   * list's `total` for `stage=<openStageIds>`. `ownerId` only narrows (ANDed
   * with the scope). Money is summed per stage, currency and billing interval
   * by the database, then weighed per line (`pipeline-summary.ts`). Pass
   * `stages` (from `defaultStages`) to share one load between calls; null or
   * no pipeline gives empty figures.
   */
  async pipelineSummary(
    user: AuthUser,
    input: ReportNarrowing & {
      ownerId?: string;
      stages?: PipelineStage[] | null;
    },
  ): Promise<PipelineSummary> {
    try {
      const empty: PipelineSummary = {
        openDeals: 0,
        awaitingPayment: 0,
        withoutAmount: 0,
        byCurrency: [],
        openStageIds: [],
        awaitingPaymentStageId: null,
        byStage: [],
        wonStageId: null,
      };
      const stages =
        input.stages === undefined
          ? await this.defaultStages(user)
          : input.stages;
      if (stages === null) return empty;
      const wonStageId =
        stages.find((stage) => stage.type === 'WON')?.id ?? null;
      const open = stages.filter((stage) => stage.type === 'OPEN');
      const openStageIds = open.map((stage) => stage.id);
      const awaiting = open.find(
        (stage) => stage.systemKey === 'AWAITING_PAYMENT',
      );
      // The owner, the staff filter and the report scope only narrow: they are
      // ANDed with the scope, never replace it.
      const narrowing: Prisma.DealWhereInput[] = [
        ...(input.ownerId === undefined ? [] : [{ ownerId: input.ownerId }]),
        ...narrowingClauses(user, input, 'ownerId'),
      ];
      const where: Prisma.DealWhereInput = {
        ...this.scopeWhere(user),
        archivedAt: null,
        stageId: { in: openStageIds },
        ...(narrowing.length === 0 ? {} : { AND: narrowing }),
      };
      const groups = await this.prisma.deal.groupBy({
        by: ['stageId', 'currency', 'billingInterval'],
        where,
        _sum: { netAmount: true },
        _count: { _all: true, netAmount: true },
      });
      const probability = new Map(
        open.map((stage) => [stage.id, stage.probability] as const),
      );
      let openDeals = 0;
      let awaitingPayment = 0;
      let priced = 0;
      const money: StageGroup[] = [];
      for (const group of groups) {
        openDeals += group._count._all;
        priced += group._count.netAmount;
        if (group.stageId === awaiting?.id) {
          awaitingPayment += group._count._all;
        }
        money.push({
          stageId: group.stageId,
          deals: group._count._all,
          probability: probability.get(group.stageId) ?? 0,
          currency: group.currency,
          billingInterval: group.billingInterval,
          net: group._sum.netAmount,
          priced: group._count.netAmount,
        });
      }
      return {
        openDeals,
        awaitingPayment,
        withoutAmount: openDeals - priced,
        byCurrency: moneyLines(money),
        openStageIds,
        awaitingPaymentStageId: awaiting?.id ?? null,
        byStage: stageLines(open, money),
        wonStageId,
      };
    } catch (error) {
      throw this.fail('pipelineSummary', error, MSG_LOAD_FAILED);
    }
  }

  /**
   * Deals won and lost in a period (plan 26 B, BQ3): the deals list's own
   * scope, archived rule and `closedFrom/closedTo` filter over the default
   * pipeline's Won and Lost stages (found by type), plus the report scope and
   * the staff filter on the owner. So each count equals the list's total for
   * `stage` + `closed` (+ `reason`). One group-by and one name read. Pass
   * `stages` (from `defaultStages`) to share one load; no pipeline, or one
   * without a Won or Lost stage, gives nothing closed.
   */
  async closedSummary(
    user: AuthUser,
    window: { from: string; to: string },
    input: ReportNarrowing & { stages?: PipelineStage[] | null },
  ): Promise<
    ClosedDeals & { wonStageId: string | null; lostStageId: string | null }
  > {
    try {
      const stages =
        input.stages === undefined
          ? await this.defaultStages(user)
          : input.stages;
      const wonStageId =
        stages?.find((stage) => stage.type === 'WON')?.id ?? null;
      const lostStageId =
        stages?.find((stage) => stage.type === 'LOST')?.id ?? null;
      if (wonStageId === null || lostStageId === null) {
        return {
          ...closedDeals([], { wonStageId: '', lostStageId: '' }, new Map()),
          wonStageId,
          lostStageId,
        };
      }
      const where: Prisma.DealWhereInput = {
        AND: [
          this.listWhere(user, {
            archived: false,
            sort: '-createdAt',
            stageIds: [wonStageId, lostStageId],
            closedFrom: window.from,
            closedTo: window.to,
          }),
          ...narrowingClauses(user, input, 'ownerId'),
        ],
      };
      const groups = await this.prisma.deal.groupBy({
        by: ['stageId', 'ownerId', 'currency', 'billingInterval', 'lostReason'],
        where,
        _sum: { netAmount: true },
        _count: { _all: true, netAmount: true },
      });
      const ownerIds = [...new Set(groups.map((group) => group.ownerId))];
      const people =
        ownerIds.length === 0
          ? []
          : await this.prisma.user.findMany({
              where: { companyId: user.companyId, id: { in: ownerIds } },
              select: { id: true, name: true, isActive: true },
            });
      const owners = new Map<string, ClosedPerson>(
        people.map((person) => [
          person.id,
          { id: person.id, name: person.name, active: person.isActive },
        ]),
      );
      return {
        ...closedDeals(
          groups.map((group) => ({
            stageId: group.stageId,
            ownerId: group.ownerId,
            currency: group.currency,
            billingInterval: group.billingInterval,
            lostReason: group.lostReason,
            deals: group._count._all,
            priced: group._count.netAmount,
            net: group._sum.netAmount,
          })),
          { wonStageId, lostStageId },
          owners,
        ),
        wonStageId,
        lostStageId,
      };
    } catch (error) {
      throw this.fail('closedSummary', error, MSG_LOAD_FAILED);
    }
  }

  /**
   * The deals that are won, for the lead funnel's last step (plan 26 A2): the
   * reader's DEALS scope, not archived, in the default pipeline's Won stage.
   * One definition, so the funnel and the Won stage of `/deals` agree.
   */
  wonWhere(user: AuthUser, narrowing?: ReportNarrowing): Prisma.DealWhereInput {
    const extra = narrowingClauses(user, narrowing, 'ownerId');
    return {
      ...this.scopeWhere(user),
      archivedAt: null,
      ...(extra.length === 0 ? {} : { AND: extra }),
      stage: {
        is: {
          type: 'WON',
          archivedAt: null,
          pipeline: { is: { isDefault: true } },
        },
      },
    };
  }

  async get(user: AuthUser, id: string): Promise<DealDetail> {
    try {
      return await this.loadDetail(this.prisma, user, id);
    } catch (error) {
      throw this.fail('get', error, MSG_LOAD_FAILED);
    }
  }

  async stageHistory(
    user: AuthUser,
    id: string,
    { page, limit }: HistoryQueryDto,
  ): Promise<Paginated<DealStageMove>> {
    try {
      await this.requireVisible(user, id);
      const where = { companyId: user.companyId, dealId: id };
      const [total, rows] = await Promise.all([
        this.prisma.dealStageHistory.count({ where }),
        this.prisma.dealStageHistory.findMany({
          where,
          orderBy: [{ changedAt: 'desc' }, { id: 'asc' }],
          skip: (page - 1) * limit,
          take: limit,
          select: {
            id: true,
            changedAt: true,
            fromStage: { select: STAGE_REF_SELECT },
            toStage: { select: STAGE_REF_SELECT },
            changedBy: { select: USER_REF_SELECT },
          },
        }),
      ]);
      return {
        items: rows.map((row) => ({
          id: row.id,
          from: row.fromStage,
          to: row.toStage,
          by: row.changedBy,
          at: row.changedAt.toISOString(),
        })),
        total,
        page,
        limit,
      };
    } catch (error) {
      throw this.fail('stageHistory', error, 'Failed to load stage history');
    }
  }

  // --- writes ----------------------------------------------------------------

  async create(user: AuthUser, dto: CreateDealDto): Promise<DealDetail> {
    try {
      const ownerId = dto.ownerId ?? user.id;
      if (ownerId !== user.id && !hasPermission(user, MODULE, 'assign')) {
        throw new ForbiddenException(FORBIDDEN_MESSAGE);
      }
      const created = await this.write(async (tx) => {
        // Lock order: assignee, company, contact, then the stage (plan 5.7).
        if (ownerId !== user.id) {
          await this.users.lockAssignee(tx, user, ownerId, [MODULE], 'ownerId');
        }
        await this.accounts.lockForLink(tx, user, dto.accountId);
        if (dto.primaryContactId) {
          await this.contacts.lockForLink(
            tx,
            user,
            dto.primaryContactId,
            dto.accountId,
          );
        }
        const { id } = await this.createWithin(tx, user, dto, ownerId);
        return this.loadDetail(tx, user, id);
      });
      this.logger.log(
        `[deals:create] actor=${user.id} deal=${created.id} changes=${this.providedFields(dto).join(',')}`,
      );
      return created;
    } catch (error) {
      throw this.fail('create', error, MSG_SAVE_FAILED);
    }
  }

  /**
   * Body of create, for callers that already hold a transaction (conversion).
   * The caller has locked and checked the company, contact and assignee. The
   * deal starts in the first stage, which is locked FOR SHARE here. Planned
   * refusals are HttpExceptions; database errors are raw and the caller maps
   * them.
   */
  async createWithin(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    input: NewDealInput,
    ownerId: string,
  ): Promise<{ id: string }> {
    const options = await this.settings.currencies(user.companyId, tx);
    const money = resolveCreateMoney(input, options);
    const link = resolveLink(
      { serviceId: null, packageId: null },
      { serviceId: input.serviceId, packageId: input.packageId },
    );
    assertCanChangeLink(
      link.changed,
      hasPermission(user, CATALOG_MODULE, 'view'),
    );
    const rate =
      money.amount === null
        ? DEFAULT_VAT_RATE
        : await this.settings.vatRate(user.companyId, tx);
    const vat = resolveCreateVat(money, input.vatMode, rate);
    const stage = await this.pipelines.lockFirstStage(tx, user.companyId);
    // The new deal has no lock of its own yet; the catalog row is locked FOR SHARE.
    if (link.target !== null) {
      await this.catalog.lockPickable(tx, user.companyId, link.target, null);
    }
    const created = await tx.deal.create({
      data: {
        companyId: user.companyId,
        ownerId,
        createdById: user.id,
        title: input.title,
        accountId: input.accountId,
        primaryContactId: input.primaryContactId ?? null,
        pipelineId: stage.pipelineId,
        stageId: stage.id,
        amount: money.amount,
        currency: money.currency,
        vatMode: vat.vatMode,
        vatRate: vat.vatRate,
        netAmount: vat.netAmount,
        vatAmount: vat.vatAmount,
        serviceId: link.next.serviceId,
        packageId: link.next.packageId,
        billingInterval: input.billingInterval ?? 'ONE_TIME',
        expectedCloseDate: toDate(input.expectedCloseDate),
      },
      select: { id: true },
    });
    await tx.dealStageHistory.create({
      data: {
        companyId: user.companyId,
        dealId: created.id,
        fromStageId: null,
        toStageId: stage.id,
        changedById: user.id,
      },
      select: { id: true },
    });
    if (input.tagIds !== undefined || input.tagNames !== undefined) {
      await this.tags.replaceLinks(
        tx,
        user,
        { dealId: created.id },
        { tagIds: input.tagIds, tagNames: input.tagNames },
      );
    }
    await this.audit.record(tx, user, [
      { action: 'deal.created', entityId: created.id, after: { ownerId } },
    ]);
    return { id: created.id };
  }

  async update(
    user: AuthUser,
    id: string,
    dto: UpdateDealDto,
    version?: string,
  ): Promise<DealDetail> {
    const sent = Object.values(dto).some((value) => value !== undefined);
    if (!sent) throw new BadRequestException(MSG_EMPTY_UPDATE);
    const tagsSent = dto.tagIds !== undefined || dto.tagNames !== undefined;
    try {
      const result = await this.write(async (tx) => {
        const existing = await tx.deal.findFirst({
          where: { id, ...this.scopeWhere(user) },
          select: { accountId: true, primaryContactId: true, archivedAt: true },
        });
        if (!existing) throw new NotFoundException(MSG_NOT_FOUND);
        if (existing.archivedAt !== null) {
          throw new ConflictException(MSG_ARCHIVED_CHANGES);
        }

        // A link is validated only when its id really changes, so a deal whose
        // company is hidden or archived can still be edited.
        const targetAccountId = dto.accountId ?? existing.accountId;
        const accountChanged = targetAccountId !== existing.accountId;
        const targetContactId: string | null =
          dto.primaryContactId !== undefined
            ? dto.primaryContactId
            : accountChanged
              ? null
              : existing.primaryContactId;
        const contactChanged = targetContactId !== existing.primaryContactId;

        // Lock order: company, contact, then the deal (plan 5.7).
        if (accountChanged) {
          await this.accounts.lockForLink(tx, user, targetAccountId);
        }
        if (
          targetContactId !== null &&
          (contactChanged ||
            (accountChanged && dto.primaryContactId !== undefined))
        ) {
          await this.contacts.lockForLink(
            tx,
            user,
            targetContactId,
            targetAccountId,
          );
        }
        const locked = await this.lockRow(tx, user, id);
        if (locked.archivedAt !== null) {
          throw new ConflictException(MSG_ARCHIVED_CHANGES);
        }
        if (
          locked.accountId !== existing.accountId ||
          locked.primaryContactId !== existing.primaryContactId
        ) {
          throw new ConflictException(MSG_CHANGED);
        }
        // A deal with a client setup keeps its company (plan 21, 5.9).
        if (accountChanged) {
          await this.closeGuards.assertCanClose(tx, {
            companyId: user.companyId,
            dealId: id,
            action: 'MOVE_COMPANY',
          });
        }
        const before = await tx.deal.findFirst({
          where: { id, ...this.scopeWhere(user) },
          include: LIST_INCLUDE,
        });
        if (!before) throw new NotFoundException(MSG_NOT_FOUND);
        if (
          version !== undefined &&
          version !== `"${before.updatedAt.toISOString()}"`
        ) {
          throw new PreconditionFailedException(MSG_VERSION);
        }

        const data: Prisma.DealUncheckedUpdateManyInput = {};
        // The same changes in the plain form History compares.
        const next: Record<string, unknown> = {};
        const changes: string[] = [];

        if (dto.title !== undefined) {
          data.title = dto.title;
          next.title = dto.title;
          changes.push('title');
        }
        let money: DealMoneyUpdate = {
          currency: before.currency,
          amount: before.amount?.toFixed(2) ?? null,
          currencyChanged: false,
          amountChanged: false,
        };
        if (dto.currency !== undefined || dto.amount !== undefined) {
          const options = await this.settings.currencies(user.companyId, tx);
          money = resolveUpdateMoney(
            {
              currency: before.currency,
              amount: before.amount?.toFixed(2) ?? null,
            },
            dto,
            options,
          );
          if (money.amountChanged) {
            data.amount = money.amount;
            next.amount = money.amount;
            changes.push('amount');
          }
          if (money.currencyChanged) {
            data.currency = money.currency;
            next.currency = money.currency;
            changes.push('currency');
          }
        }
        // The split is worked out again only when the amount, the currency or
        // the VAT option changes; otherwise the stored one stays (plan 18, 5.3).
        if (
          dto.vatMode !== undefined ||
          money.amountChanged ||
          money.currencyChanged
        ) {
          const rate = await this.settings.vatRate(user.companyId, tx);
          const vat = resolveUpdateVat(
            {
              vatMode: before.vatMode,
              vatRate: before.vatRate?.toFixed(2) ?? null,
              netAmount: before.netAmount?.toFixed(2) ?? null,
              vatAmount: before.vatAmount?.toFixed(2) ?? null,
            },
            money,
            dto.vatMode,
            rate,
          );
          if (vat.vatModeChanged) {
            data.vatMode = vat.vatMode;
            next.vatMode = vat.vatMode;
            changes.push('vatMode');
          }
          if (vat.splitChanged) {
            data.vatRate = vat.vatRate;
            data.netAmount = vat.netAmount;
            data.vatAmount = vat.vatAmount;
          }
        }
        const currentLink = {
          serviceId: before.serviceId,
          packageId: before.packageId,
        };
        const link = resolveLink(currentLink, {
          serviceId: dto.serviceId,
          packageId: dto.packageId,
        });
        if (link.changed) {
          assertCanChangeLink(
            true,
            hasPermission(user, CATALOG_MODULE, 'view'),
          );
          // After the deal's own lock: the catalog row is locked FOR SHARE.
          const names = new Map<string, string>();
          if (link.target !== null) {
            const picked = await this.catalog.lockPickable(
              tx,
              user.companyId,
              link.target,
              before.serviceId !== null
                ? { kind: 'SERVICE', id: before.serviceId }
                : before.packageId !== null
                  ? { kind: 'PACKAGE', id: before.packageId }
                  : null,
            );
            names.set(link.target.id, picked.name);
          }
          data.serviceId = link.next.serviceId;
          data.packageId = link.next.packageId;
          next.catalogItem = linkValue(link.next, names);
          changes.push('catalogItem');
        }
        if (dto.billingInterval !== undefined) {
          data.billingInterval = dto.billingInterval;
          next.billingInterval = dto.billingInterval;
          changes.push('billingInterval');
        }
        if (dto.expectedCloseDate !== undefined) {
          data.expectedCloseDate = toDate(dto.expectedCloseDate);
          next.expectedCloseDate = dto.expectedCloseDate;
          changes.push('expectedCloseDate');
        }
        if (accountChanged) {
          data.accountId = targetAccountId;
          next.accountId = targetAccountId;
          changes.push('accountId');
        }
        if (contactChanged) {
          data.primaryContactId = targetContactId;
          next.primaryContactId = targetContactId;
          changes.push('primaryContactId');
        }

        // The price and billing of a deal with an accepted quotation come from
        // that quotation (plan 22, 5.13). The deal lock keeps the answer stable.
        if (BILLING_FIELDS.some((field) => changes.includes(field))) {
          const accepted = await tx.deal.findFirst({
            where: {
              id,
              companyId: user.companyId,
              quotations: { some: { status: 'ACCEPTED' } },
            },
            select: { id: true },
          });
          if (accepted) throw new ConflictException(MSG_PRICE_FROM_QUOTATION);
        }

        // Guarded write, always run (also keeps the row locked for tag-only edits).
        const written = await tx.deal.updateMany({
          where: {
            id,
            ...this.scopeWhere(user),
            archivedAt: null,
            accountId: existing.accountId,
          },
          data: { ...data, updatedAt: bump(before.updatedAt) },
        });
        if (written.count === 0) {
          const now = await tx.deal.findFirst({
            where: { id, ...this.scopeWhere(user) },
            select: { archivedAt: true },
          });
          if (!now) throw new NotFoundException(MSG_NOT_FOUND);
          throw new ConflictException(
            now.archivedAt !== null ? MSG_ARCHIVED_CHANGES : MSG_CHANGED,
          );
        }
        if (tagsSent) {
          await this.tags.replaceLinks(
            tx,
            user,
            { dealId: id },
            { tagIds: dto.tagIds, tagNames: dto.tagNames },
          );
          changes.push('tags');
        }

        const detail = await this.loadDetail(tx, user, id);
        const tagChange = tagsSent
          ? diffTagsById(
              before.tags.map(({ tag }) => tag),
              detail.tags,
            )
          : null;
        const beforeNames = new Map<string, string>();
        if (changes.includes('catalogItem')) {
          const beforeRefs = await this.catalog.refs(
            user.companyId,
            {
              serviceIds: currentLink.serviceId ? [currentLink.serviceId] : [],
              packageIds: currentLink.packageId ? [currentLink.packageId] : [],
            },
            tx,
          );
          for (const map of [beforeRefs.services, beforeRefs.packages]) {
            for (const [itemId, ref] of map) beforeNames.set(itemId, ref.name);
          }
        }
        const auditChange = diffFields(
          UPDATE_FIELDS,
          {
            title: before.title,
            amount: before.amount?.toFixed(2) ?? null,
            currency: before.currency,
            billingInterval: before.billingInterval,
            vatMode: before.vatMode,
            catalogItem: linkValue(currentLink, beforeNames),
            expectedCloseDate: dateOnly(before.expectedCloseDate),
            accountId: before.accountId,
            primaryContactId: before.primaryContactId,
            tags: tagChange?.before,
          },
          { ...next, tags: tagChange?.after },
        );
        if (auditChange) {
          await this.audit.record(tx, user, [
            { action: 'deal.updated', entityId: id, ...auditChange },
          ]);
        }
        return { detail, changes };
      });
      this.logger.log(
        `[deals:update] actor=${user.id} deal=${id} changes=${result.changes.join(',')}`,
      );
      return result.detail;
    } catch (error) {
      throw this.fail('update', error, MSG_SAVE_FAILED);
    }
  }

  /**
   * The only way to change a stage (plan 5.4). Locks the deal, then the old
   * and new stage rows, then lets `resolveStageMove` decide. Won is refused
   * for everyone. Every real stage change writes one DealStageHistory row and
   * one audit row in the same transaction. Undo is an ordinary move back.
   */
  async moveStage(
    user: AuthUser,
    id: string,
    dto: MoveDealStageDto,
    version?: string,
  ): Promise<DealDetail> {
    try {
      const result = await this.write(async (tx) => {
        const locked = await this.lockRow(tx, user, id);
        if (locked.archivedAt !== null) {
          throw new ConflictException(MSG_ARCHIVED_CHANGES);
        }
        const before = await tx.deal.findFirst({
          where: { id, ...this.scopeWhere(user) },
          include: LIST_INCLUDE,
        });
        if (!before) throw new NotFoundException(MSG_NOT_FOUND);
        if (
          version !== undefined &&
          version !== `"${before.updatedAt.toISOString()}"`
        ) {
          throw new PreconditionFailedException(MSG_VERSION);
        }

        const stages = await this.pipelines.lockStages(
          tx,
          user.companyId,
          locked.pipelineId,
          [locked.stageId, dto.stageId],
        );
        const target = stages.find((stage) => stage.id === dto.stageId);
        const current = stages.find((stage) => stage.id === locked.stageId);
        if (!target || target.archivedAt !== null || !current) {
          throw new ConflictException(MSG_STAGE_GONE);
        }

        // A deal with a client setup cannot be marked lost (plan 21, 5.9).
        if (target.type === 'LOST' && current.type !== 'LOST') {
          await this.closeGuards.assertCanClose(tx, {
            companyId: user.companyId,
            dealId: id,
            action: 'LOST',
          });
        }
        const at = new Date();
        const move = resolveStageMove(
          {
            stage: { id: current.id, type: current.type },
            closedAt: before.closedAt,
            lostReason: before.lostReason,
            lostNote: before.lostNote,
          },
          {
            to: { id: target.id, type: target.type },
            lostReason: dto.lostReason,
            lostNote: dto.lostNote,
          },
          at,
        );
        if (move === null) {
          return {
            detail: await this.loadDetail(tx, user, id),
            changes: [] as string[],
          };
        }

        const written = await tx.deal.updateMany({
          where: {
            id,
            ...this.scopeWhere(user),
            archivedAt: null,
            stageId: locked.stageId,
          },
          data: { ...move.data, updatedAt: bump(before.updatedAt) },
        });
        if (written.count !== 1) throw new ConflictException(MSG_CHANGED);
        if (move.stageChanged) {
          await tx.dealStageHistory.create({
            data: {
              companyId: user.companyId,
              dealId: id,
              fromStageId: current.id,
              toStageId: target.id,
              changedById: user.id,
              changedAt: at,
            },
            select: { id: true },
          });
        }
        const auditChange = diffFields(
          UPDATE_FIELDS,
          {
            stage: current.name,
            lostReason: before.lostReason,
            lostNote: before.lostNote,
          },
          {
            stage: move.stageChanged ? target.name : undefined,
            lostReason: move.data.lostReason,
            lostNote: move.data.lostNote,
          },
        );
        if (auditChange) {
          await this.audit.record(tx, user, [
            { action: 'deal.updated', entityId: id, ...auditChange },
          ]);
        }
        const changes = [
          ...(move.stageChanged ? ['stage'] : []),
          ...(move.data.lostReason !== undefined ? ['lostReason'] : []),
          ...(move.data.lostNote !== undefined ? ['lostNote'] : []),
        ];
        return { detail: await this.loadDetail(tx, user, id), changes };
      });
      if (result.changes.length > 0) {
        this.logger.log(
          `[deals:moveStage] actor=${user.id} deal=${id} changes=${result.changes.join(',')}`,
        );
      }
      return result.detail;
    } catch (error) {
      throw this.fail('moveStage', error, MSG_SAVE_FAILED);
    }
  }

  archive(user: AuthUser, id: string): Promise<DealDetail> {
    return this.setArchived(user, id, true);
  }

  unarchive(user: AuthUser, id: string): Promise<DealDetail> {
    return this.setArchived(user, id, false);
  }

  // --- helpers ---------------------------------------------------------------

  private async setArchived(
    user: AuthUser,
    id: string,
    archive: boolean,
  ): Promise<DealDetail> {
    const method = archive ? 'archive' : 'unarchive';
    try {
      const detail = await this.write(async (tx) => {
        const locked = await this.lockRow(tx, user, id);
        if (archive && locked.archivedAt === null) {
          await this.closeGuards.assertCanClose(tx, {
            companyId: user.companyId,
            dealId: id,
            action: 'ARCHIVE',
          });
        }
        const result = await tx.deal.updateMany({
          where: {
            id,
            ...this.scopeWhere(user),
            archivedAt: archive ? null : { not: null },
          },
          data: {
            archivedAt: archive ? new Date() : null,
            updatedAt: bump(locked.updatedAt),
          },
        });
        if (result.count === 0) {
          throw new ConflictException(
            archive ? MSG_ALREADY_ARCHIVED : MSG_NOT_ARCHIVED,
          );
        }
        await this.audit.record(tx, user, [
          {
            action: archive ? 'deal.archived' : 'deal.unarchived',
            entityId: id,
          },
        ]);
        return this.loadDetail(tx, user, id);
      });
      this.logger.log(
        `[deals:${method}] actor=${user.id} deal=${id} changes=archivedAt`,
      );
      return detail;
    } catch (error) {
      throw this.fail(method, error, MSG_SAVE_FAILED);
    }
  }

  /** One transaction; once more after a deadlock, then the caller maps it to 409. */
  private async write<T>(
    operation: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    try {
      return await this.prisma.$transaction(operation, DEFAULT_TX_OPTIONS);
    } catch (error) {
      if (!isDeadlock(error)) throw error;
      return await this.prisma.$transaction(operation, DEFAULT_TX_OPTIONS);
    }
  }

  /**
   * Locks the deal inside the user's company and scope; 404 otherwise.
   * `update` (FOR UPDATE) is for writes to the deal; `change` (FOR NO KEY
   * UPDATE) is for things that hang on it, such as activities.
   */
  private async lockRow(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    id: string,
    mode: 'update' | 'change' = 'update',
  ): Promise<LockedDeal> {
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
    const [row] = await tx.$queryRaw<LockedDeal[]>`
      SELECT "archivedAt", "accountId"::text AS "accountId",
        "primaryContactId"::text AS "primaryContactId",
        "stageId"::text AS "stageId", "pipelineId"::text AS "pipelineId",
        "updatedAt"
      FROM "Deal"
      WHERE "id" = ${id}::uuid AND "companyId" = ${user.companyId}::uuid
        ${scope} ${lock}`;
    if (!row) throw new NotFoundException(MSG_NOT_FOUND);
    return row;
  }

  private async requireVisible(user: AuthUser, id: string): Promise<void> {
    const row = await this.prisma.deal.findFirst({
      where: { id, ...this.scopeWhere(user) },
      select: { id: true },
    });
    if (!row) throw new NotFoundException(MSG_NOT_FOUND);
  }

  private scopeWhere(user: AuthUser): Prisma.DealWhereInput {
    return {
      companyId: user.companyId,
      ...ownerScope(user, MODULE, 'ownerId'),
    };
  }

  private canSeeAccounts(user: AuthUser): boolean {
    return hasPermission(user, ACCOUNTS_MODULE, 'view');
  }

  private visibleAccountWhere(user: AuthUser): Prisma.AccountWhereInput {
    return {
      companyId: user.companyId,
      ...ownerScope(user, ACCOUNTS_MODULE, 'ownerId'),
    };
  }

  /** The filters of the list and the board. Company names only match companies the reader can see. */
  private listWhere(
    user: AuthUser,
    query: DealFiltersDto,
  ): Prisma.DealWhereInput {
    const and: Prisma.DealWhereInput[] = [
      query.archived ? { archivedAt: { not: null } } : { archivedAt: null },
    ];
    if (query.stageIds?.length) and.push({ stageId: { in: query.stageIds } });
    if (query.ownerIds?.length) and.push({ ownerId: { in: query.ownerIds } });
    if (query.tagIds?.length) {
      and.push({ tags: { some: { tagId: { in: query.tagIds } } } });
    }
    if (query.accountIds?.length) {
      // A company the reader cannot see matches nothing, never a hint.
      and.push(
        this.canSeeAccounts(user)
          ? {
              accountId: { in: query.accountIds },
              account: { is: this.visibleAccountWhere(user) },
            }
          : { id: { in: [] } },
      );
    }
    const created = createdAtRange(query, user.company.timezone);
    if (created !== null) and.push(created);
    const closed = dateRangeOn(
      'closedAt',
      { from: query.closedFrom, to: query.closedTo },
      { from: 'closedFrom', to: 'closedTo' },
      user.company.timezone,
    );
    if (closed !== null) and.push(closed);
    if (query.lostReasons?.length) {
      and.push({ lostReason: { in: query.lostReasons } });
    }
    if (query.search) and.push(...this.searchClauses(user, query.search));
    return { ...this.scopeWhere(user), AND: and };
  }

  /** Every word must match the title or the name of a visible company. */
  private searchClauses(
    user: AuthUser,
    search: string,
  ): Prisma.DealWhereInput[] {
    return search
      .split(/\s+/)
      .filter((word) => word !== '')
      .slice(0, CONTACT_SEARCH_MAX_WORDS)
      .map((word) => {
        const or: Prisma.DealWhereInput[] = [
          { title: { contains: word, mode: 'insensitive' } },
        ];
        if (this.canSeeAccounts(user)) {
          or.push({
            account: {
              is: {
                ...this.visibleAccountWhere(user),
                name: { contains: word, mode: 'insensitive' },
              },
            },
          });
        }
        return { OR: or };
      });
  }

  private providedFields(dto: CreateDealDto): string[] {
    return Object.entries(dto)
      .filter(([, value]) => value !== undefined && value !== null)
      .map(([key]) => key);
  }

  private async loadDetail(
    db: DealDb,
    user: AuthUser,
    id: string,
  ): Promise<DealDetail> {
    const record = await db.deal.findFirst({
      where: { id, ...this.scopeWhere(user) },
      include: DETAIL_INCLUDE,
    });
    if (!record) throw new NotFoundException(MSG_NOT_FOUND);
    const refs = await this.catalogRefs(db, user, [record]);
    return this.toDetail(user, record, refs);
  }

  /** Current names of the linked items of a page: one query per kind, not per deal. */
  private catalogRefs(
    db: DealDb,
    user: AuthUser,
    rows: readonly { serviceId: string | null; packageId: string | null }[],
  ): Promise<CatalogRefs> {
    const serviceIds = new Set<string>();
    const packageIds = new Set<string>();
    for (const row of rows) {
      if (row.serviceId !== null) serviceIds.add(row.serviceId);
      if (row.packageId !== null) packageIds.add(row.packageId);
    }
    return this.catalog.refs(
      user.companyId,
      { serviceIds: [...serviceIds], packageIds: [...packageIds] },
      db,
    );
  }

  private catalogItemOf(
    record: { serviceId: string | null; packageId: string | null },
    refs: CatalogRefs,
  ): DealCatalogItem | null {
    const link =
      record.serviceId !== null
        ? ({ kind: 'SERVICE', id: record.serviceId } as const)
        : record.packageId !== null
          ? ({ kind: 'PACKAGE', id: record.packageId } as const)
          : null;
    if (link === null) return null;
    const ref = (link.kind === 'SERVICE' ? refs.services : refs.packages).get(
      link.id,
    );
    // The row is gone only if a delete raced this read; show nothing then.
    return ref ? { ...link, name: ref.name, archived: ref.archived } : null;
  }

  private toListItem(
    user: AuthUser,
    record: ListRecord,
    refs: CatalogRefs,
  ): DealListItem {
    const archived = record.archivedAt !== null;
    const canEdit = hasPermission(user, MODULE, 'edit') && !archived;
    const canDelete = hasPermission(user, MODULE, 'delete');

    // Company and contact: seen only with their own view permission and scope.
    // Otherwise no name and no id leave the server.
    const { account: company, primaryContact: person } = record;
    const accountVisible =
      this.canSeeAccounts(user) &&
      isInScope(user, ACCOUNTS_MODULE, company.ownerId);
    const contactVisible =
      person !== null &&
      hasPermission(user, CONTACTS_MODULE, 'view') &&
      isInScope(user, CONTACTS_MODULE, person.ownerId);

    const places = currencyDecimals(record.currency) ?? 2;
    return {
      id: record.id,
      title: record.title,
      amount: record.amount?.toFixed(2) ?? null,
      currency: record.currency,
      billingInterval: record.billingInterval,
      vatMode: record.vatMode,
      vatRate: record.vatRate?.toFixed(2) ?? null,
      // The split in the currency's own decimals (JPY 952, not 952.00).
      netAmount: record.netAmount?.toFixed(places) ?? null,
      vatAmount: record.vatAmount?.toFixed(places) ?? null,
      totalAmount:
        record.netAmount !== null && record.vatAmount !== null
          ? record.netAmount.plus(record.vatAmount).toFixed(places)
          : null,
      catalogItem: this.catalogItemOf(record, refs),
      expectedCloseDate: dateOnly(record.expectedCloseDate),
      stage: record.stage,
      account: accountVisible
        ? {
            id: company.id,
            name: company.name,
            status: company.status,
            archived: company.archivedAt !== null,
          }
        : null,
      contact:
        person !== null && contactVisible
          ? {
              id: person.id,
              name: fullName(person.firstName, person.lastName),
              archived: person.archivedAt !== null,
            }
          : null,
      contactHidden: person !== null && !contactVisible,
      lostReason: record.lostReason,
      lostNote: record.lostNote,
      closedAt: record.closedAt?.toISOString() ?? null,
      owner: record.owner,
      tags: record.tags.map((row) => toTagRef(row.tag)),
      archivedAt: record.archivedAt?.toISOString() ?? null,
      createdAt: record.createdAt.toISOString(),
      updatedAt: record.updatedAt.toISOString(),
      actions: {
        edit: canEdit,
        move: canEdit && record.stage.type !== 'WON',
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
    refs: CatalogRefs,
  ): DealDetail {
    return {
      ...this.toListItem(user, record, refs),
      createdBy: record.createdBy,
      valueFromQuotation: record.quotations[0] ?? null,
    };
  }

  private fail(
    method: string,
    error: unknown,
    fallbackMessage: string,
  ): HttpException {
    if (error instanceof HttpException) return error;
    if (hasCode(error, 'P2002')) {
      this.logger.warn(
        `[deals:${method}] unique conflict on ${p2002Targets(error).join(',') || 'unknown'}`,
      );
      return new ConflictException(MSG_CHANGED);
    }
    if (hasCode(error, 'P2003') || isDeadlock(error)) {
      return new ConflictException(MSG_CHANGED);
    }
    this.logger.error(`[deals:${method}] ${describeError(error)}`);
    return new InternalServerErrorException(fallbackMessage);
  }
}
