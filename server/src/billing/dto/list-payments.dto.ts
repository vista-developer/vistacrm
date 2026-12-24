import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsInt,
  IsISO8601,
  IsOptional,
  IsUUID,
  Matches,
  Max,
  Min,
} from 'class-validator';
import { MAX_LIST_FILTER_ITEMS, toList } from '../../common/transforms';
import { IsNotBefore } from '../../common/validators/is-not-before.decorator';

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const MSG_DATE = 'Enter a valid date';
export const MSG_PAID_ORDER = 'Choose a date on or after the first date';
const MSG_CURRENCY = 'Choose a valid currency';

/** The filters of the payments list and of its summary (plan 26 A2.4.3). */
export class PaymentFiltersDto {
  /** First company day the money arrived. */
  @IsOptional()
  @Matches(DATE_PATTERN, { message: MSG_DATE })
  @IsISO8601({ strict: true }, { message: MSG_DATE })
  paidFrom?: string;

  /** Last company day, inclusive. */
  @IsOptional()
  @Matches(DATE_PATTERN, { message: MSG_DATE })
  @IsISO8601({ strict: true }, { message: MSG_DATE })
  @IsNotBefore('paidFrom', { message: MSG_PAID_ORDER })
  paidTo?: string;

  @IsOptional()
  @Transform(toList)
  @IsArray()
  @ArrayMaxSize(MAX_LIST_FILTER_ITEMS)
  @Matches(/^[A-Z]{3}$/, { each: true, message: MSG_CURRENCY })
  currencies?: string[];

  /** Companies (the deal's client). Only narrows: it is ANDed with the reader's scope. */
  @IsOptional()
  @Transform(toList)
  @IsArray()
  @ArrayMaxSize(MAX_LIST_FILTER_ITEMS)
  @IsUUID('4', { each: true })
  accountIds?: string[];

  /** Deal owners. Only narrows: it is ANDed with the reader's scope. */
  @IsOptional()
  @Transform(toList)
  @IsArray()
  @ArrayMaxSize(MAX_LIST_FILTER_ITEMS)
  @IsUUID('4', { each: true })
  ownerIds?: string[];
}

/** Paged, newest money first (`paidOn desc, createdAt desc, id asc`). */
export class ListPaymentsDto extends PaymentFiltersDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit: number = 25;
}
