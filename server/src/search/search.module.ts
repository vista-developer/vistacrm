import { Module } from '@nestjs/common';
import { AccountsModule } from '../accounts/accounts.module';
import { ContactsModule } from '../contacts/contacts.module';
import { DealsModule } from '../deals/deals.module';
import { LeadsModule } from '../leads/leads.module';
import { ProformasModule } from '../proformas/proformas.module';
import { QuotationsModule } from '../quotations/quotations.module';
import { SearchController } from './search.controller';
import { SearchService } from './search.service';

/** Global search (plan 27, Part A). No database access of its own. */
@Module({
  imports: [
    AccountsModule,
    ContactsModule,
    DealsModule,
    LeadsModule,
    ProformasModule,
    QuotationsModule,
  ],
  controllers: [SearchController],
  providers: [SearchService],
})
export class SearchModule {}
