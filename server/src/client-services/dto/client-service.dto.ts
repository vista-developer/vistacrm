import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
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
  ValidateIf,
} from 'class-validator';
import {
  SERVICE_DUE_DAYS_MAX,
  SERVICE_DUE_MONTHS_MAX,
} from '../../common/constants';
import {
  MAX_LIST_FILTER_ITEMS,
  lowerCaseId,
  toList,
  trimString,
} from '../../common/transforms';
import {
  BillingInterval,
  ClientServiceStatus,
} from '../../generated/prisma/client';

export const DATE_MESSAGE = 'Enter a valid date';
export const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/** A value that is sent: neither left out nor null. */
export const isSent = (_object: unknown, value: unknown): boolean =>
  value !== undefined && value !== null;

export const CLIENT_SERVICE_SORTS = [
  'service',
  'nextDue',
  'createdAt',
] as const;
export type ClientServiceSort = (typeof CLIENT_SERVICE_SORTS)[number];

/** The literal that stands for "Not assigned" in the assignee filter. */
export const NOT_ASSIGNED = 'none';

export class ListClientServicesDto {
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
  @Transform(toList)
  @IsArray()
  @ArrayMaxSize(MAX_LIST_FILTER_ITEMS)
  @IsUUID('4', { each: true })
  accountIds?: string[];

  @IsOptional()
  @Transform(toList)
  @IsArray()
  @ArrayMaxSize(MAX_LIST_FILTER_ITEMS)
  @IsEnum(ClientServiceStatus, { each: true })
  statuses?: ClientServiceStatus[];

  /** Person ids, or `none` for "Not assigned". */
  @IsOptional()
  @Transform(toList)
  @IsArray()
  @ArrayMaxSize(MAX_LIST_FILTER_ITEMS)
  @Matches(
    /^(none|[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})$/i,
    { each: true, message: 'Choose people or Not assigned' },
  )
  assigneeIds?: string[];

  @IsOptional()
  @Transform(toList)
  @IsArray()
  @ArrayMaxSize(MAX_LIST_FILTER_ITEMS)
  @IsUUID('4', { each: true })
  serviceIds?: string[];

  @IsOptional()
  @IsIn(CLIENT_SERVICE_SORTS)
  sort: ClientServiceSort = 'service';

  @IsOptional()
  @IsIn(['asc', 'desc'])
  order: 'asc' | 'desc' = 'asc';
}

export class ClientServiceAssigneesDto {
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(120)
  search?: string;

  @IsOptional()
  @IsUUID('4')
  excludeId?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit: number = 20;
}

/** Add a service to an active client. Both or neither of the due rule. */
export class AddClientServiceDto {
  @Transform(lowerCaseId)
  @IsUUID('4')
  accountId!: string;

  @Transform(lowerCaseId)
  @IsUUID('4')
  serviceId!: string;

  @IsEnum(BillingInterval)
  frequency!: BillingInterval;

  @Matches(DATE_PATTERN, { message: DATE_MESSAGE })
  @IsISO8601({ strict: true }, { message: DATE_MESSAGE })
  startDate!: string;

  @Transform(lowerCaseId)
  @IsUUID('4')
  assigneeId!: string;

  @ValidateIf(isSent)
  @IsInt()
  @Min(0)
  @Max(SERVICE_DUE_MONTHS_MAX)
  dueMonthsAfter?: number;

  @ValidateIf(isSent)
  @IsInt()
  @Min(0)
  @Max(SERVICE_DUE_DAYS_MAX)
  dueDaysAfter?: number;
}

/**
 * At least one field. A due rule is both numbers, both null (back to the
 * catalog rule) or both left out; the service checks the pair.
 */
export class UpdateClientServiceDto {
  @IsOptional()
  @IsEnum(BillingInterval)
  frequency?: BillingInterval;

  @IsOptional()
  @Matches(DATE_PATTERN, { message: DATE_MESSAGE })
  @IsISO8601({ strict: true }, { message: DATE_MESSAGE })
  applyFrom?: string;

  @ValidateIf(isSent)
  @IsInt()
  @Min(0)
  @Max(SERVICE_DUE_MONTHS_MAX)
  dueMonthsAfter?: number | null;

  @ValidateIf(isSent)
  @IsInt()
  @Min(0)
  @Max(SERVICE_DUE_DAYS_MAX)
  dueDaysAfter?: number | null;
}

export class AssignClientServiceDto {
  @Transform(lowerCaseId)
  @IsUUID('4')
  assigneeId!: string;

  @IsBoolean()
  moveOpenWork!: boolean;
}

export class ResumeClientServiceDto {
  @Matches(DATE_PATTERN, { message: DATE_MESSAGE })
  @IsISO8601({ strict: true }, { message: DATE_MESSAGE })
  continueFrom!: string;
}

export class EndClientServiceDto {
  @Matches(DATE_PATTERN, { message: DATE_MESSAGE })
  @IsISO8601({ strict: true }, { message: DATE_MESSAGE })
  endDate!: string;
}
