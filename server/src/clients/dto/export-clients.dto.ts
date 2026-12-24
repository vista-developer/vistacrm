import type { ExportFormat } from '../../common/constants';
import {
  ExportColumnsField,
  ExportFormatField,
  ExportIdsRefused,
} from '../../common/export/export-options';
import { CLIENT_EXPORT_KEYS } from '../client-export.columns';
import { ListClientsDto } from './list-clients.dto';

/** The list's own query plus the export options (plan 27, B2.1). No `ids`: this list has no row selection. */
export class ExportClientsDto extends ListClientsDto {
  @ExportFormatField()
  format: ExportFormat = 'csv';

  @ExportColumnsField(CLIENT_EXPORT_KEYS)
  columns?: string[];

  @ExportIdsRefused()
  ids?: string[];
}
