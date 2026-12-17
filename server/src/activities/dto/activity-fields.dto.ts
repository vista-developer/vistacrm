import { Transform, Type } from 'class-transformer';
import {
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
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
  ACTIVITY_SUBJECT_MAX_LENGTH,
  NOTE_MAX_LENGTH,
  REASSIGN_ENTITIES,
  TIMELINE_DEFAULT_LIMIT,
  TIMELINE_MAX_LIMIT,
  type ReassignEntity,
} from '../../common/constants';
import { collapseToNull, trimString } from '../../common/transforms';
import { ActivityType } from '../../generated/prisma/client';
import { CURSOR_PATTERN } from '../../common/timeline-page';

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

export const TIMELINE_SHOWS = ['ALL', 'ACTIVITIES'] as const;
export type TimelineShow = (typeof TIMELINE_SHOWS)[number];

function lowerCaseUuid({ value }: { value: unknown }): unknown {
  return typeof value === 'string' ? value.toLowerCase() : value;
}

export class TimelineQueryDto {
  @IsOptional()
  @IsIn(TIMELINE_SHOWS)
  show: TimelineShow = 'ALL';

  @IsOptional()
  @IsString()
  @Matches(CURSOR_PATTERN, {
    message: 'This list changed. Reload and try again',
  })
  cursor?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(TIMELINE_MAX_LIMIT)
  limit: number = TIMELINE_DEFAULT_LIMIT;
}

/** Line breaks are kept; only the ends are trimmed. */
export class CreateActivityDto {
  @IsIn(REASSIGN_ENTITIES)
  entity!: ReassignEntity;

  @Transform(lowerCaseUuid)
  @IsUUID('4')
  recordId!: string;

  @IsEnum(ActivityType)
  type!: ActivityType;

  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(NOTE_MAX_LENGTH)
  body!: string;

  @IsOptional()
  @Transform(collapseToNull)
  @IsString()
  @MaxLength(ACTIVITY_SUBJECT_MAX_LENGTH)
  subject?: string | null;

  @ValidateIf((_object, value) => value !== undefined)
  @Matches(DATE_PATTERN, { message: 'Enter a valid date' })
  date?: string;

  @ValidateIf((_object, value) => value !== undefined)
  @Matches(TIME_PATTERN, { message: 'Enter a valid time' })
  time?: string;
}

/** Type and record can never change. Only `subject` may be cleared with null. */
export class UpdateActivityDto {
  @ValidateIf((_object, value) => value !== undefined)
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(NOTE_MAX_LENGTH)
  body?: string;

  @IsOptional()
  @Transform(collapseToNull)
  @IsString()
  @MaxLength(ACTIVITY_SUBJECT_MAX_LENGTH)
  subject?: string | null;

  @ValidateIf((_object, value) => value !== undefined)
  @Matches(DATE_PATTERN, { message: 'Enter a valid date' })
  date?: string;

  @ValidateIf((_object, value) => value !== undefined)
  @Matches(TIME_PATTERN, { message: 'Enter a valid time' })
  time?: string;
}
