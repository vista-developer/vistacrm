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
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import {
  FOLLOW_UP_CARD_DEFAULT_LIMIT,
  FOLLOW_UP_TITLE_MAX_LENGTH,
  NOTE_MAX_LENGTH,
  REASSIGN_ENTITIES,
  type ReassignEntity,
} from '../../common/constants';
import {
  FOLLOW_UP_DUE_FILTERS,
  type FollowUpDue,
} from '../follow-up-due-filter';
import {
  collapseToNull,
  emptyToNull,
  MAX_LIST_FILTER_ITEMS,
  toList,
  trimString,
} from '../../common/transforms';
import { FollowUpOutcome, FollowUpType } from '../../generated/prisma/client';

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

export const FOLLOW_UP_VIEWS = ['DUE', 'UPCOMING', 'DONE', 'ALL'] as const;
export type FollowUpView = (typeof FOLLOW_UP_VIEWS)[number];
export const FOLLOW_UP_SORTS = [
  'dueAt',
  '-dueAt',
  'closedAt',
  '-closedAt',
] as const;
export type FollowUpSort = (typeof FOLLOW_UP_SORTS)[number];
export const RECORD_FOLLOW_UP_STATUSES = ['OPEN', 'CLOSED'] as const;
export type RecordFollowUpStatus = (typeof RECORD_FOLLOW_UP_STATUSES)[number];

const FOLLOW_UP_TYPE_VALUES: readonly FollowUpType[] =
  Object.values(FollowUpType);

function lowerCaseUuid({ value }: { value: unknown }): unknown {
  return typeof value === 'string' ? value.toLowerCase() : value;
}

export class ListFollowUpsDto {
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
  @IsIn(FOLLOW_UP_VIEWS)
  view: FollowUpView = 'DUE';

  /** Decides the rows when given (open and late, today or all open); `view` is then not used. */
  @IsOptional()
  @IsIn(FOLLOW_UP_DUE_FILTERS, { message: 'Choose a valid due filter' })
  due?: FollowUpDue;

  /** Company days on the due date, both included; ANDed with the view and `due`. */
  @IsOptional()
  @Matches(DATE_PATTERN, { message: 'Enter a valid date' })
  dueFrom?: string;

  @IsOptional()
  @Matches(DATE_PATTERN, { message: 'Enter a valid date' })
  dueTo?: string;

  @IsOptional()
  @Transform(toList)
  @IsArray()
  @ArrayMaxSize(MAX_LIST_FILTER_ITEMS)
  @IsIn(FOLLOW_UP_TYPE_VALUES, { each: true })
  types?: FollowUpType[];

  @IsOptional()
  @Transform(toList)
  @IsArray()
  @ArrayMaxSize(MAX_LIST_FILTER_ITEMS)
  @IsUUID('4', { each: true })
  assigneeIds?: string[];

  @IsOptional()
  @IsIn(FOLLOW_UP_SORTS)
  sort: FollowUpSort = 'dueAt';
}

export class RecordFollowUpsDto {
  @IsIn(REASSIGN_ENTITIES)
  entity!: ReassignEntity;

  @Transform(lowerCaseUuid)
  @IsUUID('4')
  recordId!: string;

  @IsOptional()
  @IsIn(RECORD_FOLLOW_UP_STATUSES)
  status: RecordFollowUpStatus = 'OPEN';

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit: number = FOLLOW_UP_CARD_DEFAULT_LIMIT;
}

export class FollowUpAssigneesDto {
  @IsIn(REASSIGN_ENTITIES)
  entity!: ReassignEntity;

  @Transform(lowerCaseUuid)
  @IsUUID('4')
  recordId!: string;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(120)
  search?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit: number = 20;
}

/** The when and what shared by a new follow-up and the "next" of finishing one. */
export class NextFollowUpDto {
  @IsEnum(FollowUpType)
  type!: FollowUpType;

  @IsOptional()
  @Transform(collapseToNull)
  @IsString()
  @MaxLength(FOLLOW_UP_TITLE_MAX_LENGTH)
  title?: string | null;

  @Matches(DATE_PATTERN, { message: 'Enter a valid date' })
  date!: string;

  @IsOptional()
  @Matches(TIME_PATTERN, { message: 'Enter a valid time' })
  time?: string | null;
}

export class CreateFollowUpDto extends NextFollowUpDto {
  @IsIn(REASSIGN_ENTITIES)
  entity!: ReassignEntity;

  @Transform(lowerCaseUuid)
  @IsUUID('4')
  recordId!: string;

  @IsOptional()
  @Transform(lowerCaseUuid)
  @IsUUID('4')
  assigneeId?: string;
}

/**
 * Every field optional; the record never changes. `time` only with `date`, and
 * `date` alone means all day.
 */
export class UpdateFollowUpDto {
  @IsOptional()
  @IsEnum(FollowUpType)
  type?: FollowUpType;

  @IsOptional()
  @Transform(collapseToNull)
  @IsString()
  @MaxLength(FOLLOW_UP_TITLE_MAX_LENGTH)
  title?: string | null;

  @ValidateIf((_object, value) => value !== undefined)
  @Matches(DATE_PATTERN, { message: 'Enter a valid date' })
  date?: string;

  @IsOptional()
  @Matches(TIME_PATTERN, { message: 'Enter a valid time' })
  time?: string | null;

  @IsOptional()
  @Transform(lowerCaseUuid)
  @IsUUID('4')
  assigneeId?: string;
}

export class CompleteFollowUpDto {
  @IsOptional()
  @IsEnum(FollowUpOutcome)
  outcome?: FollowUpOutcome;

  /** Line breaks are kept; only the ends are trimmed. */
  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(NOTE_MAX_LENGTH)
  body?: string | null;

  @IsOptional()
  @ValidateNested()
  @Type(() => NextFollowUpDto)
  next?: NextFollowUpDto;
}

export const FOLLOW_UP_STATUS_CHANGES = ['OPEN', 'CANCELLED'] as const;
export type FollowUpStatusChange = (typeof FOLLOW_UP_STATUS_CHANGES)[number];

export class FollowUpStatusDto {
  @IsIn(FOLLOW_UP_STATUS_CHANGES)
  status!: FollowUpStatusChange;
}
