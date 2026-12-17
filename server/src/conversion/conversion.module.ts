import { Module } from '@nestjs/common';
import { AccountsModule } from '../accounts/accounts.module';
import { ActivitiesModule } from '../activities/activities.module';
import { AttachmentsModule } from '../attachments/attachments.module';
import { ContactsModule } from '../contacts/contacts.module';
import { DealsModule } from '../deals/deals.module';
import { FollowUpsModule } from '../follow-ups/follow-ups.module';
import { LeadsModule } from '../leads/leads.module';
import { UsersModule } from '../users/users.module';
import { ConversionController } from './conversion.controller';
import { ConversionService } from './conversion.service';

@Module({
  imports: [
    AccountsModule,
    ContactsModule,
    DealsModule,
    LeadsModule,
    ActivitiesModule,
    AttachmentsModule,
    UsersModule,
    FollowUpsModule,
  ],
  controllers: [ConversionController],
  providers: [ConversionService],
})
export class ConversionModule {}
