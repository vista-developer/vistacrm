import { Module } from '@nestjs/common';
import { BillingModule } from '../billing/billing.module';
import { ClientServicesModule } from '../client-services/client-services.module';
import { ClientsModule } from '../clients/clients.module';
import { DealsModule } from '../deals/deals.module';
import { FollowUpsModule } from '../follow-ups/follow-ups.module';
import { LeadsModule } from '../leads/leads.module';
import { ProformasModule } from '../proformas/proformas.module';
import { QuotationsModule } from '../quotations/quotations.module';
import { SettingsModule } from '../settings/settings.module';
import { DashboardController } from './dashboard.controller';
import { DashboardService } from './dashboard.service';

/**
 * Composes the read methods of the modules that own the data (plan 26). No
 * module imports this one and it has no database access of its own.
 */
@Module({
  imports: [
    BillingModule,
    ClientServicesModule,
    ClientsModule,
    DealsModule,
    FollowUpsModule,
    LeadsModule,
    ProformasModule,
    QuotationsModule,
    SettingsModule,
  ],
  controllers: [DashboardController],
  providers: [DashboardService],
})
export class DashboardModule {}
