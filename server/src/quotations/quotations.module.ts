import {
  Module,
  type MiddlewareConsumer,
  type NestModule,
} from '@nestjs/common';
import { ActivitiesModule } from '../activities/activities.module';
import { AuditModule } from '../audit/audit.module';
import { BrandingModule } from '../branding/branding.module';
import { CatalogModule } from '../catalog/catalog.module';
import { ContactsModule } from '../contacts/contacts.module';
import { DealsModule } from '../deals/deals.module';
import { MailModule } from '../mail/mail.module';
import { PdfModule } from '../pdf/pdf.module';
import { QuotationTemplatesModule } from '../quotation-templates/quotation-templates.module';
import { RemindersModule } from '../reminders/reminders.module';
import { SalesDocumentsModule } from '../sales-documents/sales-documents.module';
import { SettingsModule } from '../settings/settings.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { OnlinePaymentsModule } from '../online-payments/online-payments.module';
import { StorageModule } from '../storage/storage.module';
import { UsersModule } from '../users/users.module';
import { CLIENT_URL } from '../auth/auth.tokens';
import { validateEnv } from '../common/config/env';
import { PublicThrottlerGuard } from '../common/guards/public-throttler.guard';
import { LINK_SECRET } from '../sales-documents/online.tokens';
import { publicHeaders } from '../sales-documents/public-headers.middleware';
import { PublicQuotationController } from './online/public-quotation.controller';
import { PublicQuotationService } from './online/public-quotation.service';
import { QuotationPaymentSubject } from './online/quotation-payment.subject';
import { QuotationLinksService } from './online/quotation-links.service';
import { SignedCopyService } from './online/signed-copy.service';
import { QuotationExpiryService } from './quotation-expiry.service';
import {
  QuotationExpiryResolver,
  QuotationNoResponseResolver,
} from './quotation-reminders.resolver';
import { QuotationSourceService } from './quotation-source.service';
import { QuotationsController } from './quotations.controller';
import { QuotationsService } from './quotations.service';

/**
 * Quotations (plan 19). Deals, contacts, catalog and activities are used
 * through their exported services; nothing here reads their tables. Only
 * `AppModule` and `ProformasModule` import this module, and the proformas
 * module uses one read-only export, `QuotationSourceService` (plan 20, 5.1).
 * The reminder engine and the catalog reach quotations through their
 * registries. Quotations never import proformas.
 */
@Module({
  imports: [
    ActivitiesModule,
    AuditModule,
    BrandingModule,
    CatalogModule,
    ContactsModule,
    DealsModule,
    MailModule,
    OnlinePaymentsModule,
    PdfModule,
    QuotationTemplatesModule,
    RemindersModule,
    SalesDocumentsModule,
    SettingsModule,
    StorageModule,
    UsersModule,
    NotificationsModule,
  ],
  exports: [QuotationSourceService, QuotationsService],
  controllers: [QuotationsController, PublicQuotationController],
  providers: [
    QuotationsService,
    QuotationSourceService,
    QuotationLinksService,
    PublicQuotationService,
    SignedCopyService,
    QuotationPaymentSubject,
    PublicThrottlerGuard,
    {
      provide: CLIENT_URL,
      useFactory: () => validateEnv(process.env).clientUrl,
    },
    {
      provide: LINK_SECRET,
      useFactory: () => validateEnv(process.env).linkSecret,
    },
    QuotationExpiryService,
    QuotationExpiryResolver,
    QuotationNoResponseResolver,
  ],
})
export class QuotationsModule implements NestModule {
  /** Every public answer, errors included, carries the private-page headers. */
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(publicHeaders).forRoutes(PublicQuotationController);
  }
}
