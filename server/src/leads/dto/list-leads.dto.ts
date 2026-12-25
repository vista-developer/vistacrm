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
  Matches,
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
import { LeadStatus } from '../../generated/prisma/client';

export const LEAD_SORTS = [
  'name',
  '-name',
  'createdAt',
  '-createdAt',
  'updatedAt',
  '-updatedAt',
  'nextFollowUpAt',
  '-nextFollowUpAt',
] as const;
export type LeadSort = (typeof LEAD_SORTS)[number];

export const LEAD_FOLLOW_UP_FILTERS = [
  'OVERDUE',
  'TODAY',
  'UPCOMING',
  'NONE',
] as const;
export type LeadFollowUpFilter = (typeof LEAD_FOLLOW_UP_FILTERS)[number];

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

const LEAD_STATUS_VALUES: readonly LeadStatus[] = Object.values(LeadStatus);

export class ListLeadsDto {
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
  sourceIds?: string[];

  @IsOptional()
  @Transform(toList)
  @IsArray()
  @ArrayMaxSize(MAX_LIST_FILTER_ITEMS)
  @IsIn(LEAD_STATUS_VALUES, { each: true })
  statuses?: LeadStatus[];

  @IsOptional()
  @Transform(toList)
  @IsArray()
  @ArrayMaxSize(MAX_LIST_FILTER_ITEMS)
  @IsIn(LEAD_FOLLOW_UP_FILTERS, { each: true })
  followUps?: LeadFollowUpFilter[];

  /** First day (company date) a lead was added; the range is checked in the service. */
  @IsOptional()
  @Matches(DATE_PATTERN, { message: 'Enter a valid date' })
  createdFrom?: string;

  /** Last day (company date) a lead was added, inclusive. */
  @IsOptional()
  @Matches(DATE_PATTERN, { message: 'Enter a valid date' })
  createdTo?: string;

  /** Plan 28: only automatic leads waiting to be assigned. */
  @IsOptional()
  @IsIn(['true'])
  needsAssigning?: 'true';

  @IsOptional()
  @Transform(toBool)
  @IsBoolean()
  archived: boolean = false;

  @IsOptional()
  @IsIn(LEAD_SORTS)
  sort: LeadSort = '-createdAt';
}
