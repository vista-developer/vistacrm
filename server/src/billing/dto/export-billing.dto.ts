import type { ExportFormat } from '../../common/constants';
import {
  ExportColumnsField,
  ExportFormatField,
  ExportIdsRefused,
} from '../../common/export/export-options';
import {
  BILLING_CYCLE_EXPORT_KEYS,
  PAYMENT_EXPORT_KEYS,
  TAX_INVOICE_EXPORT_KEYS,
} from '../billing-export.columns';
import { ListBillingCyclesDto } from './list-billing-cycles.dto';
import { ListPaymentsDto } from './list-payments.dto';
import { ListTaxInvoicesDto } from './list-tax-invoices.dto';

/** Each list's own query plus the export options (plan 27, B2.1). No `ids`: these lists have no row selection. */
export class ExportBillingCyclesDto extends ListBillingCyclesDto {
  @ExportFormatField()
  format: ExportFormat = 'csv';

  @ExportColumnsField(BILLING_CYCLE_EXPORT_KEYS)
  columns?: string[];

  @ExportIdsRefused()
  ids?: string[];
}

export class ExportPaymentsDto extends ListPaymentsDto {
  @ExportFormatField()
  format: ExportFormat = 'csv';

  @ExportColumnsField(PAYMENT_EXPORT_KEYS)
  columns?: string[];

  @ExportIdsRefused()
  ids?: string[];
}

export class ExportTaxInvoicesDto extends ListTaxInvoicesDto {
  @ExportFormatField()
  format: ExportFormat = 'csv';

  @ExportColumnsField(TAX_INVOICE_EXPORT_KEYS)
  columns?: string[];

  @ExportIdsRefused()
  ids?: string[];
}
