import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  Injectable,
  InternalServerErrorException,
  Logger,
} from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import type { ExportListName } from '../audit/audit.types';
import { CatalogService } from '../catalog/catalog.service';
import { FORBIDDEN_MESSAGE } from '../common/guards/permission.guard';
import { EXPORT_MAX_ROWS } from '../common/constants';
import { fieldError } from '../common/errors/field-error';
import { describeSafeError } from '../common/errors/describe-error';
import { buildAboutLines, dayInWords } from '../common/export/export-about';
import type { ExportCount, ExportFile } from '../common/export/export-columns';
import { buildExportFile } from '../common/export/export-file';
import {
  assertCanExport,
  capMessage,
  MSG_EXPORT_COUNT_FAILED,
  MSG_EXPORT_FAILED,
  setFilterKeys,
} from '../common/export/export-runner';
import { compact, namesLine } from '../common/export/filter-words';
import type { AuthUser } from '../common/types/auth-user';
import { PermissionModule } from '../generated/prisma/client';
import { LeadSourcesService } from '../lead-sources/lead-sources.service';
import { UsersService } from '../users/users.service';
import type {
  ExportMoneyReportDto,
  ExportSalesReportDto,
  ExportServiceWorkReportDto,
} from './dto/export-report.dto';
import {
  bindTable,
  MONEY_TABLES,
  SALES_TABLES,
  SERVICE_WORK_TABLES,
  type BoundTable,
  type ReportTab,
  type ReportTableSet,
} from './report-export.columns';
import { ReportsService } from './reports.service';

const REPORTS = PermissionModule.REPORTS;
const MSG_NO_COLUMN = 'This column does not exist';

const TAB_WORDS: Readonly<Record<ReportTab, string>> = {
  sales: 'Sales',
  money: 'Money',
  'service-work': 'Service work',
};

const TAB_LISTS: Readonly<Record<ReportTab, ExportListName>> = {
  sales: 'REPORT_SALES',
  money: 'REPORT_MONEY',
  'service-work': 'REPORT_SERVICE_WORK',
};

type Common = {
  from: string;
  to: string;
  table: string;
  format?: 'csv' | 'xlsx';
  columns?: string[];
};

/**
 * Report table exports (plan 27, B2.2). The figures come from the same
 * `ReportsService` methods the screen calls, so an export can never show a
 * number the screen would not. No database access of its own.
 */
@Injectable()
export class ReportExportService {
  private readonly logger = new Logger(ReportExportService.name);

  constructor(
    private readonly reports: ReportsService,
    private readonly audit: AuditService,
    private readonly users: UsersService,
    private readonly sources: LeadSourcesService,
    private readonly catalog: CatalogService,
  ) {}

  countSales(
    user: AuthUser,
    query: ExportSalesReportDto,
  ): Promise<ExportCount> {
    return this.count(user, 'sales', query, () => this.loadSales(user, query));
  }

  exportSales(
    user: AuthUser,
    query: ExportSalesReportDto,
  ): Promise<ExportFile> {
    return this.file(
      user,
      'sales',
      query,
      () => this.loadSales(user, query),
      async () => [
        ...compact([
          await namesLine('People', query.ownerIds, (ids) =>
            this.users.namesByIds(user, REPORTS, ids),
          ),
          await namesLine('Lead sources', query.sourceIds, (ids) =>
            this.sources.namesByIds(user, ids),
          ),
        ]),
      ],
    );
  }

  countMoney(
    user: AuthUser,
    query: ExportMoneyReportDto,
  ): Promise<ExportCount> {
    return this.count(user, 'money', query, () => this.loadMoney(user, query));
  }

  exportMoney(
    user: AuthUser,
    query: ExportMoneyReportDto,
  ): Promise<ExportFile> {
    return this.file(
      user,
      'money',
      query,
      () => this.loadMoney(user, query),
      async () =>
        compact([
          await namesLine('People', query.ownerIds, (ids) =>
            this.users.namesByIds(user, REPORTS, ids),
          ),
        ]),
    );
  }

  countServiceWork(
    user: AuthUser,
    query: ExportServiceWorkReportDto,
  ): Promise<ExportCount> {
    return this.count(user, 'service-work', query, () =>
      this.loadServiceWork(user, query),
    );
  }

  exportServiceWork(
    user: AuthUser,
    query: ExportServiceWorkReportDto,
  ): Promise<ExportFile> {
    return this.file(
      user,
      'service-work',
      query,
      () => this.loadServiceWork(user, query),
      async () =>
        compact([
          await namesLine('People', query.assigneeIds, (ids) =>
            this.users.namesByIds(user, REPORTS, ids),
          ),
          await namesLine('Services', query.serviceIds, (ids) =>
            this.catalog.namesByIds(user, ids),
          ),
        ]),
    );
  }

  private async loadSales(
    user: AuthUser,
    query: ExportSalesReportDto,
  ): Promise<BoundTable | null> {
    const report = await this.reports.sales(user, query);
    return this.pick(SALES_TABLES, report, query);
  }

  private async loadMoney(
    user: AuthUser,
    query: ExportMoneyReportDto,
  ): Promise<BoundTable | null> {
    const report = await this.reports.money(user, query);
    return this.pick(MONEY_TABLES, report, query);
  }

  private async loadServiceWork(
    user: AuthUser,
    query: ExportServiceWorkReportDto,
  ): Promise<BoundTable | null> {
    const report = await this.reports.serviceWork(user, query);
    return this.pick(SERVICE_WORK_TABLES, report, query);
  }

  private pick<Report>(
    set: ReportTableSet<Report>,
    report: Report,
    query: Common,
  ): BoundTable | null {
    const table = set[query.table];
    return table === undefined ? null : bindTable(table, report);
  }

  /** The table, or 403 when this reader may not see that part of the report. */
  private async table(
    load: () => Promise<BoundTable | null>,
    query: Common,
  ): Promise<BoundTable> {
    const bound = await load();
    if (bound === null) throw new ForbiddenException(FORBIDDEN_MESSAGE);
    for (const key of query.columns ?? []) {
      if (!bound.keys.includes(key)) throw fieldError('columns', MSG_NO_COLUMN);
    }
    return bound;
  }

  private async count(
    user: AuthUser,
    tab: ReportTab,
    query: Common,
    load: () => Promise<BoundTable | null>,
  ): Promise<ExportCount> {
    try {
      assertCanExport(user, REPORTS);
      const bound = await this.table(load, query);
      const rows = bound.values(undefined, {
        timeZone: user.company.timezone,
      }).length;
      this.logger.log(
        `[reports:export-count] actor=${user.id} tab=${tab} rows=${rows}`,
      );
      return { rows, max: EXPORT_MAX_ROWS, columns: bound.info };
    } catch (error) {
      if (error instanceof HttpException && error.getStatus() < 500)
        throw error;
      this.logger.error(`[reports:export-count] ${describeSafeError(error)}`);
      throw new InternalServerErrorException(MSG_EXPORT_COUNT_FAILED);
    }
  }

  private async file(
    user: AuthUser,
    tab: ReportTab,
    query: Common,
    load: () => Promise<BoundTable | null>,
    describe: () => Promise<string[]>,
  ): Promise<ExportFile> {
    try {
      assertCanExport(user, REPORTS);
      const bound = await this.table(load, query);
      const timeZone = user.company.timezone;
      const columns = bound.resolve(query.columns);
      const keys = columns.map((column) => column.key);
      const rows = bound.values(keys, { timeZone });
      if (rows.length > EXPORT_MAX_ROWS) {
        throw new BadRequestException(capMessage(rows.length));
      }
      const format = query.format ?? 'csv';
      const now = new Date();
      const about =
        format === 'xlsx'
          ? buildAboutLines({
              listTitle: `Reports \u2192 ${TAB_WORDS[tab]} \u2192 ${bound.title}`,
              rows: rows.length,
              selection: null,
              filters: [
                `Period: ${dayInWords(query.from)} to ${dayInWords(query.to)}`,
                ...(await describe()),
              ],
              search: null,
              sortedBy: null,
              user,
              now,
            })
          : [];
      const file = await buildExportFile({
        format,
        stem: `report-${tab}-${query.table}-${query.from}-${query.to}`,
        selected: false,
        sheetName: bound.title,
        columns,
        rows,
        about,
        timeZone,
        companyDate: null,
      });
      await this.audit.recordExport(user, {
        list: TAB_LISTS[tab],
        format: format === 'xlsx' ? 'XLSX' : 'CSV',
        rows: file.rows,
        columns: keys,
        filters: setFilterKeys(query),
        selection: null,
        table: query.table,
      });
      this.logger.log(
        `[reports:export] actor=${user.id} tab=${tab} rows=${file.rows}`,
      );
      return file;
    } catch (error) {
      if (error instanceof HttpException && error.getStatus() < 500)
        throw error;
      this.logger.error(`[reports:export] ${describeSafeError(error)}`);
      throw new InternalServerErrorException(MSG_EXPORT_FAILED);
    }
  }
}
