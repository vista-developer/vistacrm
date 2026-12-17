import { Module } from '@nestjs/common';
import { AccountsModule } from '../accounts/accounts.module';
import { ContactsModule } from '../contacts/contacts.module';
import { DealsModule } from '../deals/deals.module';
import { FollowUpsModule } from '../follow-ups/follow-ups.module';
import { LeadsModule } from '../leads/leads.module';
import { UsersModule } from '../users/users.module';
import { OwnershipController } from './ownership.controller';
import { OwnershipService } from './ownership.service';

@Module({
  imports: [
    UsersModule,
    AccountsModule,
    ContactsModule,
    LeadsModule,
    DealsModule,
    FollowUpsModule,
  ],
  controllers: [OwnershipController],
  providers: [OwnershipService],
})
export class OwnershipModule {}
