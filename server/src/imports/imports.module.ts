import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { LeadSourcesModule } from '../lead-sources/lead-sources.module';
import { StorageModule } from '../storage/storage.module';
import { UsersModule } from '../users/users.module';
import { ImportRegistry } from './import-registry';
import { ImportRunnerService } from './import-runner.service';
import { ImportsController } from './imports.controller';
import { ImportsService } from './imports.service';

/**
 * Importing leads, companies and contacts from CSV or Excel (plan 27, Part
 * C). Owns only `ImportJob`. The leads, companies and contacts modules import
 * this one to register their targets; it imports none of them.
 */
@Module({
  imports: [AuditModule, LeadSourcesModule, StorageModule, UsersModule],
  controllers: [ImportsController],
  providers: [ImportsService, ImportRunnerService, ImportRegistry],
  exports: [ImportRegistry],
})
export class ImportsModule {}
