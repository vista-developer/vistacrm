import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsEnum,
  IsIn,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
} from 'class-validator';
import {
  SERVICE_BOARD_LIMITS,
  SERVICE_OUTCOMES,
  type ServiceOutcome,
  SERVICE_NOTE_MAX,
  SERVICE_REASON_MAX,
  SERVICE_REFERENCE_MAX,
  TIMELINE_DEFAULT_LIMIT,
  TIMELINE_MAX_LIMIT,
} from '../../common/constants';
import {
  MAX_LIST_FILTER_ITEMS,
  emptyToNull,
  lowerCaseId,
  toList,
  trimString,
} from '../../common/transforms';
import { IsNotBefore } from '../../common/validators/is-not-before.decorator';
import { ServiceCycleStatus } from '../../generated/prisma/client';
import { DUE_FILTERS, type DueFilter } from '../service-cycle-rules';
import { DATE_MESSAGE, DATE_PATTERN, isSent } from './client-service.dto';

const MSG_DUE_ORDER = 'Choose a date on or after the first date';

export const CYCLE_SORTS = [
  'dueDate',
  'periodStart',
  'client',
  'service',
  'updatedAt',
] as const;
export type CycleSort = (typeof CYCLE_SORTS)[number];

/** The filters the list, the board and the summary share. */
export class ServiceWorkFiltersDto {
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(200)
  search?: string;

  @IsOptional()
  @Transform(toList)
  @IsArray()
  @ArrayMaxSize(MAX_LIST_FILTER_ITEMS)
  @IsIn(DUE_FILTERS, { each: true })
  due?: DueFilter[];

  @IsOptional()
  @Transform(toList)
  @IsArray()
  @ArrayMaxSize(MAX_LIST_FILTER_ITEMS)
  @IsUUID('4', { each: true })
  assigneeIds?: string[];

  @IsOptional()
  @Transform(toList)
  @IsArray()
  @ArrayMaxSize(MAX_LIST_FILTER_ITEMS)
  @IsUUID('4', { each: true })
  serviceIds?: string[];

  @IsOptional()
  @Transform(toList)
  @IsArray()
  @ArrayMaxSize(MAX_LIST_FILTER_ITEMS)
  @IsUUID('4', { each: true })
  accountIds?: string[];

  /** First company day work is due (any status); with `dueTo`, work due between (plan 26 B). */
  @IsOptional()
  @Matches(DATE_PATTERN, { message: DATE_MESSAGE })
  @IsISO8601({ strict: true }, { message: DATE_MESSAGE })
  dueFrom?: string;

  /** Last company day, inclusive. */
  @IsOptional()
  @Matches(DATE_PATTERN, { message: DATE_MESSAGE })
  @IsISO8601({ strict: true }, { message: DATE_MESSAGE })
  @IsNotBefore('dueFrom', { message: MSG_DUE_ORDER })
  dueTo?: string;

  /** On time, done late, skipped, open or late now; the outcome decides the status (plan 26 B). */
  @IsOptional()
  @Transform(toList)
  @IsArray()
  @ArrayMaxSize(SERVICE_OUTCOMES.length)
  @IsIn(SERVICE_OUTCOMES, { each: true, message: 'Choose a valid outcome' })
  outcomes?: ServiceOutcome[];
}

export class ListServiceCyclesDto extends ServiceWorkFiltersDto {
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

  /** Left out: every status except Skipped. */
  @IsOptional()
  @Transform(toList)
  @IsArray()
  @ArrayMaxSize(MAX_LIST_FILTER_ITEMS)
  @IsEnum(ServiceCycleStatus, { each: true })
  statuses?: ServiceCycleStatus[];

  /** The client service sheet's work list. */
  @IsOptional()
  @Transform(toList)
  @IsArray()
  @ArrayMaxSize(MAX_LIST_FILTER_ITEMS)
  @IsUUID('4', { each: true })
  clientServiceIds?: string[];

  @IsOptional()
  @IsIn(CYCLE_SORTS)
  sort: CycleSort = 'dueDate';

  @IsOptional()
  @IsIn(['asc', 'desc'])
  order: 'asc' | 'desc' = 'asc';
}

export class ServiceBoardDto extends ServiceWorkFiltersDto {
  /** Per column. */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @IsIn(SERVICE_BOARD_LIMITS)
  limit: number = 25;
}

export class ServiceWorkHistoryDto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  cursor?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(TIMELINE_MAX_LIMIT)
  limit: number = TIMELINE_DEFAULT_LIMIT;
}

/** `completedOn` and `referenceNumber` are for Done, `skipReason` for Skipped; the service refuses them elsewhere. */
export class MoveServiceCycleDto {
  @IsEnum(ServiceCycleStatus)
  status!: ServiceCycleStatus;

  @ValidateIf(isSent)
  @Matches(DATE_PATTERN, { message: DATE_MESSAGE })
  @IsISO8601({ strict: true }, { message: DATE_MESSAGE })
  completedOn?: string;

  @ValidateIf(isSent)
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(SERVICE_REFERENCE_MAX)
  referenceNumber?: string | null;

  @ValidateIf(isSent)
  @Transform(trimString)
  @IsString()
  @MinLength(1)
  @MaxLength(SERVICE_REASON_MAX)
  skipReason?: string;
}

/** At least one field; null or empty clears. */
export class UpdateServiceCycleDto {
  @ValidateIf(isSent)
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(SERVICE_NOTE_MAX)
  note?: string | null;

  @ValidateIf(isSent)
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(SERVICE_REFERENCE_MAX)
  referenceNumber?: string | null;
}

export class AssignServiceCycleDto {
  @Transform(lowerCaseId)
  @IsUUID('4')
  assigneeId!: string;
}

export class ChangeDueDateDto {
  @Matches(DATE_PATTERN, { message: DATE_MESSAGE })
  @IsISO8601({ strict: true }, { message: DATE_MESSAGE })
  dueDate!: string;

  /** Kept in the audit row only. */
  @Transform(trimString)
  @IsString()
  @MinLength(1)
  @MaxLength(SERVICE_REASON_MAX)
  reason!: string;
}
