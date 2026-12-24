import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { BillingModule } from '../billing/billing.module';
import { CatalogModule } from '../catalog/catalog.module';
import { ClientServicesModule } from '../client-services/client-services.module';
import { DealsModule } from '../deals/deals.module';
import { LeadSourcesModule } from '../lead-sources/lead-sources.module';
import { LeadsModule } from '../leads/leads.module';
import { SettingsModule } from '../settings/settings.module';
import { UsersModule } from '../users/users.module';
import { ReportExportService } from './report-export.service';
import { ReportsController } from './reports.controller';
import { ReportsService } from './reports.service';

/**
 * Composes the read methods of the modules that own the data (plan 26 B). No
 * module imports this one and it has no database access of its own.
 */
@Module({
  imports: [
    AuditModule,
    CatalogModule,
    LeadSourcesModule,
    UsersModule,
    BillingModule,
    ClientServicesModule,
    DealsModule,
    LeadsModule,
    SettingsModule,
  ],
  controllers: [ReportsController],
  providers: [ReportsService, ReportExportService],
})
export class ReportsModule {}
