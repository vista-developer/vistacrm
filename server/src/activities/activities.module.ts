import { Module } from '@nestjs/common';
import { AccountsModule } from '../accounts/accounts.module';
import { AuditModule } from '../audit/audit.module';
import { ContactsModule } from '../contacts/contacts.module';
import { DealsModule } from '../deals/deals.module';
import { LeadSourcesModule } from '../lead-sources/lead-sources.module';
import { LeadsModule } from '../leads/leads.module';
import { ActivitiesController } from './activities.controller';
import { ActivitiesService } from './activities.service';

/** None of the record modules imports this one. */
@Module({
  imports: [
    LeadsModule,
    AccountsModule,
    ContactsModule,
    DealsModule,
    LeadSourcesModule,
    AuditModule,
  ],
  controllers: [ActivitiesController],
  providers: [ActivitiesService],
  exports: [ActivitiesService],
})
export class ActivitiesModule {}
