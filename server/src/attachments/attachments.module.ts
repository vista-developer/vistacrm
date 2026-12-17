import { Module } from '@nestjs/common';
import { AccountsModule } from '../accounts/accounts.module';
import { AuditModule } from '../audit/audit.module';
import { ContactsModule } from '../contacts/contacts.module';
import { DealsModule } from '../deals/deals.module';
import { LeadsModule } from '../leads/leads.module';
import { StorageModule } from '../storage/storage.module';
import {
  AccountAttachmentsController,
  ContactAttachmentsController,
  DealAttachmentsController,
  LeadAttachmentsController,
} from './attachments.controller';
import { AttachmentsService } from './attachments.service';

/** None of the record modules imports this one; Conversion does. */
@Module({
  imports: [
    LeadsModule,
    AccountsModule,
    ContactsModule,
    DealsModule,
    AuditModule,
    StorageModule,
  ],
  controllers: [
    LeadAttachmentsController,
    AccountAttachmentsController,
    ContactAttachmentsController,
    DealAttachmentsController,
  ],
  providers: [AttachmentsService],
  exports: [AttachmentsService],
})
export class AttachmentsModule {}
