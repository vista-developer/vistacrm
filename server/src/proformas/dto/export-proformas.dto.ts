import type { ExportFormat } from '../../common/constants';
import {
  ExportColumnsField,
  ExportFormatField,
  ExportIdsRefused,
} from '../../common/export/export-options';
import { PROFORMA_EXPORT_KEYS } from '../proforma-export.columns';
import { ListProformasDto } from './list-proformas.dto';

/** The list's own query plus the export options (plan 27, B2.1). No `ids`: this list has no row selection. */
export class ExportProformasDto extends ListProformasDto {
  @ExportFormatField()
  format: ExportFormat = 'csv';

  @ExportColumnsField(PROFORMA_EXPORT_KEYS)
  columns?: string[];

  @ExportIdsRefused()
  ids?: string[];
}
