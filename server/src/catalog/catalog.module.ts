import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { SettingsModule } from '../settings/settings.module';
import { CatalogUsageRegistry } from './catalog-usage.registry';
import { CatalogController } from './catalog.controller';
import { CatalogService } from './catalog.service';

/** Never imports DealsModule: deals register a usage counter in onModuleInit. */
@Module({
  imports: [AuditModule, SettingsModule],
  controllers: [CatalogController],
  providers: [CatalogService, CatalogUsageRegistry],
  exports: [CatalogService, CatalogUsageRegistry],
})
export class CatalogModule {}
