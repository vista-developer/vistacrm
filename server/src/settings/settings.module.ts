import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { BrandingModule } from '../branding/branding.module';
import { CompanyBankController } from './company-bank.controller';
import { CompanySettingsController } from './company-settings.controller';
import { PublicLegalController } from './public-legal.controller';
import { FollowUpSettingsController } from './follow-up-settings.controller';
import { SettingsController } from './settings.controller';
import { SettingsService } from './settings.service';

/** Imports Branding for the company logo; Branding imports neither Settings nor Quotations. */
@Module({
  imports: [AuditModule, BrandingModule],
  controllers: [
    SettingsController,
    FollowUpSettingsController,
    CompanySettingsController,
    CompanyBankController,
    PublicLegalController,
  ],
  providers: [SettingsService],
  exports: [SettingsService],
})
export class SettingsModule {}
