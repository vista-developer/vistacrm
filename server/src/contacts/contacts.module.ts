import { Module } from '@nestjs/common';
import { AccountsModule } from '../accounts/accounts.module';
import { AuditModule } from '../audit/audit.module';
import { ImportsModule } from '../imports/imports.module';
import { UsersModule } from '../users/users.module';
import { TagsModule } from '../tags/tags.module';
import { ContactImportTarget } from './contact-import.target';
import { ContactsController } from './contacts.controller';
import { ContactsService } from './contacts.service';

@Module({
  imports: [
    AccountsModule,
    TagsModule,
    AuditModule,
    UsersModule,
    ImportsModule,
  ],
  controllers: [ContactsController],
  providers: [ContactsService, ContactImportTarget],
  exports: [ContactsService],
})
export class ContactsModule {}
