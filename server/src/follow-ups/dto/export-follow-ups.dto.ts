import type { ExportFormat } from '../../common/constants';
import {
  ExportColumnsField,
  ExportFormatField,
  ExportIdsRefused,
} from '../../common/export/export-options';
import { FOLLOW_UP_EXPORT_KEYS } from '../follow-up-export.columns';
import { ListFollowUpsDto } from './follow-up-fields.dto';

/** The list's own query plus the export options (plan 27, B2.1). No `ids`: this list has no row selection. */
export class ExportFollowUpsDto extends ListFollowUpsDto {
  @ExportFormatField()
  format: ExportFormat = 'csv';

  @ExportColumnsField(FOLLOW_UP_EXPORT_KEYS)
  columns?: string[];

  @ExportIdsRefused()
  ids?: string[];
}
