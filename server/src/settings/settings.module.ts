import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { FollowUpSettingsController } from './follow-up-settings.controller';
import { SettingsController } from './settings.controller';
import { SettingsService } from './settings.service';

@Module({
  imports: [AuditModule],
  controllers: [SettingsController, FollowUpSettingsController],
  providers: [SettingsService],
  exports: [SettingsService],
})
export class SettingsModule {}
