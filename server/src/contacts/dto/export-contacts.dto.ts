import type { ExportFormat } from '../../common/constants';
import {
  ExportColumnsField,
  ExportFormatField,
  ExportIdsField,
} from '../../common/export/export-options';
import { CONTACT_EXPORT_KEYS } from '../contact-export.columns';
import { ListContactsDto } from './list-contacts.dto';

/** The list's own query plus the export options (plan 27, B2.1). */
export class ExportContactsDto extends ListContactsDto {
  @ExportFormatField()
  format: ExportFormat = 'csv';

  @ExportColumnsField(CONTACT_EXPORT_KEYS)
  columns?: string[];

  @ExportIdsField()
  ids?: string[];
}
