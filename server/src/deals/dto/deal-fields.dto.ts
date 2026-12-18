import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsEnum,
  IsIn,
  IsISO8601,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import {
  DEAL_LOST_NOTE_MAX_LENGTH,
  DEAL_TAGS_MAX,
  DEAL_TITLE_MAX_LENGTH,
  TAG_NAME_MAX_LENGTH,
} from '../../common/constants';
import {
  collapseEach,
  collapseSpaces,
  emptyToNull,
  lowerCaseId,
  tagIdentity,
} from '../../common/transforms';
import {
  BillingInterval,
  DealLostReason,
  VatMode,
} from '../../generated/prisma/client';
import { AMOUNT_PATTERN } from '../../common/money';
import { SUPPORTED_CURRENCIES } from '../../settings/currencies';

const AMOUNT_MESSAGE = 'Enter an amount like 12500 or 12500.50';
const CURRENCY_MESSAGE = 'Choose one of the active currencies';
const SUPPORTED_CODES: readonly string[] = Object.keys(SUPPORTED_CURRENCIES);

/**
 * Fields shared by a new deal and the deal of a lead conversion. A new deal
 * always starts in the first stage, so there is no stage here.
 */
export class DealFieldsDto {
  @Transform(collapseSpaces)
  @IsString()
  @IsNotEmpty()
  @MaxLength(DEAL_TITLE_MAX_LENGTH)
  title!: string;

  /** Price of one billing period. Null or left out: not known yet. */
  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @Matches(AMOUNT_PATTERN, { message: AMOUNT_MESSAGE })
  amount?: string | null;

  @IsOptional()
  @Transform(emptyToNull)
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'Enter a valid date' })
  @IsISO8601({ strict: true }, { message: 'Enter a valid date' })
  expectedCloseDate?: string | null;

  /** Left out: the default currency. Null is rejected. */
  @ValidateIf((_o, value) => value !== undefined)
  @IsIn(SUPPORTED_CODES, { message: CURRENCY_MESSAGE })
  currency?: string;

  /** Left out: one-time. Null is rejected. */
  @ValidateIf((_o, value) => value !== undefined)
  @IsEnum(BillingInterval)
  billingInterval?: BillingInterval;

  /** Left out on create: ADDED. Null is rejected. */
  @ValidateIf((_o, value) => value !== undefined)
  @IsEnum(VatMode)
  vatMode?: VatMode;

  /** At most one of serviceId and packageId. Null: no link. */
  @IsOptional()
  @Transform(lowerCaseId)
  @IsUUID('4')
  serviceId?: string | null;

  @IsOptional()
  @Transform(lowerCaseId)
  @IsUUID('4')
  packageId?: string | null;
}

export class CreateDealDto extends DealFieldsDto {
  @Transform(lowerCaseId)
  @IsUUID('4')
  accountId!: string;

  @IsOptional()
  @Transform(lowerCaseId)
  @IsUUID('4')
  primaryContactId?: string | null;

  @IsOptional()
  @Transform(lowerCaseId)
  @IsUUID('4')
  ownerId?: string;

  @IsOptional()
  @Transform(collapseEach)
  @IsArray()
  @ArrayMaxSize(DEAL_TAGS_MAX)
  @ArrayUnique(tagIdentity)
  @IsString({ each: true })
  @IsNotEmpty({ each: true })
  @MaxLength(TAG_NAME_MAX_LENGTH, { each: true })
  tagNames?: string[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(DEAL_TAGS_MAX)
  @ArrayUnique()
  @IsUUID('4', { each: true })
  tagIds?: string[];
}

/**
 * Same fields, all optional, no ownerId (ownership changes go through the
 * reassign flow) and no stage (the stage route is the only way to move a
 * deal). `undefined` = unchanged, `null` = clear. title, accountId, currency,
 * billingInterval and the tag lists cannot be null.
 */
export class UpdateDealDto {
  @ValidateIf((_o, value) => value !== undefined)
  @Transform(collapseSpaces)
  @IsString()
  @IsNotEmpty()
  @MaxLength(DEAL_TITLE_MAX_LENGTH)
  title?: string;

  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @Matches(AMOUNT_PATTERN, { message: AMOUNT_MESSAGE })
  amount?: string | null;

  @IsOptional()
  @Transform(emptyToNull)
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'Enter a valid date' })
  @IsISO8601({ strict: true }, { message: 'Enter a valid date' })
  expectedCloseDate?: string | null;

  @ValidateIf((_o, value) => value !== undefined)
  @IsIn(SUPPORTED_CODES, { message: CURRENCY_MESSAGE })
  currency?: string;

  @ValidateIf((_o, value) => value !== undefined)
  @IsEnum(BillingInterval)
  billingInterval?: BillingInterval;

  /** Left out on create: ADDED. Null is rejected. */
  @ValidateIf((_o, value) => value !== undefined)
  @IsEnum(VatMode)
  vatMode?: VatMode;

  /** At most one of serviceId and packageId. Null: no link. */
  @IsOptional()
  @Transform(lowerCaseId)
  @IsUUID('4')
  serviceId?: string | null;

  @IsOptional()
  @Transform(lowerCaseId)
  @IsUUID('4')
  packageId?: string | null;

  @ValidateIf((_o, value) => value !== undefined)
  @Transform(lowerCaseId)
  @IsUUID('4')
  accountId?: string;

  @IsOptional()
  @Transform(lowerCaseId)
  @IsUUID('4')
  primaryContactId?: string | null;

  @ValidateIf((_o, value) => value !== undefined)
  @Transform(collapseEach)
  @IsArray()
  @ArrayMaxSize(DEAL_TAGS_MAX)
  @ArrayUnique(tagIdentity)
  @IsString({ each: true })
  @IsNotEmpty({ each: true })
  @MaxLength(TAG_NAME_MAX_LENGTH, { each: true })
  tagNames?: string[];

  @ValidateIf((_o, value) => value !== undefined)
  @IsArray()
  @ArrayMaxSize(DEAL_TAGS_MAX)
  @ArrayUnique()
  @IsUUID('4', { each: true })
  tagIds?: string[];
}

export class MoveDealStageDto {
  @Transform(lowerCaseId)
  @IsUUID('4')
  stageId!: string;

  @ValidateIf((_o, value) => value !== undefined)
  @IsEnum(DealLostReason)
  lostReason?: DealLostReason;

  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(DEAL_LOST_NOTE_MAX_LENGTH)
  lostNote?: string | null;
}

/** One line of the deal value preview: the same rules as a deal's value. */
export class DealVatSplitDto {
  @IsIn(SUPPORTED_CODES, { message: CURRENCY_MESSAGE })
  currency!: string;

  @IsString()
  @Matches(AMOUNT_PATTERN, { message: AMOUNT_MESSAGE })
  amount!: string;

  @IsEnum(VatMode)
  vatMode!: VatMode;
}
