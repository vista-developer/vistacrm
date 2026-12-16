import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { TagsModule } from '../tags/tags.module';
import { AccountsController } from './accounts.controller';
import { AccountsService } from './accounts.service';

@Module({
  imports: [TagsModule, AuditModule],
  controllers: [AccountsController],
  providers: [AccountsService],
  exports: [AccountsService],
})
export class AccountsModule {}
