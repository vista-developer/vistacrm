import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import {
  DEFAULT_TX_OPTIONS,
  FILE_CLEANUP_BATCH,
  FILE_CLEANUP_FIRST_RUN_MS,
  FILE_CLEANUP_GRACE_MS,
  FILE_CLEANUP_INTERVAL_MS,
  FILE_CLEANUP_MAX_BACKOFF_HOURS,
} from '../common/constants';
import {
  describeError,
  describeStorageError,
} from '../common/errors/describe-error';
import type { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { STORAGE_PROVIDER, type StorageProvider } from './storage.types';
import { StoredContentRegistry } from './stored-content.registry';

const HOUR_MS = 60 * 60 * 1000;

/**
 * When a claimed row is due again: one hour more per attempt, at most 24. A
 * file that cannot be removed is tried less and less often, never given up.
 */
export function nextRunAfter(attempts: number, now: Date): Date {
  const hours = Math.min(
    Math.max(Math.trunc(attempts), 1),
    FILE_CLEANUP_MAX_BACKOFF_HOURS,
  );
  return new Date(now.getTime() + hours * HOUR_MS);
}

export type CleanupOutcome = 'removed' | 'kept' | 'failed';

/** Tests and one-off scripts never start the timer. */
function isTestRun(): boolean {
  return (
    process.env.NODE_ENV === 'test' || process.env.JEST_WORKER_ID !== undefined
  );
}

/**
 * Stored content that must go (plan 16, 5.4). The database always knows which
 * content may go: a `FileCleanup` row exists from before an upload until its
 * record row is saved, and from a delete until the content is gone. The folder
 * is never scanned. No storage access happens inside a transaction here, and
 * no storage key or file name enters a log.
 *
 * The job is a plain timer that is not awaited and does not keep the process
 * alive. It is not started in tests.
 */
@Injectable()
export class FileCleanupService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(FileCleanupService.name);
  private first: NodeJS.Timeout | null = null;
  private every: NodeJS.Timeout | null = null;
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    @Inject(STORAGE_PROVIDER) private readonly storage: StorageProvider,
    private readonly stored: StoredContentRegistry,
  ) {}

  onModuleInit(): void {
    if (isTestRun()) return;
    this.first = setTimeout(() => {
      this.first = null;
      void this.tick();
      this.every = setInterval(
        () => void this.tick(),
        FILE_CLEANUP_INTERVAL_MS,
      );
      this.every.unref();
    }, FILE_CLEANUP_FIRST_RUN_MS);
    this.first.unref();
  }

  onModuleDestroy(): void {
    if (this.first !== null) clearTimeout(this.first);
    if (this.every !== null) clearInterval(this.every);
    this.first = null;
    this.every = null;
  }

  // --- used by the upload and delete flows --------------------------------------

  /**
   * Before the content is saved: it may go if no row ever claims it. Content
   * that waits long before its record is written (an import check waiting to
   * be started) passes a later `runAfter`.
   */
  async expect(storageKey: string, runAfter?: Date): Promise<void> {
    await this.prisma.fileCleanup.create({
      data: {
        storageKey,
        runAfter: runAfter ?? new Date(Date.now() + FILE_CLEANUP_GRACE_MS),
      },
    });
  }

  /**
   * In the transaction that saves the record row. True when the row was there
   * untouched (`attempts = 0`) and is now gone: the content is the record's.
   * False when the job took it, which means the content may be gone too.
   */
  async settleWithin(
    tx: Prisma.TransactionClient,
    storageKey: string,
  ): Promise<boolean> {
    const settled = await tx.fileCleanup.deleteMany({
      where: { storageKey, attempts: 0 },
    });
    return settled.count === 1;
  }

  /** In the transaction that deletes a record row: the content is due now. */
  async dueNowWithin(
    tx: Prisma.TransactionClient,
    storageKey: string,
  ): Promise<void> {
    await tx.fileCleanup.createMany({
      data: [{ storageKey, runAfter: new Date() }],
      skipDuplicates: true,
    });
  }

  /**
   * After a failed upload: take the row (`attempts + 1`) so the saving
   * transaction can no longer settle it. False means it is gone: the
   * transaction did commit, or the job already finished.
   */
  async claim(storageKey: string): Promise<boolean> {
    const claimed = await this.prisma.fileCleanup.updateMany({
      where: { storageKey },
      data: { attempts: { increment: 1 } },
    });
    return claimed.count > 0;
  }

  /**
   * Removes the content, then the row. A failure is logged and left for the
   * job; it never fails the caller. Content that is already gone counts as
   * removed. A key a record row still uses keeps its content.
   */
  async remove(storageKey: string): Promise<CleanupOutcome> {
    // Storage never reads a record table: every owner of stored content
    // registered a check. A check that failed counts as a doubt, so the
    // content stays for the next run.
    const use = await this.stored.use(storageKey);
    if (use.failed.length > 0) {
      this.logger.error(
        `[storage:cleanup] could not check the file owners: ${use.failed.join(',')}`,
      );
      return 'failed';
    }
    if (use.used) {
      this.logger.error(
        '[storage:cleanup] content kept, a record still uses it',
      );
      await this.dropRow(storageKey);
      return 'kept';
    }
    try {
      await this.storage.delete(storageKey);
    } catch (error) {
      this.logger.error(
        `[storage:cleanup] content not removed: ${describeStorageError(error)}`,
      );
      return 'failed';
    }
    await this.dropRow(storageKey);
    return 'removed';
  }

  // --- the job -----------------------------------------------------------------

  /** One run: at most `FILE_CLEANUP_BATCH` due rows. Returns how many it took. */
  async runOnce(): Promise<number> {
    const keys = await this.claimDue();
    for (const key of keys) await this.remove(key);
    return keys.length;
  }

  private async tick(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      const taken = await this.runOnce();
      if (taken > 0) {
        this.logger.log(`[storage:cleanup] processed ${taken} due files`);
      }
    } catch (error) {
      this.logger.error(
        `[storage:cleanup] run failed: ${describeError(error)}`,
      );
    } finally {
      this.running = false;
    }
  }

  /**
   * Takes the due rows with `FOR UPDATE SKIP LOCKED`, raising `attempts` and
   * moving `runAfter` on, so two servers or a slow run never clash. The lock
   * ends with this transaction; the content is removed after it.
   */
  private claimDue(): Promise<string[]> {
    return this.prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<
        { storageKey: string; attempts: number }[]
      >`
        SELECT "storageKey", "attempts" FROM "FileCleanup"
        WHERE "runAfter" <= now()
        ORDER BY "runAfter"
        LIMIT ${FILE_CLEANUP_BATCH}
        FOR UPDATE SKIP LOCKED`;
      const now = new Date();
      for (const row of rows) {
        const attempts = Number(row.attempts) + 1;
        await tx.fileCleanup.update({
          where: { storageKey: row.storageKey },
          data: { attempts, runAfter: nextRunAfter(attempts, now) },
        });
      }
      return rows.map((row) => row.storageKey);
    }, DEFAULT_TX_OPTIONS);
  }

  private async dropRow(storageKey: string): Promise<void> {
    try {
      await this.prisma.fileCleanup.deleteMany({ where: { storageKey } });
    } catch (error) {
      this.logger.error(
        `[storage:cleanup] clean-up row not removed: ${describeError(error)}`,
      );
    }
  }
}
