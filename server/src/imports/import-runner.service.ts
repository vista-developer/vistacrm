import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import { hasPermission } from '../common/authorization/has-permission';
import { readCsv } from '../common/csv/csv-reader';
import type { Sheet } from '../common/csv/sheet';
import { readXlsx } from '../common/csv/xlsx-reader';
import {
  DEFAULT_TX_OPTIONS,
  IMPORT_BATCH_SIZE,
  IMPORT_ERRORS_MAX,
  IMPORT_FIRST_RUN_MS,
  IMPORT_LEASE_MS,
  IMPORT_MAX_ATTEMPTS,
  IMPORT_POLL_INTERVAL_MS,
  IMPORT_TX_OPTIONS,
} from '../common/constants';
import {
  describeError,
  describeSafeError,
} from '../common/errors/describe-error';
import type { AuthUser } from '../common/types/auth-user';
import {
  ImportFailure,
  ImportStatus,
  Prisma,
  type ImportEntity,
} from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { FileCleanupService } from '../storage/file-cleanup.service';
import {
  STORAGE_PROVIDER,
  StorageFileMissingError,
  type StorageProvider,
} from '../storage/storage.types';
import { UsersService } from '../users/users.service';
import type { ColumnMapping } from './import-columns';
import { isRowFailure, rowMessage, sum, type Totals } from './import-batch';
import {
  collectErrors,
  evaluateRows,
  type EvaluatedRow,
  type SheetRowInput,
} from './import-evaluate';
import { sheetRows } from './import-file';
import { ImportRegistry } from './import-registry';
import type { ImportOptions, ImportTarget } from './import-target';
import { readColumns, readOptions } from './imports.service';
import type { ImportRowError } from './imports.types';

/** Jobs finished in one tick, so one tick always ends. */
const MAX_JOBS_PER_TICK = 5;
/** How long shutdown waits for a tick in progress. */
const SHUTDOWN_WAIT_MS = 10_000;

/** Tests and one-off scripts never start the timer. */
function isTestRun(): boolean {
  return (
    process.env.NODE_ENV === 'test' || process.env.JEST_WORKER_ID !== undefined
  );
}

type ClaimedJob = {
  id: string;
  companyId: string;
  createdById: string;
  entity: ImportEntity;
  format: 'CSV' | 'XLSX';
  storageKey: string | null;
  columns: Prisma.JsonValue;
  options: Prisma.JsonValue;
  processedRows: number;
  totalRows: number;
  attempts: number;
};

type LockedJob = {
  status: ImportStatus;
  processedRows: number;
  errors: Prisma.JsonValue;
  errorsTruncated: boolean;
};

type BatchResult = 'went_on' | 'stopped';

function readStoredErrors(json: Prisma.JsonValue): ImportRowError[] {
  if (!Array.isArray(json)) return [];
  return json as unknown as ImportRowError[];
}

/**
 * The import runner (plan 27, 5.10): a database-polled timer like
 * `ReminderDispatcherService`, no queue. First run 20 s after start, then
 * every `IMPORT_POLL_INTERVAL_MS`. One run at a time per process; a lease on
 * the job row (`FOR UPDATE SKIP LOCKED`) keeps two servers off the same job.
 * Each batch of 200 rows is one transaction in which the cursor and the added
 * rows move together, so a crash never adds a row twice. Logs carry job ids,
 * counts and reasons only, never a file name, heading or cell value.
 */
@Injectable()
export class ImportRunnerService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ImportRunnerService.name);
  private first: NodeJS.Timeout | null = null;
  private every: NodeJS.Timeout | null = null;
  private current: Promise<void> | null = null;
  private stopping = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly users: UsersService,
    private readonly registry: ImportRegistry,
    private readonly audit: AuditService,
    private readonly cleanup: FileCleanupService,
    @Inject(STORAGE_PROVIDER) private readonly storage: StorageProvider,
  ) {}

  onModuleInit(): void {
    if (isTestRun()) return;
    this.first = setTimeout(() => {
      this.first = null;
      void this.tick();
      this.every = setInterval(() => void this.tick(), IMPORT_POLL_INTERVAL_MS);
      this.every.unref();
    }, IMPORT_FIRST_RUN_MS);
    this.first.unref();
  }

  /** Stops the timers and gives a run in progress a moment to end. */
  async onModuleDestroy(): Promise<void> {
    this.stopping = true;
    if (this.first !== null) clearTimeout(this.first);
    if (this.every !== null) clearInterval(this.every);
    this.first = null;
    this.every = null;
    const running = this.current;
    if (running === null) return;
    let timer: NodeJS.Timeout | undefined;
    await Promise.race([
      running,
      new Promise<void>((resolve) => {
        timer = setTimeout(resolve, SHUTDOWN_WAIT_MS);
      }),
    ]);
    if (timer !== undefined) clearTimeout(timer);
  }

  private tick(): Promise<void> {
    if (this.current !== null) return this.current;
    const run = (async (): Promise<void> => {
      try {
        await this.runOnce();
      } catch (error) {
        this.logger.error(`[imports:run] tick failed: ${describeError(error)}`);
      } finally {
        this.current = null;
      }
    })();
    this.current = run;
    return run;
  }

  /** One run: expire old checks, then work on claimed jobs. Never throws a job's failure. */
  async runOnce(): Promise<void> {
    try {
      await this.expirePreviews();
    } catch (error) {
      this.logger.error(`[imports:expire] failed: ${describeError(error)}`);
    }
    for (let n = 0; n < MAX_JOBS_PER_TICK && !this.stopping; n += 1) {
      let job: ClaimedJob | null;
      try {
        job = await this.claim();
      } catch (error) {
        this.logger.error(`[imports:claim] failed: ${describeError(error)}`);
        return;
      }
      if (job === null) return;
      try {
        await this.work(job);
      } catch (error) {
        // Keep the lease: the job is taken again when it ends.
        this.logger.error(
          `[imports:run] job=${job.id} error=${describeSafeError(error)}`,
        );
      }
    }
  }

  // --- expire --------------------------------------------------------------------

  /** Checks nobody started: the job ends and its file is due now. */
  private async expirePreviews(): Promise<void> {
    const due = await this.prisma.importJob.findMany({
      where: { status: ImportStatus.PREVIEWED, expiresAt: { lt: new Date() } },
      select: { id: true },
      take: 100,
    });
    for (const { id } of due) {
      await this.prisma.$transaction(async (tx) => {
        const [locked] = await tx.$queryRaw<{ storageKey: string | null }[]>`
          SELECT "storageKey" FROM "ImportJob"
          WHERE "id" = ${id}::uuid AND "status" = 'PREVIEWED'
            AND "expiresAt" < now()
          FOR UPDATE SKIP LOCKED`;
        if (locked === undefined) return;
        await tx.importJob.update({
          where: { id },
          data: {
            status: ImportStatus.EXPIRED,
            finishedAt: new Date(),
            storageKey: null,
          },
        });
        if (locked.storageKey !== null) {
          await this.cleanup.dueNowWithin(tx, locked.storageKey);
        }
      }, DEFAULT_TX_OPTIONS);
    }
  }

  // --- claim ---------------------------------------------------------------------

  /**
   * Takes one queued or running job whose lease is free, with `FOR UPDATE SKIP
   * LOCKED`, and leases it. A job claimed `IMPORT_MAX_ATTEMPTS` times already
   * ends as failed.
   */
  private claim(): Promise<ClaimedJob | null> {
    return this.prisma.$transaction(async (tx) => {
      const [picked] = await tx.$queryRaw<{ id: string }[]>`
        SELECT "id" FROM "ImportJob"
        WHERE "status" IN ('QUEUED', 'RUNNING')
          AND ("leaseUntil" IS NULL OR "leaseUntil" < now())
        ORDER BY "startedAt", "id"
        LIMIT 1
        FOR UPDATE SKIP LOCKED`;
      if (picked === undefined) return null;
      const job = await tx.importJob.findUniqueOrThrow({
        where: { id: picked.id },
        select: {
          id: true,
          status: true,
          companyId: true,
          createdById: true,
          entity: true,
          format: true,
          storageKey: true,
          columns: true,
          options: true,
          processedRows: true,
          totalRows: true,
          attempts: true,
        },
      });
      if (job.attempts >= IMPORT_MAX_ATTEMPTS) {
        await this.finishWithin(
          tx,
          job,
          ImportStatus.FAILED,
          ImportFailure.UNEXPECTED,
        );
        return null;
      }
      await tx.importJob.update({
        where: { id: job.id },
        data: {
          status: ImportStatus.RUNNING,
          // Only a lease that ran out mid-run counts; a first claim does not.
          ...(job.status === ImportStatus.RUNNING
            ? { attempts: { increment: 1 } }
            : {}),
          leaseUntil: new Date(Date.now() + IMPORT_LEASE_MS),
        },
      });
      return job;
    }, DEFAULT_TX_OPTIONS);
  }

  // --- work ----------------------------------------------------------------------

  private async work(job: ClaimedJob): Promise<void> {
    const target = this.registry.get(job.entity);
    if (target === undefined) {
      await this.finish(job, ImportStatus.FAILED, ImportFailure.UNEXPECTED);
      return;
    }
    const refusal = await this.importerProblem(job, target);
    if (refusal !== null) {
      await this.finish(job, ImportStatus.FAILED, refusal);
      return;
    }
    if (job.storageKey === null) {
      await this.finish(job, ImportStatus.FAILED, ImportFailure.FILE_MISSING);
      return;
    }
    let sheet: Sheet;
    try {
      sheet = await this.readStored(job);
    } catch (error) {
      if (error instanceof StorageFileMissingError) {
        await this.finish(job, ImportStatus.FAILED, ImportFailure.FILE_MISSING);
        return;
      }
      throw error;
    }
    const mapping: ColumnMapping[] = readColumns(job.columns);
    const options: ImportOptions = readOptions(job.options);
    const rows = sheetRows(sheet);
    let cursor = job.processedRows;
    let batch = Math.floor(cursor / IMPORT_BATCH_SIZE);
    while (!this.stopping) {
      const slice = rows.slice(cursor, cursor + IMPORT_BATCH_SIZE);
      if (slice.length === 0) {
        await this.finish(job, ImportStatus.COMPLETED, null);
        return;
      }
      const again = await this.importerProblem(job, target);
      if (again !== null) {
        await this.finish(job, ImportStatus.FAILED, again);
        return;
      }
      const user = await this.users.actingUserFor(
        job.companyId,
        job.createdById,
      );
      if (user === null) {
        await this.finish(
          job,
          ImportStatus.FAILED,
          ImportFailure.IMPORTER_INACTIVE,
        );
        return;
      }
      const result = await this.runBatch(
        job,
        target,
        user,
        options,
        mapping,
        slice,
        cursor,
        batch,
      );
      if (result === 'stopped') return;
      cursor += slice.length;
      batch += 1;
    }
  }

  /** Why the importer may no longer run this import, or null when they may. */
  private async importerProblem(
    job: ClaimedJob,
    target: ImportTarget,
  ): Promise<ImportFailure | null> {
    const user = await this.users.actingUserFor(job.companyId, job.createdById);
    if (user === null) return ImportFailure.IMPORTER_INACTIVE;
    if (
      !hasPermission(user, target.module, 'import') ||
      !hasPermission(user, target.module, 'create')
    ) {
      return ImportFailure.PERMISSION_LOST;
    }
    return null;
  }

  private async readStored(job: ClaimedJob): Promise<Sheet> {
    if (job.storageKey === null) throw new StorageFileMissingError();
    const opened = await this.storage.open(job.storageKey);
    const chunks: Buffer[] = [];
    for await (const chunk of opened.stream) {
      chunks.push(
        Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array),
      );
    }
    const buffer = Buffer.concat(chunks);
    return job.format === 'XLSX' ? readXlsx(buffer) : readCsv(buffer);
  }

  // --- one batch -----------------------------------------------------------------

  private async runBatch(
    job: ClaimedJob,
    target: ImportTarget,
    user: AuthUser,
    options: ImportOptions,
    mapping: readonly ColumnMapping[],
    slice: readonly SheetRowInput[],
    cursor: number,
    batch: number,
  ): Promise<BatchResult> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const locked = await this.lockJob(tx, job, cursor);
        if (locked === null) return 'stopped';
        const evaluated = await evaluateRows({
          target,
          user,
          options,
          mapping,
          rows: slice,
        });
        for (const item of evaluated) {
          if (item.kind === 'READY') {
            await target.insert(tx, user, item.parsed, job.id);
          }
        }
        await this.advance(
          tx,
          job.id,
          locked,
          evaluated,
          sum(evaluated),
          slice.length,
        );
        return 'went_on';
      }, IMPORT_TX_OPTIONS);
    } catch (error) {
      // A unique-index race or one bad row: the batch rolled back, so run it
      // again one row per transaction so a bad row fails alone.
      this.logger.warn(
        `[imports:run] job=${job.id} batch=${batch} error=${describeSafeError(error)} rows one by one`,
      );
    }
    for (let i = 0; i < slice.length; i += 1) {
      const row = slice[i];
      if (row === undefined) continue;
      const result = await this.runRow(
        job,
        target,
        user,
        options,
        mapping,
        row,
        cursor + i,
      );
      if (result === 'stopped') return 'stopped';
    }
    return 'went_on';
  }

  private async runRow(
    job: ClaimedJob,
    target: ImportTarget,
    user: AuthUser,
    options: ImportOptions,
    mapping: readonly ColumnMapping[],
    row: SheetRowInput,
    cursor: number,
  ): Promise<BatchResult> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const locked = await this.lockJob(tx, job, cursor);
        if (locked === null) return 'stopped';
        const [evaluated] = await evaluateRows({
          target,
          user,
          options,
          mapping,
          rows: [row],
        });
        if (evaluated === undefined) return 'stopped';
        if (evaluated.kind === 'READY') {
          await target.insert(tx, user, evaluated.parsed, job.id);
        }
        await this.advance(
          tx,
          job.id,
          locked,
          [evaluated],
          sum([evaluated]),
          1,
        );
        return 'went_on';
      }, IMPORT_TX_OPTIONS);
    } catch (error) {
      if (!isRowFailure(error)) throw error;
      const message = rowMessage(error);
      return this.prisma.$transaction(async (tx) => {
        const locked = await this.lockJob(tx, job, cursor);
        if (locked === null) return 'stopped';
        const failed: EvaluatedRow = {
          row: row.row,
          kind: 'ERROR',
          parsed: null,
          errors: [{ row: row.row, column: null, kind: 'ERROR', message }],
        };
        await this.advance(tx, job.id, locked, [failed], sum([failed]), 1);
        return 'went_on';
      }, DEFAULT_TX_OPTIONS);
    }
  }

  /**
   * First thing in a batch transaction: one import of an entity at a time in
   * the company, then the job row. Null when the job is no longer running
   * (cancelled) or its cursor moved, so nothing is written.
   */
  private async lockJob(
    tx: Prisma.TransactionClient,
    job: ClaimedJob,
    cursor: number,
  ): Promise<LockedJob | null> {
    const key = `${job.companyId}:import:${job.entity}`;
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${key}))`;
    const [locked] = await tx.$queryRaw<LockedJob[]>`
      SELECT "status", "processedRows", "errors", "errorsTruncated"
      FROM "ImportJob" WHERE "id" = ${job.id}::uuid FOR UPDATE`;
    if (
      locked === undefined ||
      locked.status !== ImportStatus.RUNNING ||
      Number(locked.processedRows) !== cursor
    ) {
      return null;
    }
    return locked;
  }

  /** Moves the cursor, the counts and the problems together, and renews the lease. */
  private async advance(
    tx: Prisma.TransactionClient,
    id: string,
    locked: LockedJob,
    evaluated: readonly EvaluatedRow[],
    totals: Totals,
    length: number,
  ): Promise<void> {
    const errors = readStoredErrors(locked.errors);
    let truncated = locked.errorsTruncated;
    for (const item of evaluated) {
      if (collectErrors(errors, item.errors, IMPORT_ERRORS_MAX))
        truncated = true;
    }
    await tx.importJob.update({
      where: { id },
      data: {
        processedRows: { increment: length },
        insertedCount: { increment: totals.inserted },
        skippedCount: { increment: totals.skipped },
        failedCount: { increment: totals.failed },
        errors: errors,
        errorsTruncated: truncated,
        // Progress was committed, so earlier lease losses no longer count.
        attempts: 0,
        leaseUntil: new Date(Date.now() + IMPORT_LEASE_MS),
      },
    });
  }

  // --- finish --------------------------------------------------------------------

  private async finish(
    job: Pick<ClaimedJob, 'id' | 'companyId' | 'createdById' | 'storageKey'>,
    status: 'COMPLETED' | 'FAILED',
    failure: ImportFailure | null,
  ): Promise<void> {
    await this.prisma.$transaction(
      (tx) => this.finishWithin(tx, job, status, failure),
      DEFAULT_TX_OPTIONS,
    );
    this.logger.log(
      `[imports:run] job=${job.id} finished status=${status}${failure === null ? '' : ` failure=${failure}`}`,
    );
  }

  /**
   * Ends the job in the caller's transaction: status, the file due for
   * removal and the audit row together. Rows already added always stay. A job
   * cancelled meanwhile stays cancelled.
   */
  private async finishWithin(
    tx: Prisma.TransactionClient,
    job: Pick<ClaimedJob, 'id' | 'companyId' | 'createdById'>,
    status: 'COMPLETED' | 'FAILED',
    failure: ImportFailure | null,
  ): Promise<void> {
    const [locked] = await tx.$queryRaw<
      {
        status: ImportStatus;
        storageKey: string | null;
      }[]
    >`
      SELECT "status", "storageKey" FROM "ImportJob"
      WHERE "id" = ${job.id}::uuid FOR UPDATE`;
    if (
      locked === undefined ||
      (locked.status !== ImportStatus.RUNNING &&
        locked.status !== ImportStatus.QUEUED)
    ) {
      return;
    }
    const done = await tx.importJob.update({
      where: { id: job.id },
      data: {
        status,
        failure,
        finishedAt: new Date(),
        storageKey: null,
        leaseUntil: null,
      },
      select: { insertedCount: true, skippedCount: true, failedCount: true },
    });
    if (locked.storageKey !== null) {
      await this.cleanup.dueNowWithin(tx, locked.storageKey);
    }
    await this.audit.record(
      tx,
      { companyId: job.companyId, id: job.createdById },
      [
        {
          action: 'importjob.finished',
          entityId: job.id,
          after: {
            status,
            insertedCount: done.insertedCount,
            skippedCount: done.skippedCount,
            failedCount: done.failedCount,
            failure,
          },
        },
      ],
    );
  }
}
