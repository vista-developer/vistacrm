import { Controller, Get, Query, Res, StreamableFile } from '@nestjs/common';
import type { Response } from 'express';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequirePermission } from '../common/decorators/require-permission.decorator';
import type { ExportCount } from '../common/export/export-columns';
import { sendExportFile } from '../common/export/export-response';
import type { AuthUser } from '../common/types/auth-user';
import { PermissionModule } from '../generated/prisma/client';
import {
  ExportMoneyReportDto,
  ExportSalesReportDto,
  ExportServiceWorkReportDto,
} from './dto/export-report.dto';
import {
  MoneyReportDto,
  SalesReportDto,
  ServiceWorkReportDto,
} from './dto/report.dto';
import { ReportExportService } from './report-export.service';
import { ReportsService } from './reports.service';
import type {
  MoneyReport,
  SalesReport,
  ServiceWorkReport,
} from './reports.types';

const R = PermissionModule.REPORTS;

/**
 * Routing and validation only (plan 26 B.4.1). The guard checks Reports View;
 * the service then checks the View of the modules each report needs. The
 * export routes need Reports Export (plan 27, B2.2).
 */
@Controller('reports')
export class ReportsController {
  constructor(
    private readonly reports: ReportsService,
    private readonly exports: ReportExportService,
  ) {}

  @Get('sales')
  @RequirePermission(R, 'view')
  sales(
    @CurrentUser() user: AuthUser,
    @Query() query: SalesReportDto,
  ): Promise<SalesReport> {
    return this.reports.sales(user, query);
  }

  @Get('sales/export/count')
  @RequirePermission(R, 'export')
  salesExportCount(
    @CurrentUser() user: AuthUser,
    @Query() query: ExportSalesReportDto,
  ): Promise<ExportCount> {
    return this.exports.countSales(user, query);
  }

  @Get('sales/export')
  @RequirePermission(R, 'export')
  async salesExport(
    @CurrentUser() user: AuthUser,
    @Query() query: ExportSalesReportDto,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile> {
    return sendExportFile(
      await this.exports.exportSales(user, query),
      response,
    );
  }

  @Get('money')
  @RequirePermission(R, 'view')
  money(
    @CurrentUser() user: AuthUser,
    @Query() query: MoneyReportDto,
  ): Promise<MoneyReport> {
    return this.reports.money(user, query);
  }

  @Get('money/export/count')
  @RequirePermission(R, 'export')
  moneyExportCount(
    @CurrentUser() user: AuthUser,
    @Query() query: ExportMoneyReportDto,
  ): Promise<ExportCount> {
    return this.exports.countMoney(user, query);
  }

  @Get('money/export')
  @RequirePermission(R, 'export')
  async moneyExport(
    @CurrentUser() user: AuthUser,
    @Query() query: ExportMoneyReportDto,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile> {
    return sendExportFile(
      await this.exports.exportMoney(user, query),
      response,
    );
  }

  @Get('service-work')
  @RequirePermission(R, 'view')
  serviceWork(
    @CurrentUser() user: AuthUser,
    @Query() query: ServiceWorkReportDto,
  ): Promise<ServiceWorkReport> {
    return this.reports.serviceWork(user, query);
  }

  @Get('service-work/export/count')
  @RequirePermission(R, 'export')
  serviceWorkExportCount(
    @CurrentUser() user: AuthUser,
    @Query() query: ExportServiceWorkReportDto,
  ): Promise<ExportCount> {
    return this.exports.countServiceWork(user, query);
  }

  @Get('service-work/export')
  @RequirePermission(R, 'export')
  async serviceWorkExport(
    @CurrentUser() user: AuthUser,
    @Query() query: ExportServiceWorkReportDto,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile> {
    return sendExportFile(
      await this.exports.exportServiceWork(user, query),
      response,
    );
  }
}
