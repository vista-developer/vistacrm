import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayNotEmpty,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsUUID,
  Matches,
  Max,
  Min,
  ValidateIf,
} from 'class-validator';
import {
  PAYMENT_REMINDER_LAST_DAY,
  REMINDER_DAYS_LIST_MAX,
  REMINDER_MINUTES_BEFORE,
  REMINDER_SERVICE_FILTER_MAX,
} from '../../common/constants';
import {
  ReminderChannel,
  ReminderRecipientRole,
  ReminderSubject,
  ReminderTiming,
} from '../../generated/prisma/client';

const SEND_TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;
const DEFINED = (_object: unknown, value: unknown): boolean =>
  value !== undefined;

export class ListReminderRulesDto {
  @IsOptional()
  @IsEnum(ReminderSubject)
  subject?: ReminderSubject;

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
  limit: number = 50;
}

/**
 * The fields of the other timing may be sent: they are refused with a message
 * on that field by the service, which also checks what the subject supports.
 */
export class CreateReminderRuleDto {
  @IsEnum(ReminderSubject)
  subject!: ReminderSubject;

  @IsEnum(ReminderTiming)
  timing!: ReminderTiming;

  @ValidateIf(
    (o: CreateReminderRuleDto, value: unknown) =>
      o.timing === 'DAY_AT_TIME' || o.timing === 'DAILY' || value !== undefined,
  )
  @IsInt()
  @Min(-PAYMENT_REMINDER_LAST_DAY)
  @Max(PAYMENT_REMINDER_LAST_DAY)
  offsetDays?: number;

  /** DAYS_AT_TIME only: the days, 1 to 10 distinct (the service sorts them). */
  @ValidateIf(
    (o: CreateReminderRuleDto, value: unknown) =>
      o.timing === 'DAYS_AT_TIME' || value !== undefined,
  )
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(REMINDER_DAYS_LIST_MAX)
  @ArrayUnique()
  @IsInt({ each: true })
  @Min(-PAYMENT_REMINDER_LAST_DAY, { each: true })
  @Max(PAYMENT_REMINDER_LAST_DAY, { each: true })
  offsetDaysList?: number[];

  @ValidateIf(
    (o: CreateReminderRuleDto, value: unknown) =>
      o.timing === 'DAY_AT_TIME' ||
      o.timing === 'DAYS_AT_TIME' ||
      o.timing === 'DAILY' ||
      value !== undefined,
  )
  @Matches(SEND_TIME_PATTERN)
  sendTime?: string;

  @ValidateIf(
    (o: CreateReminderRuleDto, value: unknown) =>
      o.timing === 'BEFORE_TIME' || value !== undefined,
  )
  @IsInt()
  @IsIn([...REMINDER_MINUTES_BEFORE])
  minutesBefore?: number;

  @IsArray()
  @ArrayNotEmpty()
  @ArrayUnique()
  @IsEnum(ReminderChannel, { each: true })
  channels!: ReminderChannel[];

  @IsArray()
  @ArrayNotEmpty()
  @ArrayUnique()
  @IsEnum(ReminderRecipientRole, { each: true })
  recipientRoles!: ReminderRecipientRole[];

  @IsBoolean()
  grouped!: boolean;

  @IsOptional()
  @IsBoolean()
  isActive: boolean = true;

  /** Service subjects only: the catalog services the rule is for. Empty or absent = every service. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(REMINDER_SERVICE_FILTER_MAX)
  @ArrayUnique()
  @IsUUID('4', { each: true })
  serviceIds?: string[];
}

/** The subject never changes. At least one field besides `version` (checked in the service). */
export class UpdateReminderRuleDto {
  @ValidateIf(DEFINED)
  @IsEnum(ReminderTiming)
  timing?: ReminderTiming;

  @ValidateIf(DEFINED)
  @IsInt()
  @Min(-PAYMENT_REMINDER_LAST_DAY)
  @Max(PAYMENT_REMINDER_LAST_DAY)
  offsetDays?: number;

  @ValidateIf(DEFINED)
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(REMINDER_DAYS_LIST_MAX)
  @ArrayUnique()
  @IsInt({ each: true })
  @Min(-PAYMENT_REMINDER_LAST_DAY, { each: true })
  @Max(PAYMENT_REMINDER_LAST_DAY, { each: true })
  offsetDaysList?: number[];

  @ValidateIf(DEFINED)
  @Matches(SEND_TIME_PATTERN)
  sendTime?: string;

  @ValidateIf(DEFINED)
  @IsInt()
  @IsIn([...REMINDER_MINUTES_BEFORE])
  minutesBefore?: number;

  @ValidateIf(DEFINED)
  @IsArray()
  @ArrayNotEmpty()
  @ArrayUnique()
  @IsEnum(ReminderChannel, { each: true })
  channels?: ReminderChannel[];

  @ValidateIf(DEFINED)
  @IsArray()
  @ArrayNotEmpty()
  @ArrayUnique()
  @IsEnum(ReminderRecipientRole, { each: true })
  recipientRoles?: ReminderRecipientRole[];

  @ValidateIf(DEFINED)
  @IsBoolean()
  grouped?: boolean;

  @ValidateIf(DEFINED)
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(REMINDER_SERVICE_FILTER_MAX)
  @ArrayUnique()
  @IsUUID('4', { each: true })
  serviceIds?: string[];

  /** The version last read. */
  @Type(() => Number)
  @IsInt()
  @Min(1)
  version!: number;
}

export class VersionDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  version!: number;
}
