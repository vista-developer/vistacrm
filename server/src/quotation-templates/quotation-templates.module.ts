import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { BrandingModule } from '../branding/branding.module';
import { CatalogModule } from '../catalog/catalog.module';
import { PdfModule } from '../pdf/pdf.module';
import { SettingsModule } from '../settings/settings.module';
import { QuotationTemplatesController } from './quotation-templates.controller';
import { QuotationTemplatesService } from './quotation-templates.service';

/** Imports neither quotations nor deals; quotations import this. */
@Module({
  imports: [
    AuditModule,
    BrandingModule,
    CatalogModule,
    PdfModule,
    SettingsModule,
  ],
  controllers: [QuotationTemplatesController],
  providers: [QuotationTemplatesService],
  exports: [QuotationTemplatesService],
})
export class QuotationTemplatesModule {}
