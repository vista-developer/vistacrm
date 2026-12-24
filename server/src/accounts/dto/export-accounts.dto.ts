import type { ExportFormat } from '../../common/constants';
import {
  ExportColumnsField,
  ExportFormatField,
  ExportIdsField,
} from '../../common/export/export-options';
import { ACCOUNT_EXPORT_KEYS } from '../account-export.columns';
import { ListAccountsDto } from './list-accounts.dto';

/** The list's own query plus the export options (plan 27, B2.1). */
export class ExportAccountsDto extends ListAccountsDto {
  @ExportFormatField()
  format: ExportFormat = 'csv';

  @ExportColumnsField(ACCOUNT_EXPORT_KEYS)
  columns?: string[];

  @ExportIdsField()
  ids?: string[];
}
