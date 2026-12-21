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
import { SettingsModule } from '../settings/settings.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { OnlinePaymentsModule } from '../online-payments/online-payments.module';
import { StorageModule } from '../storage/storage.module';
import { UsersModule } from '../users/users.module';
import { CLIENT_URL } from '../auth/auth.tokens';
import { validateEnv } from '../common/config/env';
import { PublicThrottlerGuard } from '../common/guards/public-throttler.guard';
import { LINK_SECRET } from './online/online.tokens';
import { publicHeaders } from './online/public-headers.middleware';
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
import { QuotationsController } from './quotations.controller';
import { QuotationsService } from './quotations.service';

/**
 * Quotations (plan 19). Deals, contacts, catalog and activities are used
 * through their exported services; nothing here reads their tables. Nothing
 * imports this module except `AppModule`: the reminder engine and the catalog
 * reach it through their registries.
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
    SettingsModule,
    StorageModule,
    UsersModule,
    NotificationsModule,
  ],
  controllers: [QuotationsController, PublicQuotationController],
  providers: [
    QuotationsService,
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
