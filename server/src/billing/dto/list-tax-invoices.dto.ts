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
export const MSG_ISSUED_ORDER = 'Choose a date on or after the first date';
const MSG_CURRENCY = 'Choose a valid currency';

/** The filters of the tax invoices list and of its summary (plan 26 B, BQ1). */
export class TaxInvoiceFiltersDto {
  /** First company day an invoice was issued. */
  @IsOptional()
  @Matches(DATE_PATTERN, { message: MSG_DATE })
  @IsISO8601({ strict: true }, { message: MSG_DATE })
  issuedFrom?: string;

  /** Last company day, inclusive. */
  @IsOptional()
  @Matches(DATE_PATTERN, { message: MSG_DATE })
  @IsISO8601({ strict: true }, { message: MSG_DATE })
  @IsNotBefore('issuedFrom', { message: MSG_ISSUED_ORDER })
  issuedTo?: string;

  @IsOptional()
  @Transform(toList)
  @IsArray()
  @ArrayMaxSize(MAX_LIST_FILTER_ITEMS)
  @Matches(/^[A-Z]{3}$/, { each: true, message: MSG_CURRENCY })
  currencies?: string[];

  /** Deal owners. Only narrows: it is ANDed with the reader's scope. */
  @IsOptional()
  @Transform(toList)
  @IsArray()
  @ArrayMaxSize(MAX_LIST_FILTER_ITEMS)
  @IsUUID('4', { each: true })
  ownerIds?: string[];

  /** Companies (the deal's client). Only narrows. */
  @IsOptional()
  @Transform(toList)
  @IsArray()
  @ArrayMaxSize(MAX_LIST_FILTER_ITEMS)
  @IsUUID('4', { each: true })
  accountIds?: string[];
}

/** Paged, newest first (`issueDate desc, createdAt desc, id asc`). */
export class ListTaxInvoicesDto extends TaxInvoiceFiltersDto {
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
