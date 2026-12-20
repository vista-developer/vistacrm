import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Res,
  StreamableFile,
} from '@nestjs/common';
import type { Response } from 'express';
import { EmptyBodyDto } from '../auth/dto/empty-body.dto';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequirePermission } from '../common/decorators/require-permission.decorator';
import type { AuthUser } from '../common/types/auth-user';
import type { Paginated } from '../common/types/paginated';
import { PermissionModule } from '../generated/prisma/client';
import {
  CreateQuotationTemplateDto,
  DuplicateQuotationTemplateDto,
  ListQuotationTemplatesDto,
  PreviewQuotationTemplateDto,
  UpdateQuotationTemplateDto,
} from './dto/quotation-template.dto';
import { QuotationTemplatesService } from './quotation-templates.service';
import type {
  QuotationTemplateDetail,
  QuotationTemplateListItem,
  QuotationTemplateOption,
} from './quotation-templates.types';

const Q = PermissionModule.QUOTATIONS;
const UUID = new ParseUUIDPipe({ version: '4' });

/** Routing and validation only; the service owns scope, checks and rendering. */
@Controller('quotation-templates')
export class QuotationTemplatesController {
  constructor(private readonly templates: QuotationTemplatesService) {}

  @Get()
  @RequirePermission(Q, 'configure')
  list(
    @CurrentUser() user: AuthUser,
    @Query() query: ListQuotationTemplatesDto,
  ): Promise<Paginated<QuotationTemplateListItem>> {
    return this.templates.list(user, query);
  }

  // Declared before ':id' so "options" is never read as an id.
  @Get('options')
  @RequirePermission(Q, 'create')
  options(@CurrentUser() user: AuthUser): Promise<QuotationTemplateOption[]> {
    return this.templates.options(user);
  }

  // Answers with a PDF, not the JSON envelope.
  @Post('preview')
  @HttpCode(200)
  @RequirePermission(Q, 'configure')
  async preview(
    @CurrentUser() user: AuthUser,
    @Body() dto: PreviewQuotationTemplateDto,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile> {
    const pdf = await this.templates.preview(user, dto);
    response.setHeader('Cache-Control', 'no-store');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader(
      'Content-Disposition',
      'inline; filename="template-preview.pdf"',
    );
    return new StreamableFile(pdf, {
      type: 'application/pdf',
      length: pdf.length,
    });
  }

  @Post()
  @RequirePermission(Q, 'configure')
  create(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateQuotationTemplateDto,
  ): Promise<QuotationTemplateDetail> {
    return this.templates.create(user, dto);
  }

  @Get(':id')
  @RequirePermission(Q, 'configure')
  get(
    @CurrentUser() user: AuthUser,
    @Param('id', UUID) id: string,
  ): Promise<QuotationTemplateDetail> {
    return this.templates.get(user, id);
  }

  @Patch(':id')
  @RequirePermission(Q, 'configure')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', UUID) id: string,
    @Body() dto: UpdateQuotationTemplateDto,
    @Headers('if-match') version?: string,
  ): Promise<QuotationTemplateDetail> {
    return this.templates.update(user, id, dto, version);
  }

  @Post(':id/duplicate')
  @RequirePermission(Q, 'configure')
  duplicate(
    @CurrentUser() user: AuthUser,
    @Param('id', UUID) id: string,
    @Body() dto: DuplicateQuotationTemplateDto,
  ): Promise<QuotationTemplateDetail> {
    return this.templates.duplicate(user, id, dto);
  }

  @Post(':id/make-default')
  @HttpCode(200)
  @RequirePermission(Q, 'configure')
  makeDefault(
    @CurrentUser() user: AuthUser,
    @Param('id', UUID) id: string,
    @Body() dto: EmptyBodyDto,
  ): Promise<QuotationTemplateDetail> {
    void dto;
    return this.templates.makeDefault(user, id);
  }

  @Post(':id/archive')
  @HttpCode(200)
  @RequirePermission(Q, 'configure')
  archive(
    @CurrentUser() user: AuthUser,
    @Param('id', UUID) id: string,
    @Body() dto: EmptyBodyDto,
  ): Promise<QuotationTemplateDetail> {
    void dto;
    return this.templates.archive(user, id);
  }

  @Post(':id/unarchive')
  @HttpCode(200)
  @RequirePermission(Q, 'configure')
  unarchive(
    @CurrentUser() user: AuthUser,
    @Param('id', UUID) id: string,
    @Body() dto: EmptyBodyDto,
  ): Promise<QuotationTemplateDetail> {
    void dto;
    return this.templates.unarchive(user, id);
  }
}
