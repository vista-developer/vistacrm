import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { TagsModule } from '../tags/tags.module';
import { UsersModule } from '../users/users.module';
import { AccountArchiveGuardRegistry } from './account-archive-guard.registry';
import { AccountsController } from './accounts.controller';
import { AccountsService } from './accounts.service';

@Module({
  imports: [TagsModule, AuditModule, UsersModule],
  controllers: [AccountsController],
  providers: [AccountsService, AccountArchiveGuardRegistry],
  exports: [AccountsService, AccountArchiveGuardRegistry],
})
export class AccountsModule {}
