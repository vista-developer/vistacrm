import type { ExportFormat } from '../../common/constants';
import {
  ExportColumnsField,
  ExportFormatField,
  ExportIdsRefused,
} from '../../common/export/export-options';
import { QUOTATION_EXPORT_KEYS } from '../quotation-export.columns';
import { ListQuotationsDto } from './list-quotations.dto';

/** The list's own query plus the export options (plan 27, B2.1). No `ids`: this list has no row selection. */
export class ExportQuotationsDto extends ListQuotationsDto {
  @ExportFormatField()
  format: ExportFormat = 'csv';

  @ExportColumnsField(QUOTATION_EXPORT_KEYS)
  columns?: string[];

  @ExportIdsRefused()
  ids?: string[];
}
