import { Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/catalog.module';
import { ClientServicesService } from './client-services.service';

/**
 * Services a client bought (plan 21, minimal; feature 24 adds the board).
 * Writes happen inside the billing module's setup transaction.
 */
@Module({
  imports: [CatalogModule],
  providers: [ClientServicesService],
  exports: [ClientServicesService],
})
export class ClientServicesModule {}
