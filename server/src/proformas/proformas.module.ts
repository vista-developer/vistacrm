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
import { OnlinePaymentsModule } from '../online-payments/online-payments.module';
import { PdfModule } from '../pdf/pdf.module';
import { QuotationTemplatesModule } from '../quotation-templates/quotation-templates.module';
import { QuotationsModule } from '../quotations/quotations.module';
import { SalesDocumentsModule } from '../sales-documents/sales-documents.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { UsersModule } from '../users/users.module';
import { CLIENT_URL } from '../auth/auth.tokens';
import { validateEnv } from '../common/config/env';
import { PublicThrottlerGuard } from '../common/guards/public-throttler.guard';
import { LINK_SECRET } from '../sales-documents/online.tokens';
import { publicHeaders } from '../sales-documents/public-headers.middleware';
import { SettingsModule } from '../settings/settings.module';
import { StorageModule } from '../storage/storage.module';
import { AutoPeriodProformaService } from './auto-period-proforma.service';
import { AutoProformaService } from './auto-proforma.service';
import { PeriodDocumentHandlerService } from './period-document.handler';
import { FirstProformaHandlerService } from './first-proforma.handler';
import { ProformaLinksService } from './online/proforma-links.service';
import { ProformaPaymentSubject } from './online/proforma-payment.subject';
import { PublicProformaController } from './online/public-proforma.controller';
import { PublicProformaService } from './online/public-proforma.service';
import { ProformaMakerService } from './proforma-maker.service';
import { ProformaDocumentService } from './proforma-document.service';
import { ProformaSendService } from './proforma-send.service';
import { ProformaViewService } from './proforma-view.service';
import { ProformasController } from './proformas.controller';
import { ProformasService } from './proformas.service';

/**
 * Proformas (plan 20). Deals, contacts, catalog and activities are
 * used through their exported services; the accepted quotation is read only
 * through `QuotationSourceService`. Quotations never import this module.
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
    QuotationsModule,
    SalesDocumentsModule,
    SettingsModule,
    StorageModule,
    UsersModule,
    NotificationsModule,
  ],
  controllers: [ProformasController, PublicProformaController],
  providers: [
    ProformasService,
    ProformaSendService,
    ProformaViewService,
    ProformaDocumentService,
    ProformaMakerService,
    ProformaLinksService,
    ProformaPaymentSubject,
    PublicProformaService,
    AutoProformaService,
    AutoPeriodProformaService,
    PeriodDocumentHandlerService,
    FirstProformaHandlerService,
    PublicThrottlerGuard,
    {
      provide: CLIENT_URL,
      useFactory: () => validateEnv(process.env).clientUrl,
    },
    {
      provide: LINK_SECRET,
      useFactory: () => validateEnv(process.env).linkSecret,
    },
  ],
  exports: [ProformasService],
})
export class ProformasModule implements NestModule {
  /** Every public answer, errors included, carries the private-page headers. */
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(publicHeaders).forRoutes(PublicProformaController);
  }
}
