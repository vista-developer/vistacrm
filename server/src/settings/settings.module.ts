import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { PdfModule } from '../pdf/pdf.module';
import { StorageModule } from '../storage/storage.module';
import { CompanySettingsController } from './company-settings.controller';
import { FollowUpSettingsController } from './follow-up-settings.controller';
import { SettingsController } from './settings.controller';
import { SettingsService } from './settings.service';

/** Imports Storage and Pdf for the company logo; neither imports Settings. */
@Module({
  imports: [AuditModule, StorageModule, PdfModule],
  controllers: [
    SettingsController,
    FollowUpSettingsController,
    CompanySettingsController,
  ],
  providers: [SettingsService],
  exports: [SettingsService],
})
export class SettingsModule {}
