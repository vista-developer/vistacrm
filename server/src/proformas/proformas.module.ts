import { Module } from '@nestjs/common';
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
import { SettingsModule } from '../settings/settings.module';
import { StorageModule } from '../storage/storage.module';
import { ProformaDocumentService } from './proforma-document.service';
import { ProformaSendService } from './proforma-send.service';
import { ProformaViewService } from './proforma-view.service';
import { ProformasController } from './proformas.controller';
import { ProformasService } from './proformas.service';

/**
 * Proformas (plan 20, Part A). Deals, contacts, catalog and activities are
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
  ],
  controllers: [ProformasController],
  providers: [
    ProformasService,
    ProformaSendService,
    ProformaViewService,
    ProformaDocumentService,
  ],
})
export class ProformasModule {}
