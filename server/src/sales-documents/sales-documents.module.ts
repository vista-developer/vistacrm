import { Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/catalog.module';
import { SalesLinesService } from './sales-lines.service';

/** What quotations and proformas share (plan 20, 5.1). Imports no document module. */
@Module({
  imports: [CatalogModule],
  providers: [SalesLinesService],
  exports: [SalesLinesService],
})
export class SalesDocumentsModule {}
