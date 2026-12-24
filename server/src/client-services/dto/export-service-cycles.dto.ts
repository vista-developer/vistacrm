import type { ExportFormat } from '../../common/constants';
import {
  ExportColumnsField,
  ExportFormatField,
  ExportIdsRefused,
} from '../../common/export/export-options';
import { SERVICE_CYCLE_EXPORT_KEYS } from '../service-cycle-export.columns';
import { ListServiceCyclesDto } from './service-cycle.dto';

/** The list's own query plus the export options (plan 27, B2.1). No `ids`: this list has no row selection. */
export class ExportServiceCyclesDto extends ListServiceCyclesDto {
  @ExportFormatField()
  format: ExportFormat = 'csv';

  @ExportColumnsField(SERVICE_CYCLE_EXPORT_KEYS)
  columns?: string[];

  @ExportIdsRefused()
  ids?: string[];
}
