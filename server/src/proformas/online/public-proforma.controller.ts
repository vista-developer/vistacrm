import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Post,
  Res,
  StreamableFile,
  UseGuards,
} from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import type { Response } from 'express';
import { EmptyBodyDto } from '../../auth/dto/empty-body.dto';
import { PROFORMA_TOKEN_HEADER } from '../../common/constants';
import { Public } from '../../common/decorators/public.decorator';
import { PublicThrottlerGuard } from '../../common/guards/public-throttler.guard';
import { PublicProformaService } from './public-proforma.service';
import type { PublicProforma } from './public-proforma.types';

function attachment(filename: string): string {
  return `attachment; filename="${filename.replace(/[^\x20-\x7e]|["\\]/g, '_')}"`;
}

/**
 * The client's proforma page (plan 20, 4.3). The token travels only in the
 * `X-Proforma-Token` header, never in a path, query or body. Routing and
 * validation only: the service verifies the token and owns every rule. These
 * routes never answer 401 or 403, so the client's refresh logic never fires.
 */
@Public()
@Controller('public/proforma')
@UseGuards(PublicThrottlerGuard)
export class PublicProformaController {
  constructor(private readonly proforma: PublicProformaService) {}

  @Get()
  @SkipThrottle({ publicAccept: true, publicCheckout: true })
  view(
    @Headers(PROFORMA_TOKEN_HEADER) token?: string,
  ): Promise<PublicProforma> {
    return this.proforma.view(token);
  }

  @Get('document')
  @SkipThrottle({ publicAccept: true, publicCheckout: true })
  document(
    @Headers(PROFORMA_TOKEN_HEADER) token?: string,
  ): Promise<{ html: string }> {
    return this.proforma.document(token);
  }

  // The one route here that answers with a file, not the JSON envelope.
  @Get('pdf')
  @SkipThrottle({ publicAccept: true, publicCheckout: true })
  async pdf(
    @Res({ passthrough: true }) response: Response,
    @Headers(PROFORMA_TOKEN_HEADER) token?: string,
  ): Promise<StreamableFile> {
    const file = await this.proforma.pdf(token);
    response.setHeader('Content-Type', 'application/pdf');
    response.setHeader('Content-Disposition', attachment(file.filename));
    return new StreamableFile(file.content);
  }

  @Post('checkout')
  @HttpCode(200)
  @SkipThrottle({ publicRead: true, publicAccept: true })
  checkout(
    @Body() dto: EmptyBodyDto,
    @Headers(PROFORMA_TOKEN_HEADER) token?: string,
  ): Promise<{ url: string }> {
    void dto;
    return this.proforma.checkout(token);
  }
}
