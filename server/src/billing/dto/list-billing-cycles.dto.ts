import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import {
  MAX_LIST_FILTER_ITEMS,
  toList,
  trimString,
} from '../../common/transforms';
import { BillingInterval } from '../../generated/prisma/client';

export const CYCLE_SORTS = [
  'dueDate',
  'amount',
  'outstanding',
  'company',
] as const;
export type CycleSort = (typeof CYCLE_SORTS)[number];

export const CYCLE_STATUS_FILTERS = [
  'UNPAID',
  'PARTIAL',
  'PAID',
  'WAIVED',
] as const;
export type CycleStatusFilter = (typeof CYCLE_STATUS_FILTERS)[number];

/** The last four are the receivables ageing's late buckets (plan 26 B). */
export const DUE_FILTERS = [
  'OVERDUE',
  'NEXT_30_DAYS',
  'LATER',
  'LATE_1_30',
  'LATE_31_60',
  'LATE_61_90',
  'LATE_OVER_90',
] as const;
export type DueFilter = (typeof DUE_FILTERS)[number];

export const TAX_INVOICE_FILTERS = ['WITH', 'WITHOUT'] as const;
export type TaxInvoiceFilter = (typeof TAX_INVOICE_FILTERS)[number];

/** The filters of the list and of the summary (the summary ignores paging and sort). */
export class ListBillingCyclesDto {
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

  /** Company name, deal title, proforma number or tax invoice number. */
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(200)
  search?: string;

  @IsOptional()
  @IsIn(CYCLE_SORTS)
  sort: CycleSort = 'dueDate';

  @IsOptional()
  @IsIn(['asc', 'desc'])
  order: 'asc' | 'desc' = 'asc';

  @IsOptional()
  @Transform(toList)
  @IsArray()
  @ArrayMaxSize(MAX_LIST_FILTER_ITEMS)
  @IsIn(CYCLE_STATUS_FILTERS, { each: true })
  statuses?: CycleStatusFilter[];

  @IsOptional()
  @Transform(toList)
  @IsArray()
  @ArrayMaxSize(MAX_LIST_FILTER_ITEMS)
  @IsIn(DUE_FILTERS, {
    each: true,
    message: 'Choose a valid due date filter',
  })
  due?: DueFilter[];

  @IsOptional()
  @Transform(toList)
  @IsArray()
  @ArrayMaxSize(MAX_LIST_FILTER_ITEMS)
  @IsUUID('4', { each: true })
  accountIds?: string[];

  /** Currencies of the period (plan 26 B). */
  @IsOptional()
  @Transform(toList)
  @IsArray()
  @ArrayMaxSize(MAX_LIST_FILTER_ITEMS)
  @Matches(/^[A-Z]{3}$/, { each: true, message: 'Choose a valid currency' })
  currencies?: string[];

  @IsOptional()
  @Transform(toList)
  @IsArray()
  @ArrayMaxSize(MAX_LIST_FILTER_ITEMS)
  @IsUUID('4', { each: true })
  ownerIds?: string[];

  @IsOptional()
  @Transform(toList)
  @IsArray()
  @ArrayMaxSize(MAX_LIST_FILTER_ITEMS)
  @IsEnum(BillingInterval, { each: true })
  intervals?: BillingInterval[];

  @IsOptional()
  @Transform(toList)
  @IsArray()
  @ArrayMaxSize(2)
  @IsIn(TAX_INVOICE_FILTERS, { each: true })
  taxInvoice?: TaxInvoiceFilter[];
}

/** The filters alone, with no paging or sort: what a summary needs. */
export type BillingCycleFilters = Omit<
  ListBillingCyclesDto,
  'page' | 'limit' | 'sort' | 'order'
>;

/** Paging only (the waiting payments). */
export class ListWaitingPaymentsDto {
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
