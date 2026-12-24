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
} from '@nestjs/common';
import type { ExportCount } from '../common/export/export-columns';
import { sendExportFile } from '../common/export/export-response';
import { ExportProformasDto } from './dto/export-proformas.dto';
import type { Response } from 'express';
import { EmptyBodyDto } from '../auth/dto/empty-body.dto';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequirePermission } from '../common/decorators/require-permission.decorator';
import type { AuthUser } from '../common/types/auth-user';
import type { Paginated } from '../common/types/paginated';
import { PermissionModule } from '../generated/prisma/client';
import { PreviewQuotationTotalsDto } from '../quotations/dto/quotation-fields.dto';
import { SavePeriodProformaSettingsDto } from '../settings/dto/period-proforma-settings.dto';
import { SaveProformaSettingsDto } from '../settings/dto/proforma-settings.dto';
import type { PeriodProformaSettingsRead } from '../settings/settings.types';
import { ListProformasDto } from './dto/list-proformas.dto';
import {
  CreateProformaDto,
  MarkProformaPaidDto,
  SendProformaDto,
  UpdateProformaDto,
  UpdateProformaLinkDto,
} from './dto/proforma-fields.dto';
import { ProformaSendService } from './proforma-send.service';
import { ProformasService } from './proformas.service';
import type {
  DealProformas,
  ProformaDetail,
  ProformaListItem,
  ProformaSendOptions,
  ProformaSettings,
  QuotationTotalsView,
} from './proformas.types';

const P = PermissionModule.PROFORMAS;
const UUID = new ParseUUIDPipe({ version: '4' });

/** A private document: never cached, never sniffed. */
const PDF_HEADERS: Readonly<Record<string, string>> = {
  'Content-Type': 'application/pdf',
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
};

/** Routing and validation only; the services own scope, state and money. */
@Controller()
export class ProformasController {
  constructor(
    private readonly proformas: ProformasService,
    private readonly sending: ProformaSendService,
  ) {}

  // Fixed paths are declared before ':id' so they are never read as ids.
  @Get('proformas')
  @RequirePermission(P, 'view')
  list(
    @CurrentUser() user: AuthUser,
    @Query() query: ListProformasDto,
  ): Promise<Paginated<ProformaListItem>> {
    return this.proformas.list(user, query);
  }

  @Post('proformas/preview-totals')
  @HttpCode(200)
  @RequirePermission(P, 'view')
  previewTotals(
    @CurrentUser() user: AuthUser,
    @Body() dto: PreviewQuotationTotalsDto,
  ): Promise<QuotationTotalsView> {
    return this.proformas.previewTotals(user, dto);
  }

  // Declared before ':id' so "export" is never read as an id.
  @Get('proformas/export/count')
  @RequirePermission(PermissionModule.PROFORMAS, 'export')
  exportCount(
    @CurrentUser() user: AuthUser,
    @Query() query: ExportProformasDto,
  ): Promise<ExportCount> {
    return this.proformas.exportCount(user, query);
  }

  @Get('proformas/export')
  @RequirePermission(PermissionModule.PROFORMAS, 'export')
  async exportFile(
    @CurrentUser() user: AuthUser,
    @Query() query: ExportProformasDto,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile> {
    return sendExportFile(
      await this.proformas.exportFile(user, query),
      response,
    );
  }

  @Get('settings/proformas')
  @RequirePermission(P, 'configure')
  getSettings(@CurrentUser() user: AuthUser): Promise<ProformaSettings> {
    return this.proformas.getSettings(user);
  }

  @Put('settings/proformas')
  @RequirePermission(P, 'configure')
  saveSettings(
    @CurrentUser() user: AuthUser,
    @Body() dto: SaveProformaSettingsDto,
  ): Promise<ProformaSettings> {
    return this.proformas.saveSettings(user, dto);
  }

  /** Later-period proformas made by the app (plan 23, 4.1). */
  @Get('settings/period-proformas')
  @RequirePermission(P, 'configure')
  getPeriodSettings(
    @CurrentUser() user: AuthUser,
  ): Promise<PeriodProformaSettingsRead> {
    return this.proformas.getPeriodSettings(user);
  }

  @Put('settings/period-proformas')
  @RequirePermission(P, 'configure')
  savePeriodSettings(
    @CurrentUser() user: AuthUser,
    @Body() dto: SavePeriodProformaSettingsDto,
  ): Promise<PeriodProformaSettingsRead> {
    return this.proformas.savePeriodSettings(user, dto);
  }

  @Get('deals/:dealId/proformas')
  @RequirePermission(P, 'view')
  listForDeal(
    @CurrentUser() user: AuthUser,
    @Param('dealId', UUID) dealId: string,
  ): Promise<DealProformas> {
    return this.proformas.listForDeal(user, dealId);
  }

  @Post('deals/:dealId/proformas')
  @RequirePermission(P, 'create')
  create(
    @CurrentUser() user: AuthUser,
    @Param('dealId', UUID) dealId: string,
    @Body() dto: CreateProformaDto,
  ): Promise<ProformaDetail> {
    return this.proformas.create(user, dealId, dto);
  }

  @Get('proformas/:id')
  @RequirePermission(P, 'view')
  get(
    @CurrentUser() user: AuthUser,
    @Param('id', UUID) id: string,
  ): Promise<ProformaDetail> {
    return this.proformas.get(user, id);
  }

  // The one route here that answers with a file, not the JSON envelope.
  @Get('proformas/:id/pdf')
  @RequirePermission(P, 'view')
  async pdf(
    @CurrentUser() user: AuthUser,
    @Param('id', UUID) id: string,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile> {
    const file = await this.proformas.pdfOf(user, id);
    for (const [name, value] of Object.entries(PDF_HEADERS)) {
      response.setHeader(name, value);
    }
    response.setHeader(
      'Content-Disposition',
      `attachment; filename="${file.filename}"`,
    );
    return new StreamableFile(file.content);
  }

  @Get('proformas/:id/send-options')
  @RequirePermission(P, 'send')
  sendOptions(
    @CurrentUser() user: AuthUser,
    @Param('id', UUID) id: string,
  ): Promise<ProformaSendOptions> {
    return this.sending.sendOptions(user, id);
  }

  @Patch('proformas/:id')
  @RequirePermission(P, 'edit')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', UUID) id: string,
    @Body() dto: UpdateProformaDto,
    @Headers('if-match') version?: string,
  ): Promise<ProformaDetail> {
    return this.proformas.update(user, id, dto, version);
  }

  @Delete('proformas/:id')
  @HttpCode(200)
  @RequirePermission(P, 'delete')
  remove(
    @CurrentUser() user: AuthUser,
    @Param('id', UUID) id: string,
    @Body() dto: EmptyBodyDto,
  ): Promise<{ id: string }> {
    void dto;
    return this.proformas.remove(user, id);
  }

  @Post('proformas/:id/send')
  @HttpCode(200)
  @RequirePermission(P, 'send')
  send(
    @CurrentUser() user: AuthUser,
    @Param('id', UUID) id: string,
    @Body() dto: SendProformaDto,
    @Headers('if-match') version?: string,
  ): Promise<ProformaDetail> {
    return this.sending.send(user, id, dto, version);
  }

  @Post('proformas/:id/mark-sent')
  @HttpCode(200)
  @RequirePermission(P, 'send')
  markSent(
    @CurrentUser() user: AuthUser,
    @Param('id', UUID) id: string,
    @Body() dto: EmptyBodyDto,
    @Headers('if-match') version?: string,
  ): Promise<ProformaDetail> {
    void dto;
    return this.sending.markSent(user, id, version);
  }

  @Post('proformas/:id/link')
  @HttpCode(200)
  @RequirePermission(P, 'send')
  createLink(
    @CurrentUser() user: AuthUser,
    @Param('id', UUID) id: string,
    @Body() dto: EmptyBodyDto,
  ): Promise<ProformaDetail> {
    void dto;
    return this.proformas.createLink(user, id);
  }

  @Patch('proformas/:id/link')
  @RequirePermission(P, 'send')
  updateLink(
    @CurrentUser() user: AuthUser,
    @Param('id', UUID) id: string,
    @Body() dto: UpdateProformaLinkDto,
  ): Promise<ProformaDetail> {
    return this.proformas.updateLink(user, id, dto);
  }

  @Delete('proformas/:id/link')
  @HttpCode(200)
  @RequirePermission(P, 'send')
  turnOffLink(
    @CurrentUser() user: AuthUser,
    @Param('id', UUID) id: string,
  ): Promise<ProformaDetail> {
    return this.proformas.turnOffLink(user, id);
  }

  @Post('proformas/:id/cancel')
  @HttpCode(200)
  @RequirePermission(P, 'edit')
  cancel(
    @CurrentUser() user: AuthUser,
    @Param('id', UUID) id: string,
    @Body() dto: EmptyBodyDto,
  ): Promise<ProformaDetail> {
    void dto;
    return this.proformas.cancel(user, id);
  }

  @Post('proformas/:id/paid-by-hand')
  @HttpCode(200)
  @RequirePermission(PermissionModule.BILLING, 'create')
  markPaid(
    @CurrentUser() user: AuthUser,
    @Param('id', UUID) id: string,
    @Body() dto: MarkProformaPaidDto,
  ): Promise<ProformaDetail> {
    return this.proformas.markPaid(user, id, dto);
  }

  @Delete('proformas/:id/paid-by-hand')
  @HttpCode(200)
  @RequirePermission(PermissionModule.BILLING, 'create')
  clearPaid(
    @CurrentUser() user: AuthUser,
    @Param('id', UUID) id: string,
    @Body() dto: EmptyBodyDto,
  ): Promise<ProformaDetail> {
    void dto;
    return this.proformas.clearPaid(user, id);
  }
}
