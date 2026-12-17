import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { SettingsModule } from '../settings/settings.module';
import { FollowUpPlanService } from './follow-up-plan.service';

/** Imports Settings and Audit only, so Leads can import it without a cycle. */
@Module({
  imports: [SettingsModule, AuditModule],
  providers: [FollowUpPlanService],
  exports: [FollowUpPlanService],
})
export class FollowUpPlanModule {}
