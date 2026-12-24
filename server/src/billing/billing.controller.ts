import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Res,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { DOWNLOAD_SAFETY_HEADERS } from '../attachments/file-type';
import type { UploadedFileData } from '../attachments/attachments.types';
import type { ExportCount } from '../common/export/export-columns';
import { sendExportFile } from '../common/export/export-response';
import {
  ExportBillingCyclesDto,
  ExportPaymentsDto,
  ExportTaxInvoicesDto,
} from './dto/export-billing.dto';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequirePermission } from '../common/decorators/require-permission.decorator';
import type { AuthUser } from '../common/types/auth-user';
import type { Paginated } from '../common/types/paginated';
import {
  PAYMENT_UPLOAD_OPTIONS,
  TAX_INVOICE_UPLOAD_OPTIONS,
} from '../common/upload-options';
import { PermissionModule } from '../generated/prisma/client';
import { BillingCyclesService } from './billing-cycles.service';
import type {
  BillingCycleDetail,
  BillingCycleRow,
  MoneyCount,
  PaymentListRow,
  PaymentProofDownload,
  ReceivablesSummary,
  TaxInvoiceListRow,
  TaxInvoiceSendOptions,
  TaxInvoiceSummaryLine,
  WaitingPayment,
} from './billing.types';
import { AttachPaymentDto } from './dto/attach-payment.dto';
import { AttachTaxInvoiceDto } from './dto/attach-tax-invoice.dto';
import {
  ListBillingCyclesDto,
  ListWaitingPaymentsDto,
} from './dto/list-billing-cycles.dto';
import { ListPaymentsDto, PaymentFiltersDto } from './dto/list-payments.dto';
import {
  ListTaxInvoicesDto,
  TaxInvoiceFiltersDto,
} from './dto/list-tax-invoices.dto';
import { RecordPaymentDto } from './dto/record-payment.dto';
import { SendTaxInvoiceDto } from './dto/send-tax-invoice.dto';
import { VoidDto } from './dto/void.dto';
import { PaymentsService } from './payments.service';
import { TaxInvoicesService } from './tax-invoices.service';

const B = PermissionModule.BILLING;
const UUID = new ParseUUIDPipe({ version: '4' });

function sendFile(
  response: Response,
  file: PaymentProofDownload,
): StreamableFile {
  for (const [name, value] of Object.entries(DOWNLOAD_SAFETY_HEADERS)) {
    response.setHeader(name, value);
  }
  response.setHeader('Content-Disposition', file.disposition);
  return new StreamableFile(file.stream, {
    type: file.contentType,
    length: file.size,
  });
}

/** Routing and validation only; the services own scope, state and money (plan 22, 4.1). */
@Controller()
export class BillingController {
  constructor(
    private readonly cycles: BillingCyclesService,
    private readonly payments: PaymentsService,
    private readonly taxInvoices: TaxInvoicesService,
  ) {}

  // --- periods ------------------------------------------------------------------

  @Get('billing-cycles')
  @RequirePermission(B, 'view')
  list(
    @CurrentUser() user: AuthUser,
    @Query() query: ListBillingCyclesDto,
  ): Promise<Paginated<BillingCycleRow>> {
    return this.cycles.list(user, query);
  }

  // Declared before ':id' so "summary" is never read as an id.
  // Declared before ':id' so "export" is never read as an id.
  @Get('billing-cycles/export/count')
  @RequirePermission(B, 'export')
  exportCyclesCount(
    @CurrentUser() user: AuthUser,
    @Query() query: ExportBillingCyclesDto,
  ): Promise<ExportCount> {
    return this.cycles.exportCount(user, query);
  }

  @Get('billing-cycles/export')
  @RequirePermission(B, 'export')
  async exportCyclesFile(
    @CurrentUser() user: AuthUser,
    @Query() query: ExportBillingCyclesDto,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile> {
    return sendExportFile(await this.cycles.exportFile(user, query), response);
  }

  @Get('billing-cycles/summary')
  @RequirePermission(B, 'view')
  summary(
    @CurrentUser() user: AuthUser,
    @Query() query: ListBillingCyclesDto,
  ): Promise<ReceivablesSummary> {
    return this.cycles.summary(user, query);
  }

  @Get('billing-cycles/:id')
  @RequirePermission(B, 'view')
  get(
    @CurrentUser() user: AuthUser,
    @Param('id', UUID) id: string,
  ): Promise<BillingCycleDetail> {
    return this.cycles.detail(user, id);
  }

  // --- payments -----------------------------------------------------------------

  @Post('billing-cycles/:id/payments')
  @RequirePermission(B, 'create')
  @UseInterceptors(FileInterceptor('file', PAYMENT_UPLOAD_OPTIONS))
  record(
    @CurrentUser() user: AuthUser,
    @Param('id', UUID) id: string,
    @Body() dto: RecordPaymentDto,
    @UploadedFile() file: UploadedFileData | undefined,
  ): Promise<BillingCycleDetail> {
    return this.payments.record(user, id, dto, file);
  }

  // The payments received list and its summary (plan 26 A2.4.3). Static
  // paths are declared before 'payments/:id/...' so they are never read as ids.
  @Get('payments')
  @RequirePermission(B, 'view')
  receivedList(
    @CurrentUser() user: AuthUser,
    @Query() query: ListPaymentsDto,
  ): Promise<Paginated<PaymentListRow>> {
    return this.payments.list(user, query);
  }

  // Declared before ':id' so "export" is never read as an id.
  @Get('payments/export/count')
  @RequirePermission(B, 'export')
  exportPaymentsCount(
    @CurrentUser() user: AuthUser,
    @Query() query: ExportPaymentsDto,
  ): Promise<ExportCount> {
    return this.payments.exportCount(user, query);
  }

  @Get('payments/export')
  @RequirePermission(B, 'export')
  async exportPaymentsFile(
    @CurrentUser() user: AuthUser,
    @Query() query: ExportPaymentsDto,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile> {
    return sendExportFile(
      await this.payments.exportFile(user, query),
      response,
    );
  }

  @Get('payments/summary')
  @RequirePermission(B, 'view')
  async receivedSummary(
    @CurrentUser() user: AuthUser,
    @Query() query: PaymentFiltersDto,
  ): Promise<{ byCurrency: MoneyCount[] }> {
    return { byCurrency: await this.payments.receivedSummary(user, query) };
  }

  @Get('payments/waiting')
  @RequirePermission(B, 'view')
  waiting(
    @CurrentUser() user: AuthUser,
    @Query() query: ListWaitingPaymentsDto,
  ): Promise<Paginated<WaitingPayment>> {
    return this.payments.waiting(user, query);
  }

  // The one route of payments that answers with a file, not the JSON envelope.
  @Get('payments/:id/proof')
  @RequirePermission(B, 'view')
  async proof(
    @CurrentUser() user: AuthUser,
    @Param('id', UUID) id: string,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile> {
    return sendFile(response, await this.payments.proof(user, id));
  }

  @Post('payments/:id/void')
  @HttpCode(200)
  @RequirePermission(B, 'delete')
  voidPayment(
    @CurrentUser() user: AuthUser,
    @Param('id', UUID) id: string,
    @Body() dto: VoidDto,
  ): Promise<BillingCycleDetail | { waiting: true }> {
    return this.payments.void(user, id, dto);
  }

  @Post('payments/:id/attach')
  @HttpCode(200)
  @RequirePermission(B, 'edit')
  attachPayment(
    @CurrentUser() user: AuthUser,
    @Param('id', UUID) id: string,
    @Body() dto: AttachPaymentDto,
  ): Promise<BillingCycleDetail> {
    return this.payments.attach(user, id, dto);
  }

  // --- tax invoices -------------------------------------------------------------

  @Post('billing-cycles/:id/tax-invoices')
  @RequirePermission(B, 'create')
  @UseInterceptors(FileInterceptor('file', TAX_INVOICE_UPLOAD_OPTIONS))
  attachTaxInvoice(
    @CurrentUser() user: AuthUser,
    @Param('id', UUID) id: string,
    @Body() dto: AttachTaxInvoiceDto,
    @UploadedFile() file: UploadedFileData | undefined,
  ): Promise<BillingCycleDetail> {
    return this.taxInvoices.attach(user, id, dto, file);
  }

  // The tax invoices list and its summary (plan 26 B, BQ1). Static paths are
  // declared before 'tax-invoices/:id/...' so they are never read as ids.
  @Get('tax-invoices')
  @RequirePermission(B, 'view')
  taxInvoiceList(
    @CurrentUser() user: AuthUser,
    @Query() query: ListTaxInvoicesDto,
  ): Promise<Paginated<TaxInvoiceListRow>> {
    return this.taxInvoices.list(user, query);
  }

  // Declared before ':id' so "export" is never read as an id.
  @Get('tax-invoices/export/count')
  @RequirePermission(B, 'export')
  exportTaxInvoicesCount(
    @CurrentUser() user: AuthUser,
    @Query() query: ExportTaxInvoicesDto,
  ): Promise<ExportCount> {
    return this.taxInvoices.exportCount(user, query);
  }

  @Get('tax-invoices/export')
  @RequirePermission(B, 'export')
  async exportTaxInvoicesFile(
    @CurrentUser() user: AuthUser,
    @Query() query: ExportTaxInvoicesDto,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile> {
    return sendExportFile(
      await this.taxInvoices.exportFile(user, query),
      response,
    );
  }

  @Get('tax-invoices/summary')
  @RequirePermission(B, 'view')
  async taxInvoiceSummary(
    @CurrentUser() user: AuthUser,
    @Query() query: TaxInvoiceFiltersDto,
  ): Promise<{ byCurrency: TaxInvoiceSummaryLine[] }> {
    return { byCurrency: await this.taxInvoices.summary(user, query) };
  }

  @Get('tax-invoices/:id/file')
  @RequirePermission(B, 'view')
  async taxInvoiceFile(
    @CurrentUser() user: AuthUser,
    @Param('id', UUID) id: string,
    @Query('inline') inline: string | undefined,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile> {
    return sendFile(
      response,
      await this.taxInvoices.file(user, id, inline === '1'),
    );
  }

  @Get('tax-invoices/:id/send-options')
  @RequirePermission(B, 'send')
  sendOptions(
    @CurrentUser() user: AuthUser,
    @Param('id', UUID) id: string,
  ): Promise<TaxInvoiceSendOptions> {
    return this.taxInvoices.sendOptions(user, id);
  }

  @Post('tax-invoices/:id/send')
  @HttpCode(200)
  @RequirePermission(B, 'send')
  sendTaxInvoice(
    @CurrentUser() user: AuthUser,
    @Param('id', UUID) id: string,
    @Body() dto: SendTaxInvoiceDto,
  ): Promise<BillingCycleDetail> {
    return this.taxInvoices.send(user, id, dto);
  }

  @Post('tax-invoices/:id/void')
  @HttpCode(200)
  @RequirePermission(B, 'delete')
  voidTaxInvoice(
    @CurrentUser() user: AuthUser,
    @Param('id', UUID) id: string,
    @Body() dto: VoidDto,
  ): Promise<BillingCycleDetail> {
    return this.taxInvoices.void(user, id, dto);
  }
}
