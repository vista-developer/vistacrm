import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { PdfModule } from '../pdf/pdf.module';
import { StorageModule } from '../storage/storage.module';
import { BrandImagesController } from './brand-images.controller';
import { BrandingService } from './branding.service';

/** Imports neither settings nor quotations; they import this. */
@Module({
  imports: [AuditModule, PdfModule, StorageModule],
  controllers: [BrandImagesController],
  providers: [BrandingService],
  exports: [BrandingService],
})
export class BrandingModule {}
