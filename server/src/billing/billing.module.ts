import { Module } from '@nestjs/common';
import { AccountsModule } from '../accounts/accounts.module';
import { AuditModule } from '../audit/audit.module';
import { CatalogModule } from '../catalog/catalog.module';
import { ClientServicesModule } from '../client-services/client-services.module';
import { ContactsModule } from '../contacts/contacts.module';
import { DealsModule } from '../deals/deals.module';
import { OnlinePaymentsModule } from '../online-payments/online-payments.module';
import { ProformasModule } from '../proformas/proformas.module';
import { QuotationsModule } from '../quotations/quotations.module';
import { SalesDocumentsModule } from '../sales-documents/sales-documents.module';
import { SettingsModule } from '../settings/settings.module';
import { UsersModule } from '../users/users.module';
import { EngagementGuardsService } from './engagement-guards.service';
import { EngagementsController } from './engagements.controller';
import { EngagementsService } from './engagements.service';

/**
 * Client setup: engagements, their first period and services (plan 21).
 * Billing imports proformas; proformas never import billing, they call the
 * `FirstCycleRegistry` port that billing fills in.
 */
@Module({
  imports: [
    AccountsModule,
    AuditModule,
    CatalogModule,
    ClientServicesModule,
    ContactsModule,
    DealsModule,
    OnlinePaymentsModule,
    ProformasModule,
    QuotationsModule,
    SalesDocumentsModule,
    SettingsModule,
    UsersModule,
  ],
  controllers: [EngagementsController],
  providers: [EngagementsService, EngagementGuardsService],
  exports: [EngagementsService],
})
export class BillingModule {}
