import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { ImportsModule } from '../imports/imports.module';
import { TagsModule } from '../tags/tags.module';
import { UsersModule } from '../users/users.module';
import { AccountArchiveGuardRegistry } from './account-archive-guard.registry';
import { AccountImportTarget } from './account-import.target';
import { AccountsController } from './accounts.controller';
import { AccountsService } from './accounts.service';

@Module({
  imports: [TagsModule, AuditModule, UsersModule, ImportsModule],
  controllers: [AccountsController],
  providers: [
    AccountsService,
    AccountArchiveGuardRegistry,
    AccountImportTarget,
  ],
  exports: [AccountsService, AccountArchiveGuardRegistry],
})
export class AccountsModule {}
