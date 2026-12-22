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
import { CLIENT_STATUSES, type ClientStatus } from '../client-status';

export const CLIENT_SORTS = ['name', 'startDate', 'createdAt'] as const;
export type ClientSort = (typeof CLIENT_SORTS)[number];

/** Same shape and limits as the companies list. */
export class ListClientsDto {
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

  /** Matches the company name and TRN. */
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(200)
  search?: string;

  @IsOptional()
  @IsIn(CLIENT_SORTS)
  sort: ClientSort = 'name';

  @IsOptional()
  @IsIn(['asc', 'desc'])
  order: 'asc' | 'desc' = 'asc';

  @IsOptional()
  @Transform(toList)
  @IsArray()
  @ArrayMaxSize(MAX_LIST_FILTER_ITEMS)
  @IsIn(CLIENT_STATUSES, { each: true })
  statuses?: ClientStatus[];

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
}
