import { Module } from '@nestjs/common';
import { AccountsModule } from '../accounts/accounts.module';
import { ActivitiesModule } from '../activities/activities.module';
import { AuditModule } from '../audit/audit.module';
import { ContactsModule } from '../contacts/contacts.module';
import { DealsModule } from '../deals/deals.module';
import { FollowUpPlanModule } from '../follow-up-plan/follow-up-plan.module';
import { LeadsModule } from '../leads/leads.module';
import { RemindersModule } from '../reminders/reminders.module';
import { SettingsModule } from '../settings/settings.module';
import { UsersModule } from '../users/users.module';
import { FollowUpReminderResolver } from './follow-up-reminders.resolver';
import { FollowUpsController } from './follow-ups.controller';
import { FollowUpsService } from './follow-ups.service';

/**
 * Conversion and ownership import this one. It imports the four record
 * modules, Activities, Users, Settings, the plan module and the reminder
 * engine, to which it registers its reminder resolver; none of them imports
 * it, so there is no cycle.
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
    RemindersModule,
  ],
  controllers: [FollowUpsController],
  providers: [FollowUpsService, FollowUpReminderResolver],
  exports: [FollowUpsService],
})
export class FollowUpsModule {}
