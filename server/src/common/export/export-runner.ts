import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  InternalServerErrorException,
  type Logger,
} from '@nestjs/common';
import type { AuditService } from '../../audit/audit.service';
import type { ExportListName } from '../../audit/audit.types';
import { Prisma, type PermissionModule } from '../../generated/prisma/client';
import type { PrismaService } from '../../prisma/prisma.service';
import { hasPermission } from '../authorization/has-permission';
import { companyDay } from '../company-time';
import {
  EXPORT_MAX_ROWS,
  EXPORT_PAGE_SIZE,
  EXPORT_TX_TIMEOUT_MS,
  type ExportFormat,
} from '../constants';
import { describeSafeError } from '../errors/describe-error';
import { FORBIDDEN_MESSAGE } from '../guards/permission.guard';
import type { AuthUser } from '../types/auth-user';
import { buildAboutLines } from './export-about';
import {
  columnInfo,
  resolveColumns,
  type ExportColumn,
  type ExportCount,
  type ExportFile,
  type ExportValue,
} from './export-columns';
import { buildExportFile } from './export-file';

export const MSG_EXPORT_FAILED = 'The export could not be made. Try again.';
export const MSG_EXPORT_COUNT_FAILED =
  'The rows could not be counted. Try again.';

/** The query keys that are not filters: they never count in the audit row. */
const NOT_FILTERS: readonly string[] = [
  'page',
  'limit',
  'sort',
  'order',
  'format',
  'columns',
  'ids',
  'table',
];

/** The options every Export DTO adds to its list's query. */
export type ExportOptions = {
  format?: ExportFormat;
  columns?: string[];
  ids?: string[];
};

export type ExportSpec<Row> = {
  list: ExportListName;
  /** File name stem, for example `leads`. */
  stem: string;
  /** Data sheet name, for example `Leads`. */
  sheetName: string;
  /** About line, for example `Leads`. */
  listTitle: string;
  registry: readonly ExportColumn<Row>[];
  /** Log prefix, for example `leads`. */
  logName: string;
};

/** Reads the rows of one list in pages, inside one read transaction. */
export type ExportReader<Row> = {
  count: (db: Prisma.TransactionClient) => Promise<number>;
  page: (
    db: Prisma.TransactionClient,
    skip: number,
    take: number,
  ) => Promise<Row[]>;
};

export type ExportDeps = {
  prisma: PrismaService;
  audit: AuditService;
  logger: Logger;
};

/**
 * Both routes need the module's Export right (the guard) and the View right
 * the list itself needs (plan 27, B2.1).
 */
export function assertCanExport(
  user: AuthUser,
  module: PermissionModule,
): void {
  if (
    !hasPermission(user, module, 'export') ||
    !hasPermission(user, module, 'view')
  ) {
    throw new ForbiddenException(FORBIDDEN_MESSAGE);
  }
}

/** Names of the query keys that were set; never their values. */
export function setFilterKeys(
  query: object,
  defaults: Readonly<Record<string, unknown>> = {},
): string[] {
  const keys: string[] = [];
  for (const [key, value] of Object.entries(query)) {
    if (NOT_FILTERS.includes(key)) continue;
    if (value === undefined || value === null || value === false) continue;
    if (value === '') continue;
    if (key in defaults && defaults[key] === value) continue;
    if (Array.isArray(value) && value.length === 0) continue;
    keys.push(key);
  }
  return keys;
}

export function capMessage(total: number): string {
  return `This list has ${total.toLocaleString('en-US')} rows. Narrow the filters to ${EXPORT_MAX_ROWS.toLocaleString('en-US')} or fewer to export.`;
}

/** Answers `/export/count`: no audit row, only the count and the registry. */
export async function countExport<Row>(
  deps: Pick<ExportDeps, 'logger'>,
  user: AuthUser,
  spec: Pick<ExportSpec<Row>, 'logName' | 'registry'>,
  count: () => Promise<number>,
): Promise<ExportCount> {
  try {
    const rows = await count();
    deps.logger.log(
      `[${spec.logName}:export-count] actor=${user.id} rows=${rows}`,
    );
    return {
      rows,
      max: EXPORT_MAX_ROWS,
      columns: columnInfo(spec.registry),
    };
  } catch (error) {
    if (error instanceof HttpException) throw error;
    deps.logger.error(
      `[${spec.logName}:export-count] ${describeSafeError(error)}`,
    );
    throw new InternalServerErrorException(MSG_EXPORT_COUNT_FAILED);
  }
}

export type RunExportInput<Row> = {
  user: AuthUser;
  spec: ExportSpec<Row>;
  query: ExportOptions & object;
  reader: ExportReader<Row>;
  /** Plain-word filter lines for the About sheet; only called for Excel. */
  describeFilters: () => Promise<string[]>;
  search: string | null;
  sortedBy: string | null;
  /** Query keys whose default value does not count as a filter that was set. */
  filterDefaults?: Readonly<Record<string, unknown>>;
};

/**
 * The shared export flow (plan 27, B2.1): count first, refuse over the cap,
 * read the pages in one snapshot, build the file, write the audit row, answer.
 * The audit row is written last on purpose: if it fails, no file leaves.
 */
export async function runExport<Row>(
  deps: ExportDeps,
  input: RunExportInput<Row>,
): Promise<ExportFile> {
  const { user, spec, query } = input;
  const tag = `${spec.logName}:export`;
  try {
    const format: ExportFormat = query.format ?? 'csv';
    const columns = resolveColumns(spec.registry, query.columns);
    const rows = await deps.prisma.$transaction(
      async (db) => {
        const total = await input.reader.count(db);
        if (total > EXPORT_MAX_ROWS) {
          throw new BadRequestException(capMessage(total));
        }
        const out: Row[] = [];
        for (let skip = 0; skip < total; skip += EXPORT_PAGE_SIZE) {
          out.push(...(await input.reader.page(db, skip, EXPORT_PAGE_SIZE)));
        }
        return out;
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
        timeout: EXPORT_TX_TIMEOUT_MS,
      },
    );
    const timeZone = user.company.timezone;
    const ctx = { timeZone };
    const values: ExportValue[][] = rows.map((row) =>
      columns.map((column) => column.value(row, ctx)),
    );
    const now = new Date();
    const selection = query.ids === undefined ? null : query.ids.length;
    const about =
      format === 'xlsx'
        ? buildAboutLines({
            listTitle: spec.listTitle,
            rows: rows.length,
            selection,
            filters: await input.describeFilters(),
            search: input.search,
            sortedBy: input.sortedBy,
            user,
            now,
          })
        : [];
    const file = await buildExportFile({
      format,
      stem: spec.stem,
      selected: selection !== null,
      sheetName: spec.sheetName,
      columns,
      rows: values,
      about,
      timeZone,
      companyDate: companyDay(now, timeZone),
    });
    await deps.audit.recordExport(user, {
      list: spec.list,
      format: format === 'xlsx' ? 'XLSX' : 'CSV',
      rows: file.rows,
      columns: columns.map((column) => column.key),
      filters: setFilterKeys(query, input.filterDefaults),
      selection,
    });
    deps.logger.log(`[${tag}] actor=${user.id} rows=${file.rows}`);
    return file;
  } catch (error) {
    if (error instanceof HttpException) throw error;
    deps.logger.error(`[${tag}] ${describeSafeError(error)}`);
    throw new InternalServerErrorException(MSG_EXPORT_FAILED);
  }
}
