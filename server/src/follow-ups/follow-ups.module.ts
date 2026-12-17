import { Module } from '@nestjs/common';
import { AccountsModule } from '../accounts/accounts.module';
import { ActivitiesModule } from '../activities/activities.module';
import { AuditModule } from '../audit/audit.module';
import { ContactsModule } from '../contacts/contacts.module';
import { DealsModule } from '../deals/deals.module';
import { FollowUpPlanModule } from '../follow-up-plan/follow-up-plan.module';
import { LeadsModule } from '../leads/leads.module';
import { SettingsModule } from '../settings/settings.module';
import { UsersModule } from '../users/users.module';
import { FollowUpsController } from './follow-ups.controller';
import { FollowUpsService } from './follow-ups.service';

/**
 * Conversion and ownership import this one. It imports the four record
 * modules, Activities, Users, Settings and the plan module; none of them
 * imports it, so there is no cycle.
 */
@Module({
  imports: [
    LeadsModule,
    AccountsModule,
    ContactsModule,
    DealsModule,
    ActivitiesModule,
    UsersModule,
    SettingsModule,
    AuditModule,
    FollowUpPlanModule,
  ],
  controllers: [FollowUpsController],
  providers: [FollowUpsService],
  exports: [FollowUpsService],
})
export class FollowUpsModule {}
