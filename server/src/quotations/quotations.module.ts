import { Module } from '@nestjs/common';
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
import { StorageModule } from '../storage/storage.module';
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
    PdfModule,
    QuotationTemplatesModule,
    RemindersModule,
    SettingsModule,
    StorageModule,
  ],
  controllers: [QuotationsController],
  providers: [
    QuotationsService,
    QuotationExpiryService,
    QuotationExpiryResolver,
    QuotationNoResponseResolver,
  ],
})
export class QuotationsModule {}
