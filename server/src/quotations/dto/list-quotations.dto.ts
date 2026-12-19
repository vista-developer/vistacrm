import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { QUOTATION_LIST_MAX_LIMIT } from '../../common/constants';
import {
  MAX_LIST_FILTER_ITEMS,
  lowerCaseIds,
  toList,
  trimString,
} from '../../common/transforms';
import { QuotationStatus } from '../../generated/prisma/client';

export const QUOTATION_SORTS = [
  'number',
  '-number',
  'createdAt',
  '-createdAt',
  'validUntil',
  '-validUntil',
  'sentAt',
  '-sentAt',
] as const;
export type QuotationSort = (typeof QUOTATION_SORTS)[number];

const STATUSES: readonly string[] = Object.values(QuotationStatus);

function toLowerList(params: { value: unknown }): unknown {
  return lowerCaseIds({ value: toList(params) });
}

/** No sort by total: it would mix currencies. */
export class ListQuotationsDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(QUOTATION_LIST_MAX_LIMIT)
  limit: number = 25;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(100)
  search?: string;

  @IsOptional()
  @Transform(toList)
  @IsArray()
  @ArrayMaxSize(STATUSES.length)
  @IsIn(STATUSES, { each: true })
  statuses?: QuotationStatus[];

  /** The deal owner. */
  @IsOptional()
  @Transform(toLowerList)
  @IsArray()
  @ArrayMaxSize(MAX_LIST_FILTER_ITEMS)
  @IsUUID('4', { each: true })
  ownerIds?: string[];

  /** LATEST: one row per deal, its highest version. */
  @IsOptional()
  @IsIn(['LATEST', 'ALL'])
  versions: 'LATEST' | 'ALL' = 'LATEST';

  /** SENT with a valid-until date from today to today plus this many days. */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(90)
  expiringWithinDays?: number;

  @IsOptional()
  @IsIn(QUOTATION_SORTS)
  sort: QuotationSort = '-createdAt';
}
