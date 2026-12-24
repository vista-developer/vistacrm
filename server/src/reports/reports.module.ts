import { Module } from '@nestjs/common';
import { BillingModule } from '../billing/billing.module';
import { ClientServicesModule } from '../client-services/client-services.module';
import { DealsModule } from '../deals/deals.module';
import { LeadsModule } from '../leads/leads.module';
import { SettingsModule } from '../settings/settings.module';
import { ReportsController } from './reports.controller';
import { ReportsService } from './reports.service';

/**
 * Composes the read methods of the modules that own the data (plan 26 B). No
 * module imports this one and it has no database access of its own.
 */
@Module({
  imports: [
    BillingModule,
    ClientServicesModule,
    DealsModule,
    LeadsModule,
    SettingsModule,
  ],
  controllers: [ReportsController],
  providers: [ReportsService],
})
export class ReportsModule {}
