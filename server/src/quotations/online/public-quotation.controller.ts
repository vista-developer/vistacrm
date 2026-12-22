import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Post,
  Req,
  Res,
  StreamableFile,
  UseGuards,
} from '@nestjs/common';
import { SkipThrottle, normalizeIp } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { QUOTATION_TOKEN_HEADER } from '../../common/constants';
import { Public } from '../../common/decorators/public.decorator';
import { PublicThrottlerGuard } from '../../common/guards/public-throttler.guard';
import { EmptyBodyDto } from '../../auth/dto/empty-body.dto';
import { AcceptQuotationDto } from './dto/accept-quotation.dto';
import type { PublicQuotation } from './public.types';
import { PublicQuotationService } from './public-quotation.service';

const PDF_TYPE = 'application/pdf';

function attachment(filename: string): string {
  return `attachment; filename="${filename.replace(/[^\x20-\x7e]|["\\]/g, '_')}"`;
}

/**
 * The client's page (plan 19b, 4.2). The token travels only in the
 * `X-Quotation-Token` header, never in a path, query or body. Routing and
 * validation only: the service verifies the token and owns every rule. These
 * routes never answer 401 or 403, so the client's refresh logic never fires.
 */
@Public()
@Controller('public/quotation')
@UseGuards(PublicThrottlerGuard)
export class PublicQuotationController {
  constructor(private readonly quotation: PublicQuotationService) {}

  @Get()
  @SkipThrottle({ publicAccept: true, publicCheckout: true })
  view(
    @Headers(QUOTATION_TOKEN_HEADER) token?: string,
  ): Promise<PublicQuotation> {
    return this.quotation.view(token);
  }

  @Get('document')
  @SkipThrottle({ publicAccept: true, publicCheckout: true })
  document(
    @Headers(QUOTATION_TOKEN_HEADER) token?: string,
  ): Promise<{ html: string }> {
    return this.quotation.document(token);
  }

  // The two routes that answer with a file, not the JSON envelope.
  @Get('pdf')
  @SkipThrottle({ publicAccept: true, publicCheckout: true })
  async pdf(
    @Res({ passthrough: true }) response: Response,
    @Headers(QUOTATION_TOKEN_HEADER) token?: string,
  ): Promise<StreamableFile> {
    const file = await this.quotation.pdf(token);
    response.setHeader('Content-Type', PDF_TYPE);
    response.setHeader('Content-Disposition', attachment(file.filename));
    return new StreamableFile(file.content);
  }

  @Get('signed-pdf')
  @SkipThrottle({ publicAccept: true, publicCheckout: true })
  async signedPdf(
    @Res({ passthrough: true }) response: Response,
    @Headers(QUOTATION_TOKEN_HEADER) token?: string,
  ): Promise<StreamableFile> {
    const file = await this.quotation.signedPdf(token);
    response.setHeader('Content-Type', PDF_TYPE);
    response.setHeader('Content-Disposition', attachment(file.filename));
    return new StreamableFile(file.content);
  }

  @Post('accept')
  @HttpCode(200)
  @SkipThrottle({ publicRead: true, publicCheckout: true })
  accept(
    @Body() dto: AcceptQuotationDto,
    @Req() request: Request,
    @Headers(QUOTATION_TOKEN_HEADER) token?: string,
  ): Promise<PublicQuotation> {
    return this.quotation.accept(token, dto, {
      ip: request.ip === undefined ? null : normalizeIp(request.ip),
      userAgent: request.headers['user-agent'] ?? null,
    });
  }

  @Post('proforma')
  @HttpCode(200)
  @SkipThrottle({ publicAccept: true, publicCheckout: true })
  proforma(
    @Body() dto: EmptyBodyDto,
    @Headers(QUOTATION_TOKEN_HEADER) token?: string,
  ): Promise<{ url: string }> {
    void dto;
    return this.quotation.openProforma(token);
  }
}
