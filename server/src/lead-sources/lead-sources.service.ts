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
import { DEFAULT_TX_OPTIONS, LEAD_SOURCES_MAX } from '../common/constants';
import { hasCode, isDeadlock, lockCompany } from '../common/db-helpers';
import { describeError } from '../common/errors/describe-error';
import { normalizeTagName } from '../common/normalize';
import type { AuthUser } from '../common/types/auth-user';
import type { Paginated } from '../common/types/paginated';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import type {
  CreateLeadSourceDto,
  OrderLeadSourcesDto,
  UpdateLeadSourceDto,
} from './dto/lead-source-fields.dto';
import type { LeadSourceOptionsDto } from './dto/lead-source-options.dto';
import type { LeadSource, LeadSourceOption } from './lead-sources.types';

const MSG_LOAD_FAILED = 'Failed to load lead sources';
const MSG_SAVE_FAILED = 'Failed to save lead sources';
const MSG_NOT_FOUND = 'Lead source not found';
const MSG_NAME_TAKEN = 'A lead source with this name already exists';
const MSG_LIMIT = `You can have up to ${LEAD_SOURCES_MAX} lead sources`;
const MSG_KEEP_ONE = 'Keep at least one active lead source';
const MSG_BUILT_IN = 'This source is built in. Deactivate it instead';
const MSG_IN_USE = 'This source is in use. Deactivate it instead';
const MSG_ORDER_STALE =
  'The list was just changed by someone else. Reload and try again';
const MSG_DEADLOCK = 'This is being changed right now. Try again';
const MSG_EMPTY_UPDATE = 'Change at least one field';

const SELECT = {
  id: true,
  name: true,
  isActive: true,
  systemKey: true,
} satisfies Prisma.LeadSourceSelect;

type Row = Prisma.LeadSourceGetPayload<{ select: typeof SELECT }>;

function toLeadSource(row: Row): LeadSource {
  const builtIn = row.systemKey !== null;
  return {
    id: row.id,
    name: row.name,
    isActive: row.isActive,
    builtIn,
    actions: { delete: !builtIn },
  };
}

@Injectable()
export class LeadSourcesService {
  private readonly logger = new Logger(LeadSourcesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(user: AuthUser): Promise<Paginated<LeadSource>> {
    try {
      return await this.readAll(this.prisma, user.companyId);
    } catch (error) {
      throw this.fail('list', error, MSG_LOAD_FAILED);
    }
  }

  /** Pickers and filters: in admin order; inactive ones only when asked. */
  async options(
    user: AuthUser,
    query: LeadSourceOptionsDto,
  ): Promise<Paginated<LeadSourceOption>> {
    try {
      const rows = await this.prisma.leadSource.findMany({
        where: {
          companyId: user.companyId,
          ...(query.includeInactive ? {} : { isActive: true }),
        },
        orderBy: [{ position: 'asc' }, { name: 'asc' }, { id: 'asc' }],
        select: { id: true, name: true, isActive: true },
      });
      return {
        items: rows,
        total: rows.length,
        page: 1,
        limit: LEAD_SOURCES_MAX,
      };
    } catch (error) {
      throw this.fail('options', error, MSG_LOAD_FAILED);
    }
  }

  /**
   * For leads, inside the caller's transaction: share-locks the source row so
   * a deactivation or deletion cannot slip in before the lead is saved. Null
   * when the source does not exist in this company.
   */
  async lockForUse(
    tx: Pick<Prisma.TransactionClient, '$queryRaw'>,
    companyId: string,
    sourceId: string,
  ): Promise<{ isActive: boolean } | null> {
    const [row] = await tx.$queryRaw<{ isActive: boolean }[]>`
      SELECT "isActive" FROM "LeadSource"
      WHERE "id" = ${sourceId}::uuid AND "companyId" = ${companyId}::uuid
      FOR SHARE`;
    return row ?? null;
  }

  /** Plan 28: sources by id for the Meta form list, inside one company. */
  async refsByIds(
    companyId: string,
    ids: readonly string[],
  ): Promise<Map<string, LeadSourceOption>> {
    if (ids.length === 0) return new Map();
    const rows = await this.prisma.leadSource.findMany({
      where: { companyId, id: { in: [...ids] } },
      select: { id: true, name: true, isActive: true },
    });
    return new Map(rows.map((row) => [row.id, row]));
  }

  /**
   * Plan 28, 5.6: the active built-in Meta source, share-locked like
   * `lockForUse`. Null when it was deactivated.
   */
  async lockActiveMetaSource(
    tx: Pick<Prisma.TransactionClient, '$queryRaw'>,
    companyId: string,
  ): Promise<string | null> {
    const [row] = await tx.$queryRaw<{ id: string }[]>`
      SELECT "id" FROM "LeadSource"
      WHERE "companyId" = ${companyId}::uuid AND "systemKey" = 'META_LEAD_ADS'
        AND "isActive"
      FOR SHARE`;
    return row?.id ?? null;
  }

  /**
   * Active sources by lower-cased name, for an import's Source column (plan 27,
   * 5.7). A name used twice maps to the first by id.
   */
  async activeByName(companyId: string): Promise<Map<string, string>> {
    const rows = await this.prisma.leadSource.findMany({
      where: { companyId, isActive: true },
      orderBy: { id: 'desc' },
      select: { id: true, name: true },
    });
    return new Map(rows.map(({ id, name }) => [name.trim().toLowerCase(), id]));
  }

  /** Current names of the given sources in the caller's company (History). */
  async namesByIds(
    user: AuthUser,
    ids: readonly string[],
  ): Promise<Map<string, string>> {
    const rows = await this.prisma.leadSource.findMany({
      where: { companyId: user.companyId, id: { in: [...ids] } },
      select: { id: true, name: true },
    });
    return new Map(rows.map(({ id, name }) => [id, name]));
  }

  async create(user: AuthUser, dto: CreateLeadSourceDto): Promise<LeadSource> {
    try {
      const created = await this.write(user, async (tx) => {
        const count = await tx.leadSource.count({
          where: { companyId: user.companyId },
        });
        if (count >= LEAD_SOURCES_MAX) throw new ConflictException(MSG_LIMIT);
        const last = await tx.leadSource.aggregate({
          where: { companyId: user.companyId },
          _max: { position: true },
        });
        const row = await tx.leadSource.create({
          data: {
            companyId: user.companyId,
            name: dto.name,
            normalizedName: normalizeTagName(dto.name),
            position: (last._max.position ?? -1) + 1,
            createdById: user.id,
          },
          select: SELECT,
        });
        await this.audit.record(tx, user, [
          {
            action: 'leadsource.created',
            entityId: row.id,
            after: { name: row.name },
          },
        ]);
        return toLeadSource(row);
      });
      this.logger.log(
        `[lead-sources:create] actor=${user.id} source=${created.id}`,
      );
      return created;
    } catch (error) {
      throw this.fail('create', error, MSG_SAVE_FAILED);
    }
  }

  async update(
    user: AuthUser,
    id: string,
    dto: UpdateLeadSourceDto,
  ): Promise<LeadSource> {
    if (dto.name === undefined && dto.isActive === undefined) {
      throw new BadRequestException(MSG_EMPTY_UPDATE);
    }
    try {
      const result = await this.write(user, async (tx) => {
        const existing = await tx.leadSource.findFirst({
          where: { id, companyId: user.companyId },
          select: SELECT,
        });
        if (!existing) throw new NotFoundException(MSG_NOT_FOUND);

        const data: Prisma.LeadSourceUpdateInput = {};
        const before: Record<string, string | boolean> = {};
        const after: Record<string, string | boolean> = {};
        if (dto.name !== undefined && dto.name !== existing.name) {
          data.name = dto.name;
          data.normalizedName = normalizeTagName(dto.name);
          before.name = existing.name;
          after.name = dto.name;
        }
        if (dto.isActive !== undefined && dto.isActive !== existing.isActive) {
          if (!dto.isActive) await this.assertAnotherActive(tx, user, id);
          data.isActive = dto.isActive;
          before.isActive = existing.isActive;
          after.isActive = dto.isActive;
        }
        const changes = Object.keys(after);
        if (changes.length === 0) {
          return { item: toLeadSource(existing), changes };
        }

        const row = await tx.leadSource.update({
          where: { id: existing.id },
          data,
          select: SELECT,
        });
        await this.audit.record(tx, user, [
          { action: 'leadsource.updated', entityId: id, before, after },
        ]);
        return { item: toLeadSource(row), changes };
      });
      if (result.changes.length > 0) {
        this.logger.log(
          `[lead-sources:update] actor=${user.id} source=${id} changes=${result.changes.join(',')}`,
        );
      }
      return result.item;
    } catch (error) {
      throw this.fail('update', error, MSG_SAVE_FAILED);
    }
  }

  async order(
    user: AuthUser,
    dto: OrderLeadSourcesDto,
  ): Promise<Paginated<LeadSource>> {
    const ids = dto.ids.map((id) => id.toLowerCase());
    try {
      const list = await this.write(user, async (tx) => {
        const stored = await tx.leadSource.findMany({
          where: { companyId: user.companyId },
          select: { id: true },
        });
        const storedIds = new Set(stored.map((row) => row.id));
        if (
          new Set(ids).size !== ids.length ||
          storedIds.size !== ids.length ||
          ids.some((id) => !storedIds.has(id))
        ) {
          throw new ConflictException(MSG_ORDER_STALE);
        }
        await tx.$executeRaw`
          UPDATE "LeadSource" AS s SET "position" = o."ord" - 1, "updatedAt" = now()
          FROM unnest(ARRAY[${Prisma.join(ids.map((id) => Prisma.sql`${id}::uuid`))}]::uuid[])
            WITH ORDINALITY AS o("id", "ord")
          WHERE s."id" = o."id" AND s."companyId" = ${user.companyId}::uuid
            AND s."position" IS DISTINCT FROM (o."ord" - 1)`;
        return this.readAll(tx, user.companyId);
      });
      this.logger.log(
        `[lead-sources:order] actor=${user.id} count=${ids.length}`,
      );
      return list;
    } catch (error) {
      throw this.fail('order', error, MSG_SAVE_FAILED);
    }
  }

  async remove(user: AuthUser, id: string): Promise<{ id: string }> {
    try {
      await this.write(user, async (tx) => {
        const existing = await tx.leadSource.findFirst({
          where: { id, companyId: user.companyId },
          select: SELECT,
        });
        if (!existing) throw new NotFoundException(MSG_NOT_FOUND);
        if (existing.systemKey !== null) {
          throw new ConflictException(MSG_BUILT_IN);
        }
        if (existing.isActive) await this.assertAnotherActive(tx, user, id);
        await tx.leadSource.delete({ where: { id: existing.id } });
        await this.audit.record(tx, user, [
          {
            action: 'leadsource.deleted',
            entityId: existing.id,
            before: { name: existing.name },
          },
        ]);
      });
      this.logger.log(`[lead-sources:delete] actor=${user.id} source=${id}`);
      return { id };
    } catch (error) {
      throw this.fail('delete', error, MSG_SAVE_FAILED);
    }
  }

  // --- helpers ---------------------------------------------------------------

  /** One transaction under the per-company lead-source lock; one retry on deadlock. */
  private async write<T>(
    user: AuthUser,
    operation: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    const run = (): Promise<T> =>
      this.prisma.$transaction(async (tx) => {
        await lockCompany(tx, `${user.companyId}:lead-sources`);
        return operation(tx);
      }, DEFAULT_TX_OPTIONS);
    try {
      return await run();
    } catch (error) {
      if (!isDeadlock(error)) throw error;
      return await run();
    }
  }

  private async assertAnotherActive(
    tx: Pick<Prisma.TransactionClient, 'leadSource'>,
    user: AuthUser,
    excludeId: string,
  ): Promise<void> {
    const others = await tx.leadSource.count({
      where: {
        companyId: user.companyId,
        isActive: true,
        id: { not: excludeId },
      },
    });
    if (others === 0) throw new ConflictException(MSG_KEEP_ONE);
  }

  private async readAll(
    db: Pick<Prisma.TransactionClient, 'leadSource'>,
    companyId: string,
  ): Promise<Paginated<LeadSource>> {
    const rows = await db.leadSource.findMany({
      where: { companyId },
      orderBy: [{ position: 'asc' }, { name: 'asc' }, { id: 'asc' }],
      select: SELECT,
    });
    return {
      items: rows.map(toLeadSource),
      total: rows.length,
      page: 1,
      limit: LEAD_SOURCES_MAX,
    };
  }

  private fail(
    method: string,
    error: unknown,
    fallbackMessage: string,
  ): HttpException {
    if (error instanceof HttpException) return error;
    if (hasCode(error, 'P2002')) {
      this.logger.warn(`[lead-sources:${method}] unique conflict`);
      return new ConflictException(MSG_NAME_TAKEN);
    }
    if (hasCode(error, 'P2003')) return new ConflictException(MSG_IN_USE);
    if (isDeadlock(error)) return new ConflictException(MSG_DEADLOCK);
    this.logger.error(`[lead-sources:${method}] ${describeError(error)}`);
    return new InternalServerErrorException(fallbackMessage);
  }
}
