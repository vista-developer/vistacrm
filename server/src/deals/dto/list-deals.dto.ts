import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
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
import { DEAL_BOARD_LIMITS } from '../../common/constants';
import {
  MAX_LIST_FILTER_ITEMS,
  lowerCaseIds,
  toBool,
  toList,
  trimString,
} from '../../common/transforms';
import { DealLostReason } from '../../generated/prisma/client';

export const DEAL_SORTS = [
  'title',
  '-title',
  'expectedCloseDate',
  '-expectedCloseDate',
  'createdAt',
  '-createdAt',
  'updatedAt',
  '-updatedAt',
] as const;
export type DealSort = (typeof DEAL_SORTS)[number];

function toLowerList(params: { value: unknown }): unknown {
  return lowerCaseIds({ value: toList(params) });
}

/** Filters shared by the list and the board. No sort by value: it would mix currencies and periods. */
export class DealFiltersDto {
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(120)
  search?: string;

  @IsOptional()
  @Transform(toLowerList)
  @IsArray()
  @ArrayMaxSize(MAX_LIST_FILTER_ITEMS)
  @IsUUID('4', { each: true })
  stageIds?: string[];

  @IsOptional()
  @Transform(toLowerList)
  @IsArray()
  @ArrayMaxSize(MAX_LIST_FILTER_ITEMS)
  @IsUUID('4', { each: true })
  ownerIds?: string[];

  @IsOptional()
  @Transform(toLowerList)
  @IsArray()
  @ArrayMaxSize(MAX_LIST_FILTER_ITEMS)
  @IsUUID('4', { each: true })
  accountIds?: string[];

  @IsOptional()
  @Transform(toLowerList)
  @IsArray()
  @ArrayMaxSize(MAX_LIST_FILTER_ITEMS)
  @IsUUID('4', { each: true })
  tagIds?: string[];

  /** First company day a deal was created; the range is checked in the service. */
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'Enter a valid date' })
  createdFrom?: string;

  /** Last company day a deal was created, inclusive. */
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'Enter a valid date' })
  createdTo?: string;

  /** First company day a deal was closed (won or lost); the range is checked in the service. */
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'Enter a valid date' })
  closedFrom?: string;

  /** Last company day a deal was closed, inclusive. */
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'Enter a valid date' })
  closedTo?: string;

  @IsOptional()
  @Transform(toList)
  @IsArray()
  @ArrayMaxSize(10)
  @IsEnum(DealLostReason, {
    each: true,
    message: 'Choose a valid lost reason',
  })
  lostReasons?: DealLostReason[];

  @IsOptional()
  @Transform(toBool)
  @IsBoolean()
  archived: boolean = false;

  @IsOptional()
  @IsIn(DEAL_SORTS)
  sort: DealSort = '-createdAt';
}

export class ListDealsDto extends DealFiltersDto {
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

export class DealBoardDto extends DealFiltersDto {
  /** Applies to every column. */
  @IsOptional()
  @Type(() => Number)
  @IsIn(DEAL_BOARD_LIMITS)
  limit: number = 25;
}
