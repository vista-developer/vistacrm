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
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { ACCOUNT_INDUSTRIES } from '../../common/constants';
import { AccountStatus } from '../../generated/prisma/client';
import {
  MAX_LIST_FILTER_ITEMS,
  toBool,
  toList,
  trimString,
} from '../../common/transforms';

export const ACCOUNT_SORTS = [
  'name',
  '-name',
  'updatedAt',
  '-updatedAt',
  'createdAt',
  '-createdAt',
] as const;
export type AccountSort = (typeof ACCOUNT_SORTS)[number];

export class ListAccountsDto {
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

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(120)
  search?: string;

  @IsOptional()
  @Transform(toList)
  @IsArray()
  @ArrayMaxSize(MAX_LIST_FILTER_ITEMS)
  @IsEnum(AccountStatus, { each: true })
  statuses?: AccountStatus[];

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
  @IsUUID('4', { each: true })
  tagIds?: string[];

  @IsOptional()
  @Transform(toList)
  @IsArray()
  @ArrayMaxSize(MAX_LIST_FILTER_ITEMS)
  @IsIn(ACCOUNT_INDUSTRIES, { each: true })
  industries?: string[];

  @IsOptional()
  @Transform(toBool)
  @IsBoolean()
  archived: boolean = false;

  @IsOptional()
  @IsIn(ACCOUNT_SORTS)
  sort: AccountSort = 'name';
}
