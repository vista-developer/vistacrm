import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
  PayloadTooLargeException,
  type OnModuleInit,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { AuditService } from '../audit/audit.service';
import { SheetReadError } from '../common/csv/sheet';
import { hasPermission } from '../common/authorization/has-permission';
import { ownerScope } from '../common/authorization/owner-scope';
import {
  DEFAULT_TX_OPTIONS,
  IMPORT_ERRORS_MAX,
  IMPORT_MAX_BYTES,
  IMPORT_PREVIEW_CLEANUP_HOURS,
  IMPORT_PREVIEW_TTL_HOURS,
  type ExportFormat,
} from '../common/constants';
import {
  describeError,
  describeStorageError,
} from '../common/errors/describe-error';
import type { ExportFile } from '../common/export/export-columns';
import { cleanFileName } from '../common/file-type';
import { FORBIDDEN_MESSAGE } from '../common/guards/permission.guard';
import type { AuthUser } from '../common/types/auth-user';
import type { Paginated } from '../common/types/paginated';
import {
  PermissionModule,
  ImportStatus,
  type ImportEntity,
  type Prisma,
} from '../generated/prisma/client';
import { LeadSourcesService } from '../lead-sources/lead-sources.service';
import { PrismaService } from '../prisma/prisma.service';
import { FileCleanupService } from '../storage/file-cleanup.service';
import { settleFailedUpload } from '../storage/settle-upload';
import {
  STORAGE_PROVIDER,
  type StorageProvider,
} from '../storage/storage.types';
import { StoredContentRegistry } from '../storage/stored-content.registry';
import { UsersService } from '../users/users.service';
import type { CreateImportDto } from './dto/create-import.dto';
import type { ListImportsDto } from './dto/list-imports.dto';
import { ImportColumnError, mapColumns, labelOf } from './import-columns';
import {
  collectErrors,
  evaluateRows,
  type EvaluatedRow,
} from './import-evaluate';
import {
  MSG_NO_FILE,
  contentTypeOf,
  readUpload,
  sheetRows,
} from './import-file';
import { MSG_FILE_TOO_BIG } from './import-too-large.interceptor';
import { MSG_CANNOT_ASSIGN, optionOwnerProblem } from './import-parse';
import { ImportRegistry } from './import-registry';
import type { ImportOptions, ImportTarget } from './import-target';
import { buildImportTemplate } from './import-template';
import type {
  ImportJobListItem,
  ImportJobView,
  ImportRowError,
  StoredColumn,
  StoredOptions,
} from './imports.types';

export type UploadedImport = {
  originalname: string;
  buffer: Buffer;
};

const MSG_NOT_FOUND = 'Import not found';
const MSG_NOT_SAVED = 'The file could not be saved. Try again';
const MSG_LOAD_FAILED = 'Failed to load imports';
const MSG_EXPIRED = 'This check has expired. Upload the file again.';
const MSG_STOPPED = 'This import was stopped. Upload the file again.';
const MSG_STARTED = 'This import has already started.';
const MSG_FINISHED = 'This import has already finished.';
const MSG_NOTHING = 'There are no rows to add.';
const HOUR_MS = 60 * 60 * 1000;

const JOB_INCLUDE = {
  createdBy: { select: { id: true, name: true, isActive: true } },
} satisfies Prisma.ImportJobInclude;

type JobRow = Prisma.ImportJobGetPayload<{ include: typeof JOB_INCLUDE }>;

const OPEN: readonly ImportStatus[] = [
  ImportStatus.PREVIEWED,
  ImportStatus.QUEUED,
  ImportStatus.RUNNING,
];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** What `ImportJob.columns` holds, read defensively. */
export function readColumns(json: Prisma.JsonValue): StoredColumn[] {
  if (!Array.isArray(json)) return [];
  const out: StoredColumn[] = [];
  for (const item of json) {
    if (!isRecord(item) || typeof item.header !== 'string') continue;
    out.push({
      header: item.header,
      field: typeof item.field === 'string' ? item.field : null,
    });
  }
  return out;
}

/** What `ImportJob.options` holds, read defensively. */
export function readOptions(json: Prisma.JsonValue): StoredOptions {
  if (!isRecord(json)) return { duplicates: 'SKIP' };
  return {
    duplicates: json.duplicates === 'IMPORT' ? 'IMPORT' : 'SKIP',
    ...(typeof json.defaultSourceId === 'string'
      ? { defaultSourceId: json.defaultSourceId }
      : {}),
    ...(typeof json.ownerId === 'string' ? { ownerId: json.ownerId } : {}),
  };
}

function readErrors(json: Prisma.JsonValue): ImportRowError[] {
  if (!Array.isArray(json)) return [];
  const out: ImportRowError[] = [];
  for (const item of json) {
    if (
      !isRecord(item) ||
      typeof item.row !== 'number' ||
      typeof item.message !== 'string'
    ) {
      continue;
    }
    out.push({
      row: item.row,
      column: typeof item.column === 'string' ? item.column : null,
      kind: item.kind === 'DUPLICATE' ? 'DUPLICATE' : 'ERROR',
      message: item.message,
    });
  }
  return out;
}

/**
 * Importing leads, companies and contacts from a CSV or Excel file (plan 27,
 * Part C and C2). This service owns only `ImportJob`: it checks a file,
 * starts and cancels jobs and shows them. The records themselves are added by
 * `ImportRunnerService` through the owning modules.
 */
@Injectable()
export class ImportsService implements OnModuleInit {
  private readonly logger = new Logger(ImportsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly registry: ImportRegistry,
    private readonly users: UsersService,
    private readonly sources: LeadSourcesService,
    private readonly cleanup: FileCleanupService,
    private readonly stored: StoredContentRegistry,
    @Inject(STORAGE_PROVIDER) private readonly storage: StorageProvider,
  ) {}

  onModuleInit(): void {
    // Without this the clean-up job would delete a file a job still needs.
    this.stored.register({
      key: 'imports',
      isUsed: async (storageKey) =>
        (await this.prisma.importJob.findFirst({
          where: { storageKey },
          select: { id: true },
        })) !== null,
    });
  }

  // --- the check ---------------------------------------------------------------

  async preview(
    user: AuthUser,
    entity: ImportEntity,
    dto: CreateImportDto,
    file: UploadedImport | undefined,
  ): Promise<ImportJobView> {
    const target = this.targetFor(entity);
    this.assertCanImport(user, target);
    if (file === undefined || file.buffer.length === 0) {
      throw new BadRequestException(MSG_NO_FILE);
    }
    if (file.buffer.length > IMPORT_MAX_BYTES) {
      throw new PayloadTooLargeException(MSG_FILE_TOO_BIG);
    }
    const options: ImportOptions = {
      duplicates: dto.duplicates ?? 'SKIP',
      ...(dto.defaultSourceId === undefined
        ? {}
        : { defaultSourceId: dto.defaultSourceId }),
      ...(dto.ownerId === undefined ? {} : { ownerId: dto.ownerId }),
    };
    await target.checkOptions(user, options);
    if (options.ownerId !== undefined && options.ownerId !== user.id) {
      if (!hasPermission(user, target.module, 'assign')) {
        throw new ForbiddenException(FORBIDDEN_MESSAGE);
      }
      const ownerId = options.ownerId;
      await this.prisma.$transaction(
        (tx) =>
          this.users.lockAssignee(
            tx,
            user,
            ownerId,
            [target.module],
            'ownerId',
          ),
        DEFAULT_TX_OPTIONS,
      );
    }

    let sheet;
    try {
      sheet = await readUpload(file.originalname, file.buffer);
    } catch (error) {
      if (error instanceof SheetReadError) {
        throw new BadRequestException(error.message);
      }
      throw error;
    }
    let mapping;
    try {
      mapping = mapColumns(sheet.headers, target.columns);
    } catch (error) {
      if (error instanceof ImportColumnError) {
        throw new BadRequestException(error.message);
      }
      throw error;
    }
    const evaluated = await evaluateRows({
      target,
      user,
      options,
      mapping,
      rows: sheetRows(sheet),
    });
    const counts = tally(evaluated);
    const errors: ImportRowError[] = [];
    let truncated = false;
    for (const item of evaluated) {
      if (collectErrors(errors, item.errors, IMPORT_ERRORS_MAX)) {
        truncated = true;
      }
    }

    const jobId = randomUUID();
    const ext = sheet.format === 'XLSX' ? 'xlsx' : 'csv';
    const storageKey = `imports/${user.companyId}/${jobId}.${ext}`;
    let reserved: string | null = null;
    try {
      try {
        await this.cleanup.expect(
          storageKey,
          new Date(Date.now() + IMPORT_PREVIEW_CLEANUP_HOURS * HOUR_MS),
        );
        reserved = storageKey;
        await this.storage.save(
          storageKey,
          file.buffer,
          contentTypeOf(sheet.format),
        );
      } catch (error) {
        this.logger.error(
          `[imports:preview] storage write failed: ${describeStorageError(error)}`,
        );
        throw new InternalServerErrorException(MSG_NOT_SAVED);
      }
      const row = await this.prisma.$transaction(async (tx) => {
        const job = await tx.importJob.create({
          data: {
            id: jobId,
            companyId: user.companyId,
            createdById: user.id,
            entity,
            format: sheet.format,
            status: ImportStatus.PREVIEWED,
            fileName: cleanFileName(file.originalname, ext),
            byteSize: file.buffer.length,
            storageKey,
            columns: mapping,
            options: options,
            delimiter: sheet.delimiter,
            totalRows: evaluated.length,
            readyRows: counts.ready,
            duplicateRows: counts.duplicate,
            errorRows: counts.error,
            errors: errors,
            errorsTruncated: truncated,
            expiresAt: new Date(
              Date.now() + IMPORT_PREVIEW_TTL_HOURS * HOUR_MS,
            ),
          },
          include: JOB_INCLUDE,
        });
        if (!(await this.cleanup.settleWithin(tx, storageKey))) {
          // The clean-up job took the row during a very slow upload.
          throw new InternalServerErrorException(MSG_NOT_SAVED);
        }
        return job;
      }, DEFAULT_TX_OPTIONS);
      this.logger.log(
        `[imports:preview] actor=${user.id} job=${row.id} entity=${entity} rows=${row.totalRows} ready=${row.readyRows}`,
      );
      return await this.toView(user, row);
    } catch (error) {
      if (reserved !== null) {
        await settleFailedUpload(
          this.cleanup,
          reserved,
          async () =>
            (await this.prisma.importJob.findFirst({
              where: { id: jobId },
              select: { id: true },
            })) === null
              ? null
              : true,
          (settleError) => {
            this.logger.error(
              `[imports:preview] could not settle the upload: ${describeError(settleError)}`,
            );
          },
        );
      }
      throw error;
    }
  }

  // --- start and cancel (own jobs only) ----------------------------------------

  async start(user: AuthUser, id: string): Promise<ImportJobView> {
    const job = await this.ownJob(user, id);
    const target = this.targetFor(job.entity);
    this.assertCanImport(user, target);
    if (job.status === ImportStatus.CANCELLED) {
      throw new ConflictException(MSG_STOPPED);
    }
    if (job.status === ImportStatus.EXPIRED) {
      throw new ConflictException(MSG_EXPIRED);
    }
    if (job.status !== ImportStatus.PREVIEWED) {
      throw new ConflictException(MSG_STARTED);
    }
    if (job.expiresAt.getTime() <= Date.now()) {
      throw new ConflictException(MSG_EXPIRED);
    }
    if (job.readyRows === 0) throw new ConflictException(MSG_NOTHING);
    const options = readOptions(job.options);
    if (
      optionOwnerProblem(
        options.ownerId,
        user.id,
        hasPermission(user, target.module, 'assign'),
      ) !== null
    ) {
      throw new ForbiddenException(MSG_CANNOT_ASSIGN);
    }
    await this.prisma.$transaction(async (tx) => {
      // The swap is conditional, so a double click starts it once.
      const started = await tx.importJob.updateMany({
        where: {
          id,
          companyId: user.companyId,
          createdById: user.id,
          status: ImportStatus.PREVIEWED,
          expiresAt: { gt: new Date() },
        },
        data: {
          status: ImportStatus.QUEUED,
          startedAt: new Date(),
          errors: [],
          errorsTruncated: false,
          leaseUntil: null,
        },
      });
      if (started.count === 0) throw new ConflictException(MSG_STARTED);
      await this.audit.record(tx, user, [
        {
          action: 'importjob.started',
          entityId: id,
          after: {
            entity: job.entity,
            totalRows: job.totalRows,
            readyRows: job.readyRows,
            duplicates: options.duplicates,
          },
        },
      ]);
    }, DEFAULT_TX_OPTIONS);
    this.logger.log(`[imports:start] actor=${user.id} job=${id}`);
    return this.get(user, id);
  }

  async cancel(user: AuthUser, id: string): Promise<ImportJobView> {
    await this.ownJob(user, id);
    await this.prisma.$transaction(async (tx) => {
      // Waits for a batch in progress to commit; the runner then sees it.
      const [locked] = await tx.$queryRaw<
        {
          status: ImportStatus;
          storageKey: string | null;
          processedRows: number;
          insertedCount: number;
        }[]
      >`
        SELECT "status", "storageKey", "processedRows", "insertedCount"
        FROM "ImportJob"
        WHERE "id" = ${id}::uuid AND "companyId" = ${user.companyId}::uuid
          AND "createdById" = ${user.id}::uuid
        FOR UPDATE`;
      if (locked === undefined) throw new NotFoundException(MSG_NOT_FOUND);
      if (!OPEN.includes(locked.status)) {
        throw new ConflictException(MSG_FINISHED);
      }
      await tx.importJob.update({
        where: { id },
        data: {
          status: ImportStatus.CANCELLED,
          finishedAt: new Date(),
          storageKey: null,
          leaseUntil: null,
        },
      });
      if (locked.storageKey !== null) {
        await this.cleanup.dueNowWithin(tx, locked.storageKey);
      }
      await this.audit.record(tx, user, [
        {
          action: 'importjob.cancelled',
          entityId: id,
          after: {
            processedRows: Number(locked.processedRows),
            insertedCount: Number(locked.insertedCount),
          },
        },
      ]);
    }, DEFAULT_TX_OPTIONS);
    this.logger.log(`[imports:cancel] actor=${user.id} job=${id}`);
    return this.get(user, id);
  }

  // --- reading -----------------------------------------------------------------

  async get(user: AuthUser, id: string): Promise<ImportJobView> {
    const row = await this.prisma.importJob.findFirst({
      where: { id, ...this.visibleWhere(user) },
      include: JOB_INCLUDE,
    });
    if (row === null) throw new NotFoundException(MSG_NOT_FOUND);
    return this.toView(user, row);
  }

  async list(
    user: AuthUser,
    query: ListImportsDto,
  ): Promise<Paginated<ImportJobListItem>> {
    const where: Prisma.ImportJobWhereInput = {
      AND: [
        this.visibleWhere(user),
        ...(query.entities === undefined
          ? []
          : [{ entity: { in: query.entities } }]),
        ...(query.statuses === undefined
          ? []
          : [{ status: { in: query.statuses } }]),
        ...(query.createdByIds === undefined
          ? []
          : [{ createdById: { in: query.createdByIds } }]),
      ],
    };
    try {
      const [total, rows] = await Promise.all([
        this.prisma.importJob.count({ where }),
        this.prisma.importJob.findMany({
          where,
          orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
          skip: (query.page - 1) * query.limit,
          take: query.limit,
          include: JOB_INCLUDE,
        }),
      ]);
      return {
        items: rows.map((row) => this.toListItem(row)),
        total,
        page: query.page,
        limit: query.limit,
      };
    } catch (error) {
      this.logger.error(`[imports:list] ${describeError(error)}`);
      throw new InternalServerErrorException(MSG_LOAD_FAILED);
    }
  }

  /** The empty file people fill in. Needs the module's Import right (the route). */
  template(entity: ImportEntity, format: ExportFormat): Promise<ExportFile> {
    const target = this.targetFor(entity);
    return buildImportTemplate(
      entity.toLowerCase(),
      target.title,
      target.columns,
      format,
    );
  }

  // --- helpers -----------------------------------------------------------------

  private targetFor(entity: ImportEntity): ImportTarget {
    const target = this.registry.get(entity);
    if (target === undefined) throw new NotFoundException(MSG_NOT_FOUND);
    return target;
  }

  private assertCanImport(user: AuthUser, target: ImportTarget): void {
    if (
      !hasPermission(user, target.module, 'import') ||
      !hasPermission(user, target.module, 'create')
    ) {
      throw new ForbiddenException(FORBIDDEN_MESSAGE);
    }
  }

  /** The reader's own jobs, plus others' within the Imports scope. */
  private visibleWhere(user: AuthUser): Prisma.ImportJobWhereInput {
    const base: Prisma.ImportJobWhereInput = { companyId: user.companyId };
    if (!hasPermission(user, PermissionModule.IMPORTS, 'view')) {
      return { ...base, createdById: user.id };
    }
    const scope = ownerScope(user, PermissionModule.IMPORTS, 'createdById');
    if (Object.keys(scope).length === 0) return base;
    return { ...base, OR: [{ createdById: user.id }, scope] };
  }

  private async ownJob(user: AuthUser, id: string): Promise<JobRow> {
    const row = await this.prisma.importJob.findFirst({
      where: { id, companyId: user.companyId, createdById: user.id },
      include: JOB_INCLUDE,
    });
    if (row === null) throw new NotFoundException(MSG_NOT_FOUND);
    return row;
  }

  private toListItem(row: JobRow): ImportJobListItem {
    return {
      id: row.id,
      entity: row.entity,
      format: row.format,
      status: row.status,
      fileName: row.fileName,
      createdBy: {
        id: row.createdBy.id,
        name: row.createdBy.name,
        active: row.createdBy.isActive,
      },
      createdAt: row.createdAt.toISOString(),
      startedAt: row.startedAt?.toISOString() ?? null,
      finishedAt: row.finishedAt?.toISOString() ?? null,
      totalRows: row.totalRows,
      insertedCount: row.insertedCount,
      skippedCount: row.skippedCount,
      failedCount: row.failedCount,
    };
  }

  private async toView(user: AuthUser, row: JobRow): Promise<ImportJobView> {
    const target = this.registry.get(row.entity);
    const options = readOptions(row.options);
    const [sourceNames, ownerNames] = await Promise.all([
      options.defaultSourceId === undefined
        ? Promise.resolve(new Map<string, string>())
        : this.sources.namesByIds(user, [options.defaultSourceId]),
      options.ownerId === undefined || target === undefined
        ? Promise.resolve(new Map<string, string>())
        : this.users.namesByIds(user, target.module, [options.ownerId]),
    ]);
    const own = row.createdById === user.id;
    const mayRun =
      target !== undefined &&
      hasPermission(user, target.module, 'import') &&
      hasPermission(user, target.module, 'create');
    return {
      ...this.toListItem(row),
      readyRows: row.readyRows,
      duplicateRows: row.duplicateRows,
      errorRows: row.errorRows,
      processedRows: row.processedRows,
      columns: readColumns(row.columns).map((column) => ({
        header: column.header,
        field: column.field,
        label:
          target === undefined ? null : labelOf(column.field, target.columns),
      })),
      options: {
        defaultSource:
          options.defaultSourceId === undefined
            ? null
            : {
                id: options.defaultSourceId,
                name:
                  sourceNames.get(options.defaultSourceId) ?? 'Unknown source',
              },
        owner:
          options.ownerId === undefined
            ? null
            : {
                id: options.ownerId,
                name: ownerNames.get(options.ownerId) ?? 'Unknown person',
              },
        duplicates: options.duplicates,
      },
      errors: readErrors(row.errors),
      errorsTruncated: row.errorsTruncated,
      failure: row.failure,
      expiresAt: row.expiresAt.toISOString(),
      actions: {
        start:
          own &&
          mayRun &&
          row.status === ImportStatus.PREVIEWED &&
          row.expiresAt.getTime() > Date.now() &&
          row.readyRows > 0,
        cancel: own && OPEN.includes(row.status),
      },
    };
  }
}

function tally(rows: readonly EvaluatedRow[]): {
  ready: number;
  duplicate: number;
  error: number;
} {
  const out = { ready: 0, duplicate: 0, error: 0 };
  for (const row of rows) {
    switch (row.kind) {
      case 'READY':
        out.ready += 1;
        break;
      case 'DUPLICATE':
        out.duplicate += 1;
        break;
      case 'ERROR':
        out.error += 1;
        break;
      default: {
        const unreachable: never = row;
        return unreachable;
      }
    }
  }
  return out;
}
