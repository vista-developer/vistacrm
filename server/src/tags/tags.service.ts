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
import { hasPermission } from '../common/authorization/has-permission';
import { ownerScope, scopeUserIds } from '../common/authorization/owner-scope';
import {
  ACCOUNT_TAGS_MAX,
  BULK_TX_OPTIONS,
  DEFAULT_TX_OPTIONS,
} from '../common/constants';
import { hasCode, isDeadlock } from '../common/db-helpers';
import { describeError } from '../common/errors/describe-error';
import { fieldError } from '../common/errors/field-error';
import { cleanTagName, normalizeTagName } from '../common/normalize';
import type { AuthUser } from '../common/types/auth-user';
import type { Paginated } from '../common/types/paginated';
import { PermissionModule, Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import type {
  CreateTagDto,
  MergeTagDto,
  UpdateTagDto,
} from './dto/tag-fields.dto';
import type { ListTagsDto } from './dto/list-tags.dto';
import type { TagOptionsDto } from './dto/tag-options.dto';
import { toTagRef } from './tag-color';
import type { ManagedTag, TagOption } from './tags.types';

const MSG_LOAD_FAILED = 'Failed to load tags';
const MSG_SAVE_FAILED = 'Failed to save tags';
const MSG_NOT_FOUND = 'Tag not found';
const MSG_NAME_TAKEN = 'A tag with this name already exists';
const MSG_NEEDS_FULL_VIEW =
  'Only someone who can see every company, contact, lead and deal can merge or delete tags';
const MSG_DEADLOCK = 'This is being changed right now. Try again';
const MSG_TAG_GONE =
  'One of these tags was just merged or deleted. Remove it and choose again';
const MSG_TAGS_MAX = `Up to ${ACCOUNT_TAGS_MAX} tags`;
const MSG_CANNOT_CREATE =
  'Only people who manage tags can add new ones. Choose an existing tag';
const MSG_MERGE_SELF = 'Choose another tag';
const MSG_MERGE_TARGET_GONE = 'This tag no longer exists. Choose another';

/** Modules whose records carry tags. */
const TAGGED_MODULES = [
  PermissionModule.ACCOUNTS,
  PermissionModule.CONTACTS,
  PermissionModule.LEADS,
  PermissionModule.DEALS,
];
const NAME_INDEX_PART = 'normalizedName';
/** Repeats of "find or insert the names" when a name is renamed away meanwhile. */
const RESOLVE_ATTEMPTS = 3;

type ResolveDb = Pick<
  Prisma.TransactionClient,
  'tag' | 'auditLog' | '$queryRaw'
>;
type TagRow = { id: string; name: string; color: string | null };
type UsageDb = Pick<Prisma.TransactionClient, 'entityTag'>;
type Usage = {
  companies: number;
  contacts: number;
  leads: number;
  deals: number;
};

/** The record a set of tag links belongs to. Later features add their own case. */
export type TagTarget =
  | { accountId: string }
  | { contactId: string }
  | { leadId: string }
  | { dealId: string };

function sqlUuids(ids: readonly string[]): Prisma.Sql {
  return Prisma.join(ids.map((id) => Prisma.sql`${id}::uuid`));
}

@Injectable()
export class TagsService {
  private readonly logger = new Logger(TagsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /** Current names of the given tags in the caller's company (export About sheet). */
  async namesByIds(
    user: AuthUser,
    ids: readonly string[],
  ): Promise<Map<string, string>> {
    if (ids.length === 0) return new Map();
    const rows = await this.prisma.tag.findMany({
      where: { companyId: user.companyId, id: { in: [...ids] } },
      select: { id: true, name: true },
    });
    return new Map(rows.map(({ id, name }) => [id, name]));
  }

  /**
   * Which of these tag names do not exist yet (an import's Tags column, plan
   * 27, 5.7): their match keys (`normalizeTagName(cleanTagName(name))`).
   */
  async unknownNames(
    companyId: string,
    names: readonly string[],
  ): Promise<Set<string>> {
    const keys = new Set<string>();
    for (const name of names) {
      const key = normalizeTagName(cleanTagName(name));
      if (key !== '') keys.add(key);
    }
    if (keys.size === 0) return new Set();
    const rows = await this.prisma.tag.findMany({
      where: { companyId, normalizedName: { in: [...keys] } },
      select: { normalizedName: true },
    });
    const known = new Set(rows.map((row) => row.normalizedName));
    return new Set([...keys].filter((key) => !known.has(key)));
  }

  // --- reading ---------------------------------------------------------------

  async options(
    user: AuthUser,
    query: TagOptionsDto,
  ): Promise<Paginated<TagOption>> {
    const where: Prisma.TagWhereInput = {
      companyId: user.companyId,
      ...(query.search
        ? { name: { contains: query.search, mode: 'insensitive' } }
        : {}),
    };
    try {
      const [total, rows] = await Promise.all([
        this.prisma.tag.count({ where }),
        this.prisma.tag.findMany({
          where,
          orderBy: [{ name: 'asc' }, { id: 'asc' }],
          take: query.limit,
          select: { id: true, name: true, color: true },
        }),
      ]);
      return {
        items: rows.map(toTagRef),
        total,
        page: 1,
        limit: query.limit,
      };
    } catch (error) {
      throw this.fail('options', error, MSG_LOAD_FAILED);
    }
  }

  async list(
    user: AuthUser,
    query: ListTagsDto,
  ): Promise<Paginated<ManagedTag>> {
    const where: Prisma.TagWhereInput = {
      companyId: user.companyId,
      ...(query.search
        ? { name: { contains: query.search, mode: 'insensitive' } }
        : {}),
    };
    const direction = query.sort === '-name' ? 'desc' : 'asc';
    try {
      const [total, rows] = await Promise.all([
        this.prisma.tag.count({ where }),
        this.prisma.tag.findMany({
          where,
          orderBy: [{ name: direction }, { id: 'asc' }],
          skip: (query.page - 1) * query.limit,
          take: query.limit,
          select: { id: true, name: true, color: true },
        }),
      ]);
      return {
        items: await this.withUsage(this.prisma, user, rows),
        total,
        page: query.page,
        limit: query.limit,
      };
    } catch (error) {
      throw this.fail('list', error, MSG_LOAD_FAILED);
    }
  }

  // --- managing --------------------------------------------------------------

  async create(user: AuthUser, dto: CreateTagDto): Promise<ManagedTag> {
    const name = cleanTagName(dto.name);
    try {
      const created = await this.inTransaction(async (tx) => {
        const row = await tx.tag.create({
          data: {
            companyId: user.companyId,
            name,
            normalizedName: normalizeTagName(name),
            color: dto.color ?? null,
            createdById: user.id,
          },
          select: { id: true, name: true, color: true },
        });
        await this.audit.record(tx, user, [
          {
            action: 'tag.created',
            entityId: row.id,
            after: { name: row.name, color: row.color },
          },
        ]);
        return this.managedOne(tx, user, row);
      });
      this.logger.log(`[tags:create] actor=${user.id} tag=${created.id}`);
      return created;
    } catch (error) {
      throw this.fail('create', error, MSG_SAVE_FAILED);
    }
  }

  async update(
    user: AuthUser,
    id: string,
    dto: UpdateTagDto,
  ): Promise<ManagedTag> {
    if (dto.name === undefined && dto.color === undefined) {
      throw new BadRequestException('Change at least one field');
    }
    try {
      const result = await this.inTransaction(async (tx) => {
        const [existing] = await tx.$queryRaw<TagRow[]>`
          SELECT "id"::text AS "id", "name", "color" FROM "Tag"
          WHERE "id" = ${id}::uuid AND "companyId" = ${user.companyId}::uuid
          FOR UPDATE`;
        if (!existing) throw new NotFoundException(MSG_NOT_FOUND);

        const data: Prisma.TagUpdateInput = {};
        const before: Record<string, string | null> = {};
        const after: Record<string, string | null> = {};
        if (dto.name !== undefined && dto.name !== existing.name) {
          const name = cleanTagName(dto.name);
          data.name = name;
          data.normalizedName = normalizeTagName(name);
          before.name = existing.name;
          after.name = name;
        }
        if (dto.color !== undefined && dto.color !== existing.color) {
          data.color = dto.color;
          before.color = existing.color;
          after.color = dto.color;
        }
        const changes = Object.keys(after);
        if (changes.length === 0) {
          return { item: await this.managedOne(tx, user, existing), changes };
        }

        const row = await tx.tag.update({
          where: { id: existing.id },
          data,
          select: { id: true, name: true, color: true },
        });
        await this.audit.record(tx, user, [
          { action: 'tag.updated', entityId: id, before, after },
        ]);
        return { item: await this.managedOne(tx, user, row), changes };
      });
      if (result.changes.length > 0) {
        this.logger.log(
          `[tags:update] actor=${user.id} tag=${id} changes=${result.changes.join(',')}`,
        );
      }
      return result.item;
    } catch (error) {
      throw this.fail('update', error, MSG_SAVE_FAILED);
    }
  }

  async merge(
    user: AuthUser,
    sourceId: string,
    dto: MergeTagDto,
  ): Promise<ManagedTag> {
    this.assertFullView(user);
    const targetId = dto.targetId.toLowerCase();
    if (targetId === sourceId.toLowerCase()) {
      throw fieldError('targetId', MSG_MERGE_SELF);
    }
    try {
      const result = await this.inTransaction(async (tx) => {
        const locked = await tx.$queryRaw<TagRow[]>`
          SELECT "id"::text AS "id", "name", "color" FROM "Tag"
          WHERE "id" IN (${sqlUuids([sourceId, targetId])})
            AND "companyId" = ${user.companyId}::uuid
          ORDER BY "id" FOR UPDATE`;
        const source = locked.find((row) => row.id === sourceId.toLowerCase());
        const kept = locked.find((row) => row.id === targetId);
        if (!source) throw new NotFoundException(MSG_NOT_FOUND);
        if (!kept) throw fieldError('targetId', MSG_MERGE_TARGET_GONE);

        const usage = await this.countLinks(tx, user.companyId, source.id);
        await tx.$executeRaw`
          UPDATE "EntityTag" AS s SET "tagId" = ${kept.id}::uuid
          WHERE s."companyId" = ${user.companyId}::uuid
            AND s."tagId" = ${source.id}::uuid
            AND NOT EXISTS (
              SELECT 1 FROM "EntityTag" t
              WHERE t."tagId" = ${kept.id}::uuid
                AND (t."accountId" = s."accountId" OR t."contactId" = s."contactId" OR t."leadId" = s."leadId" OR t."dealId" = s."dealId"))`;
        await tx.tag.deleteMany({
          where: { id: source.id, companyId: user.companyId },
        });
        await this.audit.record(tx, user, [
          {
            action: 'tag.merged',
            entityId: source.id,
            before: { name: source.name, color: source.color },
            after: {
              intoId: kept.id,
              intoName: kept.name,
              companies: usage.companies,
              contacts: usage.contacts,
              leads: usage.leads,
              deals: usage.deals,
            },
          },
        ]);
        return {
          item: await this.managedOne(tx, user, kept),
          fromId: source.id,
        };
      }, BULK_TX_OPTIONS);
      this.logger.log(
        `[tags:merge] actor=${user.id} from=${result.fromId} to=${result.item.id}`,
      );
      return result.item;
    } catch (error) {
      throw this.fail('merge', error, MSG_SAVE_FAILED);
    }
  }

  async remove(user: AuthUser, id: string): Promise<{ id: string }> {
    this.assertFullView(user);
    try {
      const deletedId = await this.inTransaction(async (tx) => {
        const [existing] = await tx.$queryRaw<TagRow[]>`
          SELECT "id"::text AS "id", "name", "color" FROM "Tag"
          WHERE "id" = ${id}::uuid AND "companyId" = ${user.companyId}::uuid
          FOR UPDATE`;
        if (!existing) throw new NotFoundException(MSG_NOT_FOUND);
        const usage = await this.countLinks(tx, user.companyId, existing.id);
        await tx.tag.deleteMany({
          where: { id: existing.id, companyId: user.companyId },
        });
        await this.audit.record(tx, user, [
          {
            action: 'tag.deleted',
            entityId: existing.id,
            before: {
              name: existing.name,
              color: existing.color,
              companies: usage.companies,
              contacts: usage.contacts,
              leads: usage.leads,
              deals: usage.deals,
            },
          },
        ]);
        return existing.id;
      }, BULK_TX_OPTIONS);
      this.logger.log(`[tags:delete] actor=${user.id} tag=${deletedId}`);
      return { id };
    } catch (error) {
      throw this.fail('delete', error, MSG_SAVE_FAILED);
    }
  }

  // --- using tags on records ---------------------------------------------------

  /**
   * The one way to write the tag links of a record: resolves the ids and new
   * names, deletes the links that are not in the list, then adds the missing
   * ones. The record row must already be written or locked in the same
   * transaction and the caller has already checked scope. An empty list clears
   * the links, so callers invoke this only when the request carried tags.
   */
  async replaceLinks(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    target: TagTarget,
    input: {
      tagIds?: readonly string[] | undefined;
      tagNames?: readonly string[] | undefined;
    },
  ): Promise<void> {
    const tagIds = await this.resolve(tx, user, input);
    await tx.entityTag.deleteMany({
      where: {
        companyId: user.companyId,
        ...target,
        tagId: { notIn: tagIds },
      },
    });
    if (tagIds.length > 0) {
      await tx.entityTag.createMany({
        data: tagIds.map((tagId) => ({
          companyId: user.companyId,
          tagId,
          ...target,
        })),
        skipDuplicates: true,
      });
    }
  }

  /**
   * Turns the ids and new names of a save into tag ids, inside the caller's
   * transaction. Only a user with LEADS.configure may insert tags; for
   * everyone else a name must already exist. The rows found are locked with
   * FOR KEY SHARE (ordered by id) until the save commits, so a merge or delete
   * cannot slip in before the links are written.
   */
  private async resolve(
    tx: ResolveDb,
    user: AuthUser,
    input: {
      tagIds?: readonly string[] | undefined;
      tagNames?: readonly string[] | undefined;
    },
  ): Promise<string[]> {
    const ids = [
      ...new Set((input.tagIds ?? []).map((id) => id.toLowerCase())),
    ];
    const names = new Map<string, string>();
    for (const name of input.tagNames ?? []) {
      const display = cleanTagName(name);
      if (display !== '') names.set(normalizeTagName(display), display);
    }
    if (ids.length === 0 && names.size === 0) return [];
    const keys = [...names.keys()].sort();
    const canCreate = hasPermission(user, PermissionModule.LEADS, 'configure');

    for (let attempt = 0; attempt < RESOLVE_ATTEMPTS; attempt++) {
      if (canCreate && keys.length > 0) {
        const inserted = await tx.tag.createManyAndReturn({
          data: keys.map((normalizedName) => ({
            companyId: user.companyId,
            name: names.get(normalizedName) ?? normalizedName,
            normalizedName,
            createdById: user.id,
          })),
          skipDuplicates: true,
          select: { id: true, name: true, color: true },
        });
        if (inserted.length > 0) {
          await this.audit.record(
            tx,
            user,
            inserted.map((row) => ({
              action: 'tag.created' as const,
              entityId: row.id,
              after: { name: row.name, color: row.color },
            })),
          );
        }
      }

      const found = await tx.$queryRaw<
        { id: string; normalizedName: string }[]
      >`
        SELECT "id"::text AS "id", "normalizedName" FROM "Tag"
        WHERE "companyId" = ${user.companyId}::uuid
          AND (
            "id" = ANY(ARRAY[${ids.length > 0 ? sqlUuids(ids) : Prisma.sql`NULL::uuid`}]::uuid[])
            OR "normalizedName" = ANY(ARRAY[${keys.length > 0 ? Prisma.join(keys.map((key) => Prisma.sql`${key}::text`)) : Prisma.sql`NULL::text`}]::text[]))
        ORDER BY "id" FOR KEY SHARE`;

      const foundIds = new Set(found.map((row) => row.id));
      if (ids.some((id) => !foundIds.has(id))) {
        throw fieldError('tagIds', MSG_TAG_GONE);
      }
      const foundKeys = new Set(found.map((row) => row.normalizedName));
      if (keys.every((key) => foundKeys.has(key))) {
        if (foundIds.size > ACCOUNT_TAGS_MAX) {
          throw fieldError('tagNames', MSG_TAGS_MAX);
        }
        return [...foundIds].sort();
      }
      if (!canCreate) throw fieldError('tagNames', MSG_CANNOT_CREATE);
      // A name was renamed or merged away between insert and read: try again.
    }
    throw new ConflictException(MSG_DEADLOCK);
  }

  // --- helpers ---------------------------------------------------------------

  private assertFullView(user: AuthUser): void {
    const full = TAGGED_MODULES.every(
      (module) =>
        hasPermission(user, module, 'view') &&
        scopeUserIds(user, module) === null,
    );
    if (!full) throw new ForbiddenException(MSG_NEEDS_FULL_VIEW);
  }

  /** Runs a Settings transaction, once more after a deadlock, then 409. */
  private async inTransaction<T>(
    operation: (tx: Prisma.TransactionClient) => Promise<T>,
    options:
      typeof DEFAULT_TX_OPTIONS | typeof BULK_TX_OPTIONS = DEFAULT_TX_OPTIONS,
  ): Promise<T> {
    try {
      return await this.prisma.$transaction(operation, options);
    } catch (error) {
      if (!isDeadlock(error)) throw error;
      return await this.prisma.$transaction(operation, options);
    }
  }

  private async countLinks(
    tx: Pick<Prisma.TransactionClient, '$queryRaw'>,
    companyId: string,
    tagId: string,
  ): Promise<Usage> {
    const [row] = await tx.$queryRaw<
      { companies: bigint; contacts: bigint; leads: bigint; deals: bigint }[]
    >`
      SELECT count("accountId") AS "companies", count("contactId") AS "contacts",
        count("leadId") AS "leads", count("dealId") AS "deals"
      FROM "EntityTag"
      WHERE "companyId" = ${companyId}::uuid AND "tagId" = ${tagId}::uuid`;
    return {
      companies: Number(row?.companies ?? 0),
      contacts: Number(row?.contacts ?? 0),
      leads: Number(row?.leads ?? 0),
      deals: Number(row?.deals ?? 0),
    };
  }

  private async managedOne(
    db: UsageDb,
    user: AuthUser,
    row: TagRow,
  ): Promise<ManagedTag> {
    const [item] = await this.withUsage(db, user, [row]);
    if (!item) throw new NotFoundException(MSG_NOT_FOUND);
    return item;
  }

  /** Counts only records in the caller's own scope; null without view. */
  private async withUsage(
    db: UsageDb,
    user: AuthUser,
    rows: readonly TagRow[],
  ): Promise<ManagedTag[]> {
    const tagIds = rows.map((row) => row.id);
    const canViewAccounts = hasPermission(
      user,
      PermissionModule.ACCOUNTS,
      'view',
    );
    const canViewContacts = hasPermission(
      user,
      PermissionModule.CONTACTS,
      'view',
    );
    const canViewLeads = hasPermission(user, PermissionModule.LEADS, 'view');
    const canViewDeals = hasPermission(user, PermissionModule.DEALS, 'view');
    const none = new Map<string, number>();
    const accounts =
      tagIds.length > 0 && canViewAccounts
        ? await this.countByTag(db, user, tagIds, 'account')
        : none;
    const contacts =
      tagIds.length > 0 && canViewContacts
        ? await this.countByTag(db, user, tagIds, 'contact')
        : none;
    const leads =
      tagIds.length > 0 && canViewLeads
        ? await this.countByTag(db, user, tagIds, 'lead')
        : none;
    const deals =
      tagIds.length > 0 && canViewDeals
        ? await this.countByTag(db, user, tagIds, 'deal')
        : none;
    const full = TAGGED_MODULES.every(
      (module) =>
        hasPermission(user, module, 'view') &&
        scopeUserIds(user, module) === null,
    );
    return rows.map((row) => ({
      ...toTagRef(row),
      usage: {
        companies: canViewAccounts ? (accounts.get(row.id) ?? 0) : null,
        contacts: canViewContacts ? (contacts.get(row.id) ?? 0) : null,
        leads: canViewLeads ? (leads.get(row.id) ?? 0) : null,
        deals: canViewDeals ? (deals.get(row.id) ?? 0) : null,
      },
      actions: { merge: full, delete: full },
    }));
  }

  /** Links per tag, only to records inside the caller's own scope. */
  private async countByTag(
    db: UsageDb,
    user: AuthUser,
    tagIds: readonly string[],
    kind: 'account' | 'contact' | 'lead' | 'deal',
  ): Promise<Map<string, number>> {
    const base = { companyId: user.companyId, tagId: { in: [...tagIds] } };
    const where = ((): Prisma.EntityTagWhereInput => {
      switch (kind) {
        case 'account':
          return {
            ...base,
            account: {
              is: {
                companyId: user.companyId,
                ...ownerScope(user, PermissionModule.ACCOUNTS, 'ownerId'),
              },
            },
          };
        case 'contact':
          return {
            ...base,
            contact: {
              is: {
                companyId: user.companyId,
                ...ownerScope(user, PermissionModule.CONTACTS, 'ownerId'),
              },
            },
          };
        case 'lead':
          return {
            ...base,
            lead: {
              is: {
                companyId: user.companyId,
                ...ownerScope(user, PermissionModule.LEADS, 'ownerId'),
              },
            },
          };
        case 'deal':
          return {
            ...base,
            deal: {
              is: {
                companyId: user.companyId,
                ...ownerScope(user, PermissionModule.DEALS, 'ownerId'),
              },
            },
          };
        default: {
          const unreachable: never = kind;
          return unreachable;
        }
      }
    })();
    const rows = await db.entityTag.groupBy({
      by: ['tagId'],
      where,
      _count: { _all: true },
    });
    return new Map(
      rows.map((row) => [
        row.tagId,
        typeof row._count === 'object' ? (row._count._all ?? 0) : 0,
      ]),
    );
  }

  private fail(
    method: string,
    error: unknown,
    fallbackMessage: string,
  ): HttpException {
    if (error instanceof HttpException) return error;
    if (hasCode(error, 'P2002')) {
      this.logger.warn(
        `[tags:${method}] unique conflict on ${NAME_INDEX_PART}`,
      );
      return new ConflictException(MSG_NAME_TAKEN);
    }
    if (isDeadlock(error)) return new ConflictException(MSG_DEADLOCK);
    this.logger.error(`[tags:${method}] ${describeError(error)}`);
    return new InternalServerErrorException(fallbackMessage);
  }
}
