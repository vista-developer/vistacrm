import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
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
  toBool,
  toList,
  trimString,
} from '../../common/transforms';

export const CONTACT_SORTS = [
  'name',
  '-name',
  'updatedAt',
  '-updatedAt',
  'createdAt',
  '-createdAt',
  'role',
] as const;
export type ContactSort = (typeof CONTACT_SORTS)[number];

export const CONTACT_ROLE_FILTERS = ['PRIMARY', 'BILLING'] as const;
export type ContactRoleFilter = (typeof CONTACT_ROLE_FILTERS)[number];

export class ListContactsDto {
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
  @IsUUID('4', { each: true })
  accountIds?: string[];

  /** Contacts with no company at all. Combined with accountIds as an OR. */
  @IsOptional()
  @Transform(toBool)
  @IsBoolean()
  noAccount?: boolean;

  @IsOptional()
  @Transform(toList)
  @IsArray()
  @ArrayMaxSize(MAX_LIST_FILTER_ITEMS)
  @IsIn(CONTACT_ROLE_FILTERS, { each: true })
  roles?: ContactRoleFilter[];

  @IsOptional()
  @Transform(toBool)
  @IsBoolean()
  archived: boolean = false;

  @IsOptional()
  @IsIn(CONTACT_SORTS)
  sort: ContactSort = 'name';
}
