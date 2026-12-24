import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsOptional,
  IsUUID,
  Matches,
} from 'class-validator';
import { MAX_LIST_FILTER_ITEMS, toList } from '../../common/transforms';

export const REPORT_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const MSG_DATE = 'Enter a valid date';

function toLowerList(params: { value: unknown }): unknown {
  const list = toList(params);
  return Array.isArray(list)
    ? list.map((id: unknown) =>
        typeof id === 'string' ? id.toLowerCase() : id,
      )
    : list;
}

/**
 * The period every report takes (plan 26 B.4.1). The shape is checked here;
 * that the dates are real, in order and at most a year apart is checked by the
 * pure `reportPeriod`, which names the field that is wrong.
 */
export class ReportPeriodDto {
  @Matches(REPORT_DATE_PATTERN, { message: MSG_DATE })
  from!: string;

  @Matches(REPORT_DATE_PATTERN, { message: MSG_DATE })
  to!: string;
}

export class SalesReportDto extends ReportPeriodDto {
  /** Lead and deal owners. */
  @IsOptional()
  @Transform(toLowerList)
  @IsArray()
  @ArrayMaxSize(MAX_LIST_FILTER_ITEMS)
  @IsUUID('4', { each: true })
  ownerIds?: string[];

  /** Lead sources; narrows the lead parts only. */
  @IsOptional()
  @Transform(toLowerList)
  @IsArray()
  @ArrayMaxSize(MAX_LIST_FILTER_ITEMS)
  @IsUUID('4', { each: true })
  sourceIds?: string[];
}

export class MoneyReportDto extends ReportPeriodDto {
  /** Deal owners. */
  @IsOptional()
  @Transform(toLowerList)
  @IsArray()
  @ArrayMaxSize(MAX_LIST_FILTER_ITEMS)
  @IsUUID('4', { each: true })
  ownerIds?: string[];
}

export class ServiceWorkReportDto extends ReportPeriodDto {
  @IsOptional()
  @Transform(toLowerList)
  @IsArray()
  @ArrayMaxSize(MAX_LIST_FILTER_ITEMS)
  @IsUUID('4', { each: true })
  assigneeIds?: string[];

  @IsOptional()
  @Transform(toLowerList)
  @IsArray()
  @ArrayMaxSize(MAX_LIST_FILTER_ITEMS)
  @IsUUID('4', { each: true })
  serviceIds?: string[];
}
