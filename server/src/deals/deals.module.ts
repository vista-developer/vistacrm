import { Module } from '@nestjs/common';
import { AccountsModule } from '../accounts/accounts.module';
import { AuditModule } from '../audit/audit.module';
import { CatalogModule } from '../catalog/catalog.module';
import { ContactsModule } from '../contacts/contacts.module';
import { PipelinesModule } from '../pipelines/pipelines.module';
import { SettingsModule } from '../settings/settings.module';
import { TagsModule } from '../tags/tags.module';
import { UsersModule } from '../users/users.module';
import { DealCloseGuardRegistry } from './deal-close-guard.registry';
import { DealsController } from './deals.controller';
import { DealsService } from './deals.service';

/** Never imports LeadsModule: leads, conversion and ownership import this one. */
@Module({
  imports: [
    AccountsModule,
    ContactsModule,
    TagsModule,
    UsersModule,
    PipelinesModule,
    SettingsModule,
    AuditModule,
    CatalogModule,
  ],
  controllers: [DealsController],
  providers: [DealsService, DealCloseGuardRegistry],
  exports: [DealsService, DealCloseGuardRegistry],
})
export class DealsModule {}
