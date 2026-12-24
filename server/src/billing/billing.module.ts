import { Module } from '@nestjs/common';
import { AccountsModule } from '../accounts/accounts.module';
import { ActivitiesModule } from '../activities/activities.module';
import { AuditModule } from '../audit/audit.module';
import { CatalogModule } from '../catalog/catalog.module';
import { ClientServicesModule } from '../client-services/client-services.module';
import { ContactsModule } from '../contacts/contacts.module';
import { DealsModule } from '../deals/deals.module';
import { IntegrationsModule } from '../integrations/integrations.module';
import { MailModule } from '../mail/mail.module';
import { OnlinePaymentsModule } from '../online-payments/online-payments.module';
import { ProformasModule } from '../proformas/proformas.module';
import { QuotationsModule } from '../quotations/quotations.module';
import { RemindersModule } from '../reminders/reminders.module';
import { SalesDocumentsModule } from '../sales-documents/sales-documents.module';
import { SettingsModule } from '../settings/settings.module';
import { StorageModule } from '../storage/storage.module';
import { UsersModule } from '../users/users.module';
import { ActivationService } from './activation.service';
import { BillingExportNames } from './billing-export-names.service';
import { BillingController } from './billing.controller';
import { BillingCyclesService } from './billing-cycles.service';
import { BillingJobService } from './billing-job.service';
import { CycleGeneratorService } from './cycle-generator.service';
import { EngagementGuardsService } from './engagement-guards.service';
import { EngagementsController } from './engagements.controller';
import { EngagementsService } from './engagements.service';
import { PeriodProformaFeedService } from './period-proforma-feed.service';
import { PaymentLedgerService } from './payment-ledger.service';
import {
  PaymentDueResolver,
  PaymentOverdueResolver,
} from './payment-reminders.resolver';
import { PaymentsService } from './payments.service';
import { TaxInvoicesService } from './tax-invoices.service';

/**
 * Client setup, billing periods, payments and tax invoices (plans 21 and 22).
 * Billing imports proformas and online payments; they never import billing,
 * they call the ports (`FirstCycleRegistry`, `BillingMoneyRegistry`) that
 * billing fills in.
 */
@Module({
  imports: [
    AccountsModule,
    ActivitiesModule,
    AuditModule,
    CatalogModule,
    ClientServicesModule,
    ContactsModule,
    DealsModule,
    IntegrationsModule,
    MailModule,
    OnlinePaymentsModule,
    ProformasModule,
    QuotationsModule,
    RemindersModule,
    SalesDocumentsModule,
    SettingsModule,
    StorageModule,
    UsersModule,
  ],
  controllers: [EngagementsController, BillingController],
  providers: [
    ActivationService,
    BillingExportNames,
    BillingCyclesService,
    BillingJobService,
    CycleGeneratorService,
    EngagementGuardsService,
    EngagementsService,
    PaymentDueResolver,
    PaymentLedgerService,
    PaymentOverdueResolver,
    PaymentsService,
    PeriodProformaFeedService,
    TaxInvoicesService,
  ],
  exports: [
    EngagementsService,
    BillingCyclesService,
    PaymentsService,
    TaxInvoicesService,
  ],
})
export class BillingModule {}
