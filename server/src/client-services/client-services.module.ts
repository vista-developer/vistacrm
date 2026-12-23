import { Module } from '@nestjs/common';
import { AccountsModule } from '../accounts/accounts.module';
import { AuditModule } from '../audit/audit.module';
import { CatalogModule } from '../catalog/catalog.module';
import { UsersModule } from '../users/users.module';
import { ClientServiceManageService } from './client-service-manage.service';
import { ClientServicesController } from './client-services.controller';
import { ClientServicesService } from './client-services.service';
import { EngagementLookupRegistry } from './engagement-lookup.registry';
import { ServiceCycleJobService } from './service-cycle-job.service';
import { ServiceCyclesController } from './service-cycles.controller';
import { ServiceCyclesService } from './service-cycles.service';

/**
 * Services a client bought and the work they make (plans 21 and 24). Billing
 * imports this module and calls `ClientServicesService` inside its own
 * transactions; this module never imports billing, it asks the
 * `EngagementLookupRegistry` port that billing fills in.
 */
@Module({
  imports: [AccountsModule, AuditModule, CatalogModule, UsersModule],
  controllers: [ClientServicesController, ServiceCyclesController],
  providers: [
    ClientServicesService,
    ClientServiceManageService,
    ServiceCyclesService,
    ServiceCycleJobService,
    EngagementLookupRegistry,
  ],
  exports: [ClientServicesService, EngagementLookupRegistry],
})
export class ClientServicesModule {}
