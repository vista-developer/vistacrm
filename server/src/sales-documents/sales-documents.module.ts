import { Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/catalog.module';
import { FirstCycleRegistry } from './first-cycle.registry';
import { FirstProformaRegistry } from './first-proforma.registry';
import { SalesLinesService } from './sales-lines.service';

/** What quotations and proformas share (plan 20, 5.1). Imports no document module. */
@Module({
  imports: [CatalogModule],
  providers: [SalesLinesService, FirstProformaRegistry, FirstCycleRegistry],
  exports: [SalesLinesService, FirstProformaRegistry, FirstCycleRegistry],
})
export class SalesDocumentsModule {}
