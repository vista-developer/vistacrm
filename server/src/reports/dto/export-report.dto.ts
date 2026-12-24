import { IsIn, IsString } from 'class-validator';
import {
  ExportColumnsField,
  ExportFormatField,
  ExportIdsRefused,
} from '../../common/export/export-options';
import type { ExportFormat } from '../../common/constants';
import {
  MONEY_COLUMN_KEYS,
  MONEY_TABLE_KEYS,
  SALES_COLUMN_KEYS,
  SALES_TABLE_KEYS,
  SERVICE_WORK_COLUMN_KEYS,
  SERVICE_WORK_TABLE_KEYS,
} from '../report-export.columns';
import {
  MoneyReportDto,
  SalesReportDto,
  ServiceWorkReportDto,
} from './report.dto';

const MSG_TABLE = 'Choose a valid table to export';

/**
 * Report exports take the report's own filters plus the table to export
 * (plan 27, B2.2). A report row is not a record, so there is no `ids`.
 */
export class ExportSalesReportDto extends SalesReportDto {
  @IsString({ message: MSG_TABLE })
  @IsIn(SALES_TABLE_KEYS, { message: MSG_TABLE })
  table!: string;

  @ExportFormatField()
  format?: ExportFormat;

  @ExportIdsRefused()
  ids?: string[];

  @ExportColumnsField(SALES_COLUMN_KEYS)
  columns?: string[];
}

export class ExportMoneyReportDto extends MoneyReportDto {
  @IsString({ message: MSG_TABLE })
  @IsIn(MONEY_TABLE_KEYS, { message: MSG_TABLE })
  table!: string;

  @ExportFormatField()
  format?: ExportFormat;

  @ExportIdsRefused()
  ids?: string[];

  @ExportColumnsField(MONEY_COLUMN_KEYS)
  columns?: string[];
}

export class ExportServiceWorkReportDto extends ServiceWorkReportDto {
  @IsString({ message: MSG_TABLE })
  @IsIn(SERVICE_WORK_TABLE_KEYS, { message: MSG_TABLE })
  table!: string;

  @ExportFormatField()
  format?: ExportFormat;

  @ExportIdsRefused()
  ids?: string[];

  @ExportColumnsField(SERVICE_WORK_COLUMN_KEYS)
  columns?: string[];
}
