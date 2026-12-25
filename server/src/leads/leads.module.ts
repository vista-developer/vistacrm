import { Module } from '@nestjs/common';
import { AccountsModule } from '../accounts/accounts.module';
import { AuditModule } from '../audit/audit.module';
import { ContactsModule } from '../contacts/contacts.module';
import { DealsModule } from '../deals/deals.module';
import { FollowUpPlanModule } from '../follow-up-plan/follow-up-plan.module';
import { ImportsModule } from '../imports/imports.module';
import { LeadSourcesModule } from '../lead-sources/lead-sources.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { TagsModule } from '../tags/tags.module';
import { UsersModule } from '../users/users.module';
import { LeadImportTarget } from './lead-import.target';
import { LeadsController } from './leads.controller';
import { LeadsService } from './leads.service';

@Module({
  imports: [
    AccountsModule,
    ContactsModule,
    DealsModule,
    TagsModule,
    LeadSourcesModule,
    UsersModule,
    AuditModule,
    FollowUpPlanModule,
    ImportsModule,
    NotificationsModule,
  ],
  controllers: [LeadsController],
  providers: [LeadsService, LeadImportTarget],
  exports: [LeadsService],
})
export class LeadsModule {}
