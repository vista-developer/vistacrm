import { Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/catalog.module';
import { FirstCycleRegistry } from './first-cycle.registry';
import { FirstProformaRegistry } from './first-proforma.registry';
import { PeriodDocumentRegistry } from './period-document.registry';
import { PeriodProformaFeed } from './period-proforma-feed.registry';
import { SalesLinesService } from './sales-lines.service';

/** What quotations and proformas share (plan 20, 5.1). Imports no document module. */
@Module({
  imports: [CatalogModule],
  providers: [
    SalesLinesService,
    FirstProformaRegistry,
    FirstCycleRegistry,
    PeriodDocumentRegistry,
    PeriodProformaFeed,
  ],
  exports: [
    SalesLinesService,
    FirstProformaRegistry,
    FirstCycleRegistry,
    PeriodDocumentRegistry,
    PeriodProformaFeed,
  ],
})
export class SalesDocumentsModule {}
