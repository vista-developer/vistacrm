import {
  ExportColumnsField,
  ExportFormatField,
  ExportIdsField,
} from '../../common/export/export-options';
import type { ExportFormat } from '../../common/constants';
import { LEAD_EXPORT_KEYS } from '../lead-export.columns';
import { ListLeadsDto } from './list-leads.dto';

/** The list's own query plus the export options (plan 27, B2.1). */
export class ExportLeadsDto extends ListLeadsDto {
  @ExportFormatField()
  format: ExportFormat = 'csv';

  @ExportColumnsField(LEAD_EXPORT_KEYS)
  columns?: string[];

  @ExportIdsField()
  ids?: string[];
}
