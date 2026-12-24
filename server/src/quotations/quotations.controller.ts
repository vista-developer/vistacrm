import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  Res,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import type { ExportCount } from '../common/export/export-columns';
import { sendExportFile } from '../common/export/export-response';
import { ExportQuotationsDto } from './dto/export-quotations.dto';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { EmptyBodyDto } from '../auth/dto/empty-body.dto';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequirePermission } from '../common/decorators/require-permission.decorator';
import {
  contentDisposition,
  DOWNLOAD_SAFETY_HEADERS,
} from '../common/file-type';
import type { AuthUser } from '../common/types/auth-user';
import { UPLOAD_OPTIONS } from '../common/upload-options';
import type { UploadedFileData } from '../attachments/attachments.types';
import type { Paginated } from '../common/types/paginated';
import { PermissionModule } from '../generated/prisma/client';
import { QuotationSettingsDto } from '../settings/dto/quotation-settings.dto';
import { ListQuotationsDto } from './dto/list-quotations.dto';
import {
  ApplyQuotationTemplateDto,
  CreateQuotationDto,
  DecideQuotationDto,
  PreviewQuotationTotalsDto,
  SendQuotationDto,
  UpdateQuotationDto,
} from './dto/quotation-fields.dto';
import { QuotationsService } from './quotations.service';
import type {
  DealQuotations,
  QuotationDetail,
  QuotationListItem,
  QuotationSendOptions,
  QuotationSettings,
  QuotationTotalsView,
} from './quotations.types';

const Q = PermissionModule.QUOTATIONS;
const UUID = new ParseUUIDPipe({ version: '4' });

/** A private document: never cached, never sniffed. */
const PDF_HEADERS: Readonly<Record<string, string>> = {
  'Content-Type': 'application/pdf',
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
};

/** Routing and validation only; the service owns scope, state and money. */
@Controller()
export class QuotationsController {
  constructor(private readonly quotations: QuotationsService) {}

  // Fixed paths are declared before ':id' so they are never read as ids.
  @Get('quotations')
  @RequirePermission(Q, 'view')
  list(
    @CurrentUser() user: AuthUser,
    @Query() query: ListQuotationsDto,
  ): Promise<Paginated<QuotationListItem>> {
    return this.quotations.list(user, query);
  }

  // Declared before ':id' so "export" is never read as an id.
  @Get('quotations/export/count')
  @RequirePermission(PermissionModule.QUOTATIONS, 'export')
  exportCount(
    @CurrentUser() user: AuthUser,
    @Query() query: ExportQuotationsDto,
  ): Promise<ExportCount> {
    return this.quotations.exportCount(user, query);
  }

  @Get('quotations/export')
  @RequirePermission(PermissionModule.QUOTATIONS, 'export')
  async exportFile(
    @CurrentUser() user: AuthUser,
    @Query() query: ExportQuotationsDto,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile> {
    return sendExportFile(
      await this.quotations.exportFile(user, query),
      response,
    );
  }

  @Post('quotations/preview-totals')
  @HttpCode(200)
  @RequirePermission(Q, 'view')
  previewTotals(
    @CurrentUser() user: AuthUser,
    @Body() dto: PreviewQuotationTotalsDto,
  ): Promise<QuotationTotalsView> {
    return this.quotations.previewTotals(user, dto);
  }

  @Get('quotations/:id')
  @RequirePermission(Q, 'view')
  get(
    @CurrentUser() user: AuthUser,
    @Param('id', UUID) id: string,
  ): Promise<QuotationDetail> {
    return this.quotations.get(user, id);
  }

  // The one route here that answers with a file, not the JSON envelope.
  @Get('quotations/:id/pdf')
  @RequirePermission(Q, 'view')
  async pdf(
    @CurrentUser() user: AuthUser,
    @Param('id', UUID) id: string,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile> {
    const file = await this.quotations.pdfOf(user, id);
    for (const [name, value] of Object.entries(PDF_HEADERS)) {
      response.setHeader(name, value);
    }
    response.setHeader(
      'Content-Disposition',
      `attachment; filename="${file.filename}"`,
    );
    return new StreamableFile(file.content);
  }

  @Get('quotations/:id/send-options')
  @RequirePermission(Q, 'send')
  sendOptions(
    @CurrentUser() user: AuthUser,
    @Param('id', UUID) id: string,
  ): Promise<QuotationSendOptions> {
    return this.quotations.sendOptions(user, id);
  }

  @Patch('quotations/:id')
  @RequirePermission(Q, 'edit')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', UUID) id: string,
    @Body() dto: UpdateQuotationDto,
    @Headers('if-match') version?: string,
  ): Promise<QuotationDetail> {
    return this.quotations.update(user, id, dto, version);
  }

  @Put('quotations/:id/template')
  @HttpCode(200)
  @RequirePermission(Q, 'edit')
  applyTemplate(
    @CurrentUser() user: AuthUser,
    @Param('id', UUID) id: string,
    @Body() dto: ApplyQuotationTemplateDto,
    @Headers('if-match') version?: string,
  ): Promise<QuotationDetail> {
    return this.quotations.applyTemplate(user, id, dto, version);
  }

  @Delete('quotations/:id')
  @HttpCode(200)
  @RequirePermission(Q, 'delete')
  remove(
    @CurrentUser() user: AuthUser,
    @Param('id', UUID) id: string,
    @Body() dto: EmptyBodyDto,
  ): Promise<{ id: string }> {
    void dto;
    return this.quotations.remove(user, id);
  }

  @Post('quotations/:id/revise')
  @RequirePermission(Q, 'create')
  revise(
    @CurrentUser() user: AuthUser,
    @Param('id', UUID) id: string,
    @Body() dto: EmptyBodyDto,
  ): Promise<QuotationDetail> {
    void dto;
    return this.quotations.revise(user, id);
  }

  @Post('quotations/:id/send')
  @HttpCode(200)
  @RequirePermission(Q, 'send')
  send(
    @CurrentUser() user: AuthUser,
    @Param('id', UUID) id: string,
    @Body() dto: SendQuotationDto,
    @Headers('if-match') version?: string,
  ): Promise<QuotationDetail> {
    return this.quotations.send(user, id, dto, version);
  }

  @Post('quotations/:id/mark-sent')
  @HttpCode(200)
  @RequirePermission(Q, 'send')
  markSent(
    @CurrentUser() user: AuthUser,
    @Param('id', UUID) id: string,
    @Body() dto: EmptyBodyDto,
    @Headers('if-match') version?: string,
  ): Promise<QuotationDetail> {
    void dto;
    return this.quotations.markSent(user, id, version);
  }

  @Post('quotations/:id/link')
  @HttpCode(200)
  @RequirePermission(Q, 'send')
  createLink(
    @CurrentUser() user: AuthUser,
    @Param('id', UUID) id: string,
    @Body() dto: EmptyBodyDto,
  ): Promise<QuotationDetail> {
    void dto;
    return this.quotations.createLink(user, id);
  }

  @Delete('quotations/:id/link')
  @HttpCode(200)
  @RequirePermission(Q, 'send')
  turnOffLink(
    @CurrentUser() user: AuthUser,
    @Param('id', UUID) id: string,
  ): Promise<QuotationDetail> {
    return this.quotations.turnOffLink(user, id);
  }

  @Post('quotations/:id/signed-copy')
  @HttpCode(200)
  @RequirePermission(Q, 'edit')
  @UseInterceptors(FileInterceptor('file', UPLOAD_OPTIONS))
  addSignedCopy(
    @CurrentUser() user: AuthUser,
    @Param('id', UUID) id: string,
    @Body() dto: EmptyBodyDto,
    @UploadedFile() file: UploadedFileData | undefined,
  ): Promise<QuotationDetail> {
    void dto;
    return this.quotations.addSignedCopy(user, id, file);
  }

  // The other route here that answers with a file, not the JSON envelope.
  @Get('quotations/:id/signed-copy')
  @RequirePermission(Q, 'view')
  async signedCopy(
    @CurrentUser() user: AuthUser,
    @Param('id', UUID) id: string,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile> {
    const file = await this.quotations.openSignedCopy(user, id);
    for (const [name, value] of Object.entries(DOWNLOAD_SAFETY_HEADERS)) {
      response.setHeader(name, value);
    }
    response.setHeader(
      'Content-Disposition',
      contentDisposition(file.filename, false),
    );
    return new StreamableFile(file.content, {
      type: file.contentType,
      length: file.content.length,
    });
  }

  @Patch('quotations/:id/status')
  @RequirePermission(Q, 'edit')
  decide(
    @CurrentUser() user: AuthUser,
    @Param('id', UUID) id: string,
    @Body() dto: DecideQuotationDto,
  ): Promise<QuotationDetail> {
    return this.quotations.decide(user, id, dto);
  }

  @Get('deals/:dealId/quotations')
  @RequirePermission(Q, 'view')
  forDeal(
    @CurrentUser() user: AuthUser,
    @Param('dealId', UUID) dealId: string,
  ): Promise<DealQuotations> {
    return this.quotations.listForDeal(user, dealId);
  }

  @Post('deals/:dealId/quotations')
  @RequirePermission(Q, 'create')
  create(
    @CurrentUser() user: AuthUser,
    @Param('dealId', UUID) dealId: string,
    @Body() dto: CreateQuotationDto,
  ): Promise<QuotationDetail> {
    return this.quotations.create(user, dealId, dto);
  }

  @Get('settings/quotations')
  @RequirePermission(Q, 'configure')
  getSettings(@CurrentUser() user: AuthUser): Promise<QuotationSettings> {
    return this.quotations.getSettings(user);
  }

  @Put('settings/quotations')
  @RequirePermission(Q, 'configure')
  saveSettings(
    @CurrentUser() user: AuthUser,
    @Body() dto: QuotationSettingsDto,
  ): Promise<QuotationSettings> {
    return this.quotations.saveSettings(user, dto);
  }
}
