import { Module } from '@nestjs/common';
import {
  ChromiumPool,
  POOL_CONFIG,
  PUPPETEER_LOADER,
  realPuppeteerLoader,
} from './chromium-pool';
import { PdfService } from './pdf.service';

/** No imports: the renderer reads no database, storage or setting. */
@Module({
  providers: [
    { provide: PUPPETEER_LOADER, useValue: realPuppeteerLoader },
    { provide: POOL_CONFIG, useValue: null },
    ChromiumPool,
    PdfService,
  ],
  exports: [PdfService],
})
export class PdfModule {}
