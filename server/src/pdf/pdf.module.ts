import { Module } from '@nestjs/common';
import { PdfService } from './pdf.service';

/** No imports: the renderer reads no database, storage or setting. */
@Module({
  providers: [PdfService],
  exports: [PdfService],
})
export class PdfModule {}
