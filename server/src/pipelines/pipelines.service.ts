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
import { DEFAULT_TX_OPTIONS, PIPELINE_STAGES_MAX } from '../common/constants';
import { hasCode, isDeadlock, lockCompany } from '../common/db-helpers';
import { describeError } from '../common/errors/describe-error';
import { fieldError } from '../common/errors/field-error';
import { normalizeTagName } from '../common/normalize';
import type { AuthUser } from '../common/types/auth-user';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import type {
  CreateStageDto,
  OrderStagesDto,
  UpdateStageDto,
} from './dto/stage-fields.dto';
import type {
  LockedStage,
  Pipeline,
  PipelineStage,
  StageRef,
} from './pipelines.types';
import {
  fixedProbability,
  isExactMovableSet,
  isMovable,
  isSameOrder,
  toPipeline,
  toStages,
} from './stage-rules';

const MSG_LOAD_FAILED = 'Failed to load stages';
const MSG_SAVE_FAILED = 'Failed to save stages';
const MSG_PIPELINE_NOT_FOUND = 'Pipeline not found';
const MSG_STAGE_NOT_FOUND = 'Stage not found';
const MSG_NAME_TAKEN = 'A stage with this name already exists';
const MSG_LIMIT = `You can have up to ${PIPELINE_STAGES_MAX} stages`;
const MSG_FIXED = 'This stage cannot be removed. You can rename it';
const MSG_FIXED_PROBABILITY = 'Won is always 100% and Lost is always 0%';
const MSG_ORDER_STALE =
  'The list was just changed by someone else. Reload and try again';
const MSG_DEADLOCK = 'This is being changed right now. Try again';
const MSG_EMPTY_UPDATE = 'Change at least one field';
export const MSG_STAGE_GONE =
  'This stage no longer exists. Reload and try again';
export const MSG_NO_PIPELINE = 'Deal stages are not set up yet';
const MSG_STAGE_HAS_DEALS =
  'There are still deals in this stage, possibly archived ones. Move them to another stage first';
const AWAITING_PAYMENT_FALLBACK_NAME = 'Awaiting Payment';

const STAGE_SELECT = {
  id: true,
  name: true,
  type: true,
  systemKey: true,
  probability: true,
} satisfies Prisma.PipelineStageSelect;

type StageRow = Prisma.PipelineStageGetPayload<{ select: typeof STAGE_SELECT }>;
type PipelineRow = { id: string; name: string };
type Db = Pick<Prisma.TransactionClient, 'pipeline' | 'pipelineStage'>;

@Injectable()
export class PipelinesService {
  private readonly logger = new Logger(PipelinesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /** Current names of the given stages in the caller's company (export About sheet). */
  async stageNamesByIds(
    user: AuthUser,
    ids: readonly string[],
  ): Promise<Map<string, string>> {
    if (ids.length === 0) return new Map();
    const rows = await this.prisma.pipelineStage.findMany({
      where: { companyId: user.companyId, id: { in: [...ids] } },
      select: { id: true, name: true },
    });
    return new Map(rows.map(({ id, name }) => [id, name]));
  }

  async getDefault(user: AuthUser): Promise<Pipeline> {
    try {
      const pipeline = await this.prisma.pipeline.findFirst({
        where: { companyId: user.companyId, isDefault: true },
        select: { id: true, name: true },
      });
      if (!pipeline) throw new NotFoundException(MSG_PIPELINE_NOT_FOUND);
      return toPipeline(
        pipeline,
        await this.readStages(this.prisma, user.companyId, pipeline.id),
      );
    } catch (error) {
      throw this.fail('getDefault', error, MSG_LOAD_FAILED);
    }
  }

  /**
   * Current stages of the default pipeline in display order, for deal forms,
   * filters and the board. Needs DEALS view from the route; no ids of
   * anything else are returned. 409 when the company has no pipeline.
   */
  async stageOptions(user: AuthUser): Promise<StageRef[]> {
    try {
      return (await this.defaultStages(this.prisma, user.companyId)).stages;
    } catch (error) {
      throw this.fail('stageOptions', error, MSG_LOAD_FAILED);
    }
  }

  /** Default pipeline id and its current stages in display order. */
  async defaultStages(
    db: Pick<Prisma.TransactionClient, 'pipeline' | 'pipelineStage'>,
    companyId: string,
  ): Promise<{ pipelineId: string; stages: StageRef[] }> {
    const pipeline = await db.pipeline.findFirst({
      where: { companyId, isDefault: true },
      select: { id: true },
    });
    if (!pipeline) throw new ConflictException(MSG_NO_PIPELINE);
    const rows = await this.readStages(db, companyId, pipeline.id);
    return {
      pipelineId: pipeline.id,
      stages: rows.map(({ id, name, type, systemKey }) => ({
        id,
        name,
        type,
        systemKey,
      })),
    };
  }

  /**
   * Where a new deal starts: the first current stage of the default pipeline,
   * locked FOR SHARE so it cannot be removed before the deal is written. 409
   * when it is gone (just removed) or there is no pipeline.
   */
  async lockFirstStage(
    tx: Pick<Prisma.TransactionClient, '$queryRaw'>,
    companyId: string,
  ): Promise<LockedStage> {
    const [row] = await tx.$queryRaw<LockedStage[]>`
      SELECT s."id"::text AS "id", s."name", s."type"::text AS "type",
        s."systemKey"::text AS "systemKey", s."pipelineId"::text AS "pipelineId",
        s."archivedAt"
      FROM "PipelineStage" s
      JOIN "Pipeline" p ON p."id" = s."pipelineId" AND p."isDefault"
      WHERE s."companyId" = ${companyId}::uuid AND p."companyId" = ${companyId}::uuid
        AND s."archivedAt" IS NULL
      ORDER BY s."type", s."systemKey" NULLS FIRST, s."position", s."id"
      LIMIT 1
      FOR SHARE OF s`;
    if (!row) throw new ConflictException(MSG_STAGE_GONE);
    return row;
  }

  /**
   * The stage an accepted quotation moves a deal to: the pipeline's
   * AWAITING_PAYMENT stage, found by its system key (never by name) and locked
   * FOR SHARE. Null when the pipeline has none or it was removed.
   */
  async lockAwaitingPaymentStage(
    tx: Pick<Prisma.TransactionClient, '$queryRaw'>,
    companyId: string,
    pipelineId: string,
  ): Promise<LockedStage | null> {
    const [row] = await tx.$queryRaw<LockedStage[]>`
      SELECT "id"::text AS "id", "name", "type"::text AS "type",
        "systemKey"::text AS "systemKey", "pipelineId"::text AS "pipelineId",
        "archivedAt"
      FROM "PipelineStage"
      WHERE "companyId" = ${companyId}::uuid AND "pipelineId" = ${pipelineId}::uuid
        AND "systemKey" = 'AWAITING_PAYMENT'::"PipelineStageKey"
        AND "archivedAt" IS NULL
      FOR SHARE`;
    return row ?? null;
  }

  /**
   * The pipeline's Won stage, found by its type (never by name) and locked
   * FOR SHARE. Null when the pipeline has none (plan 22, 5.1).
   */
  async lockWonStage(
    tx: Pick<Prisma.TransactionClient, '$queryRaw'>,
    companyId: string,
    pipelineId: string,
  ): Promise<LockedStage | null> {
    const [row] = await tx.$queryRaw<LockedStage[]>`
      SELECT "id"::text AS "id", "name", "type"::text AS "type",
        "systemKey"::text AS "systemKey", "pipelineId"::text AS "pipelineId",
        "archivedAt"
      FROM "PipelineStage"
      WHERE "companyId" = ${companyId}::uuid AND "pipelineId" = ${pipelineId}::uuid
        AND "type" = 'WON'::"PipelineStageType" AND "archivedAt" IS NULL
      ORDER BY "position"
      LIMIT 1
      FOR SHARE`;
    return row ?? null;
  }

  /**
   * Stage rows of one pipeline locked FOR SHARE in id order. Removed stages
   * are returned too (the caller checks `archivedAt` on the locked row), so a
   * stage removed a moment ago is seen as removed, not as missing.
   */
  async lockStages(
    tx: Pick<Prisma.TransactionClient, '$queryRaw'>,
    companyId: string,
    pipelineId: string,
    ids: readonly string[],
  ): Promise<LockedStage[]> {
    const unique = [...new Set(ids)].sort();
    if (unique.length === 0) return [];
    return tx.$queryRaw<LockedStage[]>`
      SELECT "id"::text AS "id", "name", "type"::text AS "type",
        "systemKey"::text AS "systemKey", "pipelineId"::text AS "pipelineId",
        "archivedAt"
      FROM "PipelineStage"
      WHERE "companyId" = ${companyId}::uuid AND "pipelineId" = ${pipelineId}::uuid
        AND "id" IN (${Prisma.join(unique.map((id) => Prisma.sql`${id}::uuid`))})
      ORDER BY "id" FOR SHARE`;
  }

  async createStage(
    user: AuthUser,
    pipelineId: string,
    dto: CreateStageDto,
  ): Promise<PipelineStage> {
    try {
      const created = await this.write(user, async (tx) => {
        await this.requirePipeline(tx, user, pipelineId);
        const count = await tx.pipelineStage.count({
          where: { companyId: user.companyId, pipelineId, archivedAt: null },
        });
        if (count >= PIPELINE_STAGES_MAX)
          throw new ConflictException(MSG_LIMIT);
        const normalizedName = normalizeTagName(dto.name);
        await this.assertNameFree(tx, user, pipelineId, normalizedName, null);
        const last = await tx.pipelineStage.aggregate({
          where: { companyId: user.companyId, pipelineId },
          _max: { position: true },
        });
        const row = await tx.pipelineStage.create({
          data: {
            companyId: user.companyId,
            pipelineId,
            name: dto.name,
            normalizedName,
            type: 'OPEN',
            position: (last._max.position ?? -1) + 1,
            probability: dto.probability,
          },
          select: { id: true },
        });
        await this.audit.record(tx, user, [
          {
            action: 'pipelinestage.created',
            entityId: row.id,
            after: { name: dto.name, probability: dto.probability },
          },
        ]);
        return this.readOne(tx, user, pipelineId, row.id);
      });
      this.logger.log(
        `[pipelines:createStage] actor=${user.id} stage=${created.id}`,
      );
      return created;
    } catch (error) {
      throw this.fail('createStage', error, MSG_SAVE_FAILED);
    }
  }

  async updateStage(
    user: AuthUser,
    pipelineId: string,
    stageId: string,
    dto: UpdateStageDto,
  ): Promise<PipelineStage> {
    if (dto.name === undefined && dto.probability === undefined) {
      throw new BadRequestException(MSG_EMPTY_UPDATE);
    }
    try {
      const result = await this.write(user, async (tx) => {
        await this.requirePipeline(tx, user, pipelineId);
        const existing = await this.requireStage(tx, user, pipelineId, stageId);

        const data: Prisma.PipelineStageUpdateInput = {};
        const before: { name?: string; probability?: number } = {};
        const after: { name?: string; probability?: number } = {};
        if (dto.name !== undefined && dto.name !== existing.name) {
          const normalizedName = normalizeTagName(dto.name);
          await this.assertNameFree(
            tx,
            user,
            pipelineId,
            normalizedName,
            existing.id,
          );
          data.name = dto.name;
          data.normalizedName = normalizedName;
          before.name = existing.name;
          after.name = dto.name;
        }
        if (dto.probability !== undefined) {
          const fixed = fixedProbability(existing.type);
          if (fixed !== null && dto.probability !== fixed) {
            throw fieldError('probability', MSG_FIXED_PROBABILITY);
          }
          if (dto.probability !== existing.probability) {
            data.probability = dto.probability;
            before.probability = existing.probability;
            after.probability = dto.probability;
          }
        }
        const changes = Object.keys(after);
        if (changes.length > 0) {
          await tx.pipelineStage.update({
            where: { id: existing.id },
            data,
            select: { id: true },
          });
          await this.audit.record(tx, user, [
            {
              action: 'pipelinestage.updated',
              entityId: existing.id,
              before,
              after,
            },
          ]);
        }
        return {
          item: await this.readOne(tx, user, pipelineId, existing.id),
          changes,
        };
      });
      if (result.changes.length > 0) {
        this.logger.log(
          `[pipelines:updateStage] actor=${user.id} stage=${stageId} changes=${result.changes.join(',')}`,
        );
      }
      return result.item;
    } catch (error) {
      throw this.fail('updateStage', error, MSG_SAVE_FAILED);
    }
  }

  async orderStages(
    user: AuthUser,
    pipelineId: string,
    dto: OrderStagesDto,
  ): Promise<Pipeline> {
    const ids = dto.ids.map((id) => id.toLowerCase());
    try {
      const result = await this.write(user, async (tx) => {
        const pipeline = await this.requirePipeline(tx, user, pipelineId);
        const current = (
          await this.readStages(tx, user.companyId, pipelineId)
        ).filter(isMovable);
        const currentIds = current.map((stage) => stage.id);
        if (!isExactMovableSet(currentIds, ids)) {
          throw new ConflictException(MSG_ORDER_STALE);
        }
        const changed = !isSameOrder(currentIds, ids);
        if (changed) {
          const last = await tx.pipelineStage.aggregate({
            where: { companyId: user.companyId, pipelineId },
            _max: { position: true },
          });
          const base = (last._max.position ?? -1) + 1;
          await tx.$executeRaw`
            UPDATE "PipelineStage" AS s SET "position" = ${base}::int + o."ord" - 1, "updatedAt" = now()
            FROM unnest(ARRAY[${Prisma.join(ids.map((id) => Prisma.sql`${id}::uuid`))}]::uuid[])
              WITH ORDINALITY AS o("id", "ord")
            WHERE s."id" = o."id" AND s."pipelineId" = ${pipelineId}::uuid
              AND s."companyId" = ${user.companyId}::uuid`;
        }
        return {
          pipeline: toPipeline(
            pipeline,
            await this.readStages(tx, user.companyId, pipelineId),
          ),
          changed,
        };
      });
      this.logger.log(
        `[pipelines:orderStages] actor=${user.id} pipeline=${pipelineId} count=${ids.length} changed=${String(result.changed)}`,
      );
      return result.pipeline;
    } catch (error) {
      throw this.fail('orderStages', error, MSG_SAVE_FAILED);
    }
  }

  async removeStage(
    user: AuthUser,
    pipelineId: string,
    stageId: string,
  ): Promise<{ id: string }> {
    try {
      await this.write(user, async (tx) => {
        await this.requirePipeline(tx, user, pipelineId);
        const existing = await this.requireStage(tx, user, pipelineId, stageId);
        if (!isMovable(existing)) throw new ConflictException(MSG_FIXED);
        const stages = await this.readStages(tx, user.companyId, pipelineId);
        if (stages.filter(isMovable).length <= 1) {
          const awaiting = stages.find(
            (stage) => stage.systemKey === 'AWAITING_PAYMENT',
          );
          throw new ConflictException(
            `Keep at least one stage before ${awaiting?.name ?? AWAITING_PAYMENT_FALLBACK_NAME}`,
          );
        }
        // Removed first: this takes the stage row lock that deal writes share,
        // so a deal saved at the same moment either committed before the check
        // below and is found, or waits and is refused.
        await tx.pipelineStage.update({
          where: { id: existing.id },
          data: { archivedAt: new Date() },
          select: { id: true },
        });
        const used = await tx.pipelineStage.findFirst({
          where: { id: existing.id, deals: { some: {} } },
          select: { id: true },
        });
        if (used) throw new ConflictException(MSG_STAGE_HAS_DEALS);
        await this.audit.record(tx, user, [
          {
            action: 'pipelinestage.removed',
            entityId: existing.id,
            before: { name: existing.name, probability: existing.probability },
          },
        ]);
      });
      this.logger.log(
        `[pipelines:removeStage] actor=${user.id} stage=${stageId}`,
      );
      return { id: stageId };
    } catch (error) {
      throw this.fail('removeStage', error, MSG_SAVE_FAILED);
    }
  }

  // --- helpers ---------------------------------------------------------------

  /** One transaction under the per-company pipelines lock; one retry on deadlock. */
  private async write<T>(
    user: AuthUser,
    operation: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    const run = (): Promise<T> =>
      this.prisma.$transaction(async (tx) => {
        await lockCompany(tx, `${user.companyId}:pipelines`);
        return operation(tx);
      }, DEFAULT_TX_OPTIONS);
    try {
      return await run();
    } catch (error) {
      if (!isDeadlock(error)) throw error;
      return await run();
    }
  }

  private async requirePipeline(
    tx: Db,
    user: AuthUser,
    pipelineId: string,
  ): Promise<PipelineRow> {
    const pipeline = await tx.pipeline.findFirst({
      where: { id: pipelineId, companyId: user.companyId },
      select: { id: true, name: true },
    });
    if (!pipeline) throw new NotFoundException(MSG_PIPELINE_NOT_FOUND);
    return pipeline;
  }

  private async requireStage(
    tx: Db,
    user: AuthUser,
    pipelineId: string,
    stageId: string,
  ): Promise<StageRow> {
    const stage = await tx.pipelineStage.findFirst({
      where: {
        id: stageId,
        pipelineId,
        companyId: user.companyId,
        archivedAt: null,
      },
      select: STAGE_SELECT,
    });
    if (!stage) throw new NotFoundException(MSG_STAGE_NOT_FOUND);
    return stage;
  }

  /** Checked with a query under the lock, not read from a unique violation. */
  private async assertNameFree(
    tx: Db,
    user: AuthUser,
    pipelineId: string,
    normalizedName: string,
    excludeId: string | null,
  ): Promise<void> {
    const taken = await tx.pipelineStage.findFirst({
      where: {
        companyId: user.companyId,
        pipelineId,
        archivedAt: null,
        normalizedName,
        ...(excludeId === null ? {} : { id: { not: excludeId } }),
      },
      select: { id: true },
    });
    if (taken) throw new ConflictException(MSG_NAME_TAKEN);
  }

  /** Current stages in display order: type, key (nulls first), position. */
  private async readStages(
    db: Pick<Prisma.TransactionClient, 'pipelineStage'>,
    companyId: string,
    pipelineId: string,
  ): Promise<StageRow[]> {
    return db.pipelineStage.findMany({
      where: { companyId, pipelineId, archivedAt: null },
      orderBy: [
        { type: 'asc' },
        { systemKey: { sort: 'asc', nulls: 'first' } },
        { position: 'asc' },
        { id: 'asc' },
      ],
      select: STAGE_SELECT,
    });
  }

  private async readOne(
    tx: Db,
    user: AuthUser,
    pipelineId: string,
    stageId: string,
  ): Promise<PipelineStage> {
    const stages = toStages(
      await this.readStages(tx, user.companyId, pipelineId),
    );
    const stage = stages.find((item) => item.id === stageId);
    if (!stage) throw new NotFoundException(MSG_STAGE_NOT_FOUND);
    return stage;
  }

  private fail(
    method: string,
    error: unknown,
    fallbackMessage: string,
  ): HttpException {
    if (error instanceof HttpException) return error;
    if (hasCode(error, 'P2002')) {
      this.logger.warn(`[pipelines:${method}] unique conflict`);
      return new ConflictException(MSG_DEADLOCK);
    }
    if (isDeadlock(error)) return new ConflictException(MSG_DEADLOCK);
    this.logger.error(`[pipelines:${method}] ${describeError(error)}`);
    return new InternalServerErrorException(fallbackMessage);
  }
}
