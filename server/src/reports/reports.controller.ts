import { Controller, Get, Query } from '@nestjs/common';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequirePermission } from '../common/decorators/require-permission.decorator';
import type { AuthUser } from '../common/types/auth-user';
import { PermissionModule } from '../generated/prisma/client';
import {
  MoneyReportDto,
  SalesReportDto,
  ServiceWorkReportDto,
} from './dto/report.dto';
import { ReportsService } from './reports.service';
import type {
  MoneyReport,
  SalesReport,
  ServiceWorkReport,
} from './reports.types';

const R = PermissionModule.REPORTS;

/**
 * Routing and validation only (plan 26 B.4.1). The guard checks Reports View;
 * the service then checks the View of the modules each report needs.
 */
@Controller('reports')
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Get('sales')
  @RequirePermission(R, 'view')
  sales(
    @CurrentUser() user: AuthUser,
    @Query() query: SalesReportDto,
  ): Promise<SalesReport> {
    return this.reports.sales(user, query);
  }

  @Get('money')
  @RequirePermission(R, 'view')
  money(
    @CurrentUser() user: AuthUser,
    @Query() query: MoneyReportDto,
  ): Promise<MoneyReport> {
    return this.reports.money(user, query);
  }

  @Get('service-work')
  @RequirePermission(R, 'view')
  serviceWork(
    @CurrentUser() user: AuthUser,
    @Query() query: ServiceWorkReportDto,
  ): Promise<ServiceWorkReport> {
    return this.reports.serviceWork(user, query);
  }
}
