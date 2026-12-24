import type { ExportFormat } from '../../common/constants';
import {
  ExportColumnsField,
  ExportFormatField,
  ExportIdsField,
} from '../../common/export/export-options';
import { DEAL_EXPORT_KEYS } from '../deal-export.columns';
import { ListDealsDto } from './list-deals.dto';

/** The list's own query plus the export options (plan 27, B2.1). */
export class ExportDealsDto extends ListDealsDto {
  @ExportFormatField()
  format: ExportFormat = 'csv';

  @ExportColumnsField(DEAL_EXPORT_KEYS)
  columns?: string[];

  @ExportIdsField()
  ids?: string[];
}
